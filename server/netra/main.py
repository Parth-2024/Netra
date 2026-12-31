"""Netra's server: keeps the Gemini key private, and serves the built interface."""

import json
import logging
import mimetypes
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import TypeAdapter, ValidationError

from .config import Settings, load_settings
from .limits import RateLimiter
from .narrator import DemoNarrator, GeminiNarrator, Narrator, NarratorError, Video
from .prompts import Detail, Sighting, Turn

log = logging.getLogger("netra")

# Gemini takes requests of up to 20 MB, and base64 makes a video a third larger.
MAX_VIDEO_BYTES = 14 * 1024 * 1024
VIDEO_TYPES = {"video/mp4", "video/webm", "video/quicktime"}

_people = TypeAdapter(list[Sighting])
_history = TypeAdapter(list[Turn])


def create_app(settings: Settings | None = None, narrator: Narrator | None = None) -> FastAPI:
    settings = settings or load_settings()
    if narrator is None and settings.demo:
        narrator = DemoNarrator()
    elif narrator is None and settings.api_key:
        narrator = GeminiNarrator(settings.api_key, settings.model)

    app = FastAPI(title="Netra", docs_url=None, redoc_url=None, openapi_url=None)
    limiter = RateLimiter(settings.requests_per_minute)

    def ready(request: Request) -> Narrator:
        if narrator is None:
            raise HTTPException(503, "Netra has no Gemini key yet. Add one to the .env file.")
        if not limiter.allow(request.client.host if request.client else "unknown"):
            raise HTTPException(429, "That was a lot at once. Please wait a minute.")
        return narrator

    Ready = Annotated[Narrator, Depends(ready)]

    @app.get("/api/status")
    def status() -> dict[str, bool]:
        return {"ready": narrator is not None, "demo": settings.demo}

    @app.post("/api/describe")
    async def describe(
        voice: Ready,
        video: Annotated[UploadFile, File()],
        people: Annotated[str, Form(max_length=20_000)] = "[]",
        detail: Annotated[Detail, Form()] = "normal",
    ) -> StreamingResponse:
        clip = await _read_video(video)
        return _speak(voice.describe(clip, _parse(_people, people, 40), detail))

    @app.post("/api/ask")
    async def ask(
        voice: Ready,
        question: Annotated[str, Form(min_length=1, max_length=500)],
        video: Annotated[UploadFile | None, File()] = None,
        people: Annotated[str, Form(max_length=20_000)] = "[]",
        history: Annotated[str, Form(max_length=100_000)] = "[]",
    ) -> StreamingResponse:
        clip = await _read_video(video) if video else None
        return _speak(
            voice.ask(question, clip, _parse(_people, people, 40), _parse(_history, history, 30))
        )

    if settings.web_dir.is_dir():
        # Windows takes file types from its registry, where .js is often plain text. Browsers
        # refuse to run that, which leaves a blank page.
        mimetypes.add_type("text/javascript", ".js")
        mimetypes.add_type("application/manifest+json", ".webmanifest")
        app.mount("/", StaticFiles(directory=settings.web_dir, html=True), name="web")
    return app


async def _read_video(upload: UploadFile) -> Video:
    mime_type = (upload.content_type or "").split(";")[0].strip().lower()
    if mime_type not in VIDEO_TYPES:
        raise HTTPException(415, "Netra can't read that kind of video.")
    data = await upload.read(MAX_VIDEO_BYTES + 1)
    if len(data) > MAX_VIDEO_BYTES:
        raise HTTPException(413, "That video is too large. Choose a shorter filming time.")
    if not data:
        raise HTTPException(400, "The video was empty. Please try filming again.")
    return Video(data, mime_type)


def _parse[T](adapter: TypeAdapter[list[T]], raw: str, most: int) -> list[T]:
    try:
        items = adapter.validate_json(raw)
    except ValidationError as error:
        raise HTTPException(422, "Netra received something it didn't understand.") from error
    return items[-most:]


def _speak(words: AsyncIterator[str]) -> StreamingResponse:
    """One JSON object per line: {"text"}, then either {"done"} or {"error"}."""

    async def lines() -> AsyncIterator[str]:
        try:
            async for text in words:
                yield json.dumps({"text": text}) + "\n"
            yield json.dumps({"done": True}) + "\n"
        except NarratorError as error:
            yield json.dumps({"error": str(error)}) + "\n"
        except Exception:
            log.exception("Narration failed")
            yield json.dumps({"error": "Something went wrong. Please try again."}) + "\n"

    return StreamingResponse(
        lines(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
