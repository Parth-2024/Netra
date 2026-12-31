# Netra

Netra tells blind and visually impaired people what is happening around them, out loud.
Hold up a phone, press one large button, and it films a few seconds of a birthday, a family
dinner or a room, then describes it the way a friend would, using the names of people it knows.

## What it does

- **Describe.** Films 5, 10 or 15 seconds and speaks a description, starting while the rest is still being written.
- **Ask.** "Who is laughing?" "What colour is the cake?" Ask by voice or by typing.
- **People.** Teach Netra a face once and it uses that person's name.
- **Memories.** Save a moment to play it back, hear it again or ask more about it later.
- **Hands-free.** An optional mode that listens again after every answer until you say "stop".

It is built for its listeners: one main button that never moves, high contrast in day and night
colours, the Atkinson Hyperlegible typeface, and a mode that hands speech over to VoiceOver or
TalkBack.

Netra can be wrong. It is for enjoying a moment, not for crossing a road, reading a medicine
label or checking that a path is clear.

## Run it

You need Python 3.12+, Node 22+ and a [Gemini API key](https://aistudio.google.com/apikey).

**Windows (Command Prompt)**

```bat
copy .env.example .env
py -m venv .venv
.venv\Scripts\python -m pip install -r server\requirements.txt
cd web
npm install
npm run build
cd ..
.venv\Scripts\python -m uvicorn netra.main:create_app --factory --app-dir server
```

**macOS and Linux**

```sh
cp .env.example .env
python3 -m venv .venv
.venv/bin/python -m pip install -r server/requirements.txt
cd web && npm install && npm run build && cd ..
.venv/bin/python -m uvicorn netra.main:create_app --factory --app-dir server
```

Put your key in `.env` before the last step.

Open <http://localhost:8000>. To look around without a key, set `NETRA_DEMO=1` in `.env`.

Or with Docker:

```sh
docker build -t netra .
docker run --env-file .env -p 8000:8000 netra
```

### On a phone

Browsers only allow the camera on `localhost` or an `https` address, so a phone needs Netra to be
hosted, or reached through an https tunnel. Then use "Add to Home Screen" to open it like an app.
Anyone with the address can use your Gemini quota. There is a limit per visitor each minute
(`NETRA_REQUESTS_PER_MINUTE`) but no sign-in, so share the address with care. Behind a proxy, run
uvicorn with `--proxy-headers` and `--forwarded-allow-ips` so that visitors are told apart.

### Browser support

Voice commands need speech recognition, which Chrome, Edge and Safari have. Elsewhere, type instead.

## What goes where

| What | Where it goes |
| --- | --- |
| A filmed moment, its sound, and the names recognised in it | Your server, which passes it to Google Gemini and doesn't store it |
| Faces, saved memories, settings | Only this browser. Clearing its data deletes them |
| Your voice, when you speak to Netra | Your browser's own speech service |
| The Gemini key | Only the server |

## How it is built

```
server/netra/    FastAPI. Holds the key, writes the prompts, streams the words back
web/src/lib/     Camera, speech, listening, face matching, storage, commands
web/src/screens/ Describe, People, Memories, Settings
```

Faces are matched on the device with [face-api](https://github.com/vladmandic/face-api). A name is
used only when the same person is recognised in at least two frames.

## Work on it

On Windows, write `.venv\Scripts\python -m` in place of `.venv/bin/`.

```sh
.venv/bin/pip install -r server/requirements-dev.txt
.venv/bin/uvicorn netra.main:create_app --factory --app-dir server --reload
cd web && npm run dev                                 # in a second terminal

cd server && ../.venv/bin/pytest && ../.venv/bin/ruff check .
cd web && npm test && npm run build
```
