import asyncio
import json
import mimetypes
from pathlib import Path

import httpx2
import pytest
from fastapi.testclient import TestClient
from google.genai import errors

from netra import narrator as narrator_module
from netra.config import Settings
from netra.limits import RateLimiter
from netra.main import MAX_VIDEO_BYTES, create_app
from netra.narrator import GeminiNarrator, NarratorError
from netra.prompts import Sighting, describe_prompt

CLIP = ("moment.webm", b"video-bytes", "video/webm;codecs=vp8,opus")
ASHA = {"name": "Asha", "seconds": 2.4, "position": "left"}


class FakeNarrator:
    def __init__(self, fail: Exception | None = None):
        self.fail = fail
        self.calls = []

    async def _speak(self):
        yield "Asha is "
        if self.fail:
            raise self.fail
        yield "smiling."

    def describe(self, video, people, detail):
        self.calls.append((video, people, detail))
        return self._speak()

    def ask(self, question, video, people, history):
        self.calls.append((question, video, people, history))
        return self._speak()


def client(narrator=None, **settings):
    settings.setdefault("web_dir", Path("/nonexistent"))
    return TestClient(create_app(Settings(**settings), narrator))


def lines(response):
    return [json.loads(line) for line in response.text.splitlines()]


def test_describe_streams_words_and_passes_everything_on():
    fake = FakeNarrator()
    response = client(fake).post(
        "/api/describe",
        files={"video": CLIP},
        data={"people": json.dumps([ASHA]), "detail": "short"},
    )
    assert lines(response) == [{"text": "Asha is "}, {"text": "smiling."}, {"done": True}]
    video, people, detail = fake.calls[0]
    assert (video.data, video.mime_type) == (b"video-bytes", "video/webm")
    assert people == [Sighting(**ASHA)]
    assert detail == "short"


def test_ask_works_with_and_without_a_moment():
    fake = FakeNarrator()
    app = client(fake)
    history = [{"role": "netra", "text": "A party."}]
    app.post("/api/ask", data={"question": "What day is it?"})
    app.post(
        "/api/ask",
        files={"video": CLIP},
        data={"question": "What colour?", "history": json.dumps(history)},
    )
    assert fake.calls[0][1] is None
    assert fake.calls[1][1].data == b"video-bytes"
    assert fake.calls[1][3][0].text == "A party."


@pytest.mark.parametrize(
    ("failure", "message"),
    [
        (NarratorError("Try later."), "Try later."),
        (RuntimeError("secret detail"), "Something went wrong. Please try again."),
    ],
)
def test_a_failure_part_way_is_reported_without_leaking(failure, message):
    response = client(FakeNarrator(failure)).post("/api/describe", files={"video": CLIP})
    assert lines(response)[-1] == {"error": message}


@pytest.mark.parametrize(
    ("clip", "status"),
    [
        (("a.txt", b"hello", "text/plain"), 415),
        (("a.webm", b"", "video/webm"), 400),
        (("a.webm", b"x" * (MAX_VIDEO_BYTES + 1), "video/webm"), 413),
    ],
)
def test_bad_videos_are_refused(clip, status):
    fake = FakeNarrator()
    assert client(fake).post("/api/describe", files={"video": clip}).status_code == status
    assert not fake.calls


def test_bad_people_are_refused():
    response = client(FakeNarrator()).post(
        "/api/describe", files={"video": CLIP}, data={"people": '[{"name": ""}]'}
    )
    assert response.status_code == 422


def test_without_a_key_it_says_so():
    app = client()
    assert app.get("/api/status").json() == {"ready": False, "demo": False}
    response = app.post("/api/ask", data={"question": "Hello?"})
    assert response.status_code == 503
    assert "Gemini key" in response.json()["detail"]


def test_demo_mode_says_it_is_a_demo():
    response = client(demo=True).post("/api/describe", files={"video": CLIP})
    assert "demo" in "".join(line.get("text", "") for line in lines(response))


def test_too_many_requests_are_refused():
    app = client(FakeNarrator(), requests_per_minute=2)
    codes = [app.post("/api/ask", data={"question": "Hi"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_rate_limit_recovers_and_is_per_visitor():
    now = [0.0]
    limiter = RateLimiter(1, clock=lambda: now[0])
    assert limiter.allow("a") and limiter.allow("b") and not limiter.allow("a")
    now[0] = 61
    assert limiter.allow("a")


def test_prompt_only_offers_recognised_names():
    assert "Asha: on the left at about 2 seconds" in describe_prompt([Sighting(**ASHA)], "rich")
    assert "Do not name anyone" in describe_prompt([], "short")


@pytest.mark.parametrize(
    ("code", "words"), [(429, "limit"), (403, "key"), (404, "model"), (500, "trouble")]
)
def test_gemini_errors_become_speakable(monkeypatch, code, words):
    narrator = GeminiNarrator("test-key", "test-model")

    async def refuse(**_):
        raise errors.APIError(code, {"error": {"code": code, "message": "raw", "status": "X"}})

    monkeypatch.setattr(narrator._client.aio.models, "generate_content_stream", refuse)

    async def run():
        async for _ in narrator.ask("Hi", None, [], []):
            pass

    with pytest.raises(narrator_module.NarratorError, match=words):
        asyncio.run(run())


def test_an_unreachable_gemini_becomes_speakable():
    narrator = GeminiNarrator("test-key", "test-model")

    async def refuse(request):
        raise httpx2.ConnectError("refused", request=request)

    # Fail inside the SDK's own HTTP client, so this breaks if the SDK changes library.
    narrator._client._api_client._async_httpx_client = httpx2.AsyncClient(
        transport=httpx2.MockTransport(refuse)
    )

    async def run():
        async for _ in narrator.ask("Hi", None, [], []):
            pass

    with pytest.raises(NarratorError, match="couldn't reach"):
        asyncio.run(run())


def test_scripts_are_served_as_scripts_even_if_windows_disagrees(tmp_path):
    (tmp_path / "app.js").write_text("1")
    mimetypes.add_type("text/plain", ".js")
    response = client(web_dir=tmp_path).get("/app.js")
    assert response.headers["content-type"].startswith("text/javascript")
