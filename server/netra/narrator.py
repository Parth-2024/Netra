"""Turns a moment into words. `GeminiNarrator` is the real one, `DemoNarrator` needs no key."""

import asyncio
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Protocol

import httpx2
from google import genai
from google.genai import errors, types

from .prompts import SYSTEM, Detail, Sighting, Turn, ask_prompt, describe_prompt, people_note

log = logging.getLogger("netra")


class NarratorError(Exception):
    """A failure whose message can be read aloud to the listener."""


@dataclass(frozen=True)
class Video:
    data: bytes
    mime_type: str


class Narrator(Protocol):
    def describe(
        self, video: Video, people: list[Sighting], detail: Detail
    ) -> AsyncIterator[str]: ...

    def ask(
        self, question: str, video: Video | None, people: list[Sighting], history: list[Turn]
    ) -> AsyncIterator[str]: ...


class GeminiNarrator:
    def __init__(self, api_key: str, model: str):
        self._client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=90_000))
        self._model = model

    def describe(self, video: Video, people: list[Sighting], detail: Detail) -> AsyncIterator[str]:
        parts = [_video_part(video), types.Part(text=describe_prompt(people, detail))]
        return self._stream([types.Content(role="user", parts=parts)])

    def ask(
        self, question: str, video: Video | None, people: list[Sighting], history: list[Turn]
    ) -> AsyncIterator[str]:
        contents: list[types.Content] = []
        if video:
            contents.append(
                types.Content(
                    role="user", parts=[_video_part(video), types.Part(text=people_note(people))]
                )
            )
        for turn in history:
            role = "user" if turn.role == "user" else "model"
            contents.append(types.Content(role=role, parts=[types.Part(text=turn.text)]))
        contents.append(types.Content(role="user", parts=[types.Part(text=ask_prompt(question))]))
        return self._stream(contents)

    async def _stream(self, contents: list[types.Content]) -> AsyncIterator[str]:
        config = types.GenerateContentConfig(
            system_instruction=SYSTEM,
            # The listener is waiting in silence, so favour a fast first word.
            thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW),
        )
        spoke = False
        try:
            stream = await self._client.aio.models.generate_content_stream(
                model=self._model, contents=contents, config=config
            )
            async for chunk in stream:
                if chunk.text:
                    spoke = True
                    yield chunk.text
        except errors.APIError as error:
            log.warning("Gemini refused a request: %s %s", error.code, error.status)
            raise NarratorError(_explain(error)) from error
        except httpx2.HTTPError as error:
            log.warning("Could not reach Gemini: %s", type(error).__name__)
            raise NarratorError(
                "I couldn't reach the description service. Please check the connection."
            ) from error
        if not spoke:
            raise NarratorError("I couldn't find words for that one. Please try again.")


def _video_part(video: Video) -> types.Part:
    return types.Part(inline_data=types.Blob(data=video.data, mime_type=video.mime_type))


def _explain(error: errors.APIError) -> str:
    if error.code == 429:
        return "The description service has reached its limit. Please try again in a little while."
    if error.code in (401, 403) or "api key" in (error.message or "").lower():
        return "The Gemini key was not accepted. Whoever set up Netra needs to check it."
    if error.code == 404:
        return "The Gemini model Netra uses is not available. Whoever set up Netra must update it."
    if error.code == 400:
        return "The description service couldn't read that video. Please try filming again."
    return "The description service is having trouble. Please try again in a moment."


class DemoNarrator:
    """Canned replies, so the interface can be tried without a key."""

    async def _speak(self, text: str) -> AsyncIterator[str]:
        for word in text.split(" "):
            await asyncio.sleep(0.02)
            yield word + " "

    def describe(self, video: Video, people: list[Sighting], detail: Detail) -> AsyncIterator[str]:
        names = " and ".join(dict.fromkeys(p.name for p in people)) or "Someone"
        return self._speak(
            f"This is a demo description, not your real surroundings. {names} would be right in "
            "front of you, smiling. A cake with lit candles would be on a table to your left. "
            "Add a Gemini key to hear what is really there."
        )

    def ask(
        self, question: str, video: Video | None, people: list[Sighting], history: list[Turn]
    ) -> AsyncIterator[str]:
        return self._speak(f"This is a demo answer. You asked: {question}")
