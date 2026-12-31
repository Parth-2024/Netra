import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";
import { CameraError } from "../lib/camera";
import { type Hint, studyFace } from "../lib/faces";
import { ListenError, canListen, listen } from "../lib/listen";
import { speaker } from "../lib/speech";
import { type Person, store } from "../lib/store";
import { ForgetButton } from "./ForgetButton";
import { BlobImage } from "./blobs";

const HINTS: Record<Hint, string> = {
  none: "I can't see a face yet. Point the phone at them.",
  many: "I can see more than one face. Only one person, please.",
  far: "Move a little closer.",
  good: "I can see them. Hold still.",
};
/** Enough looks at each face from different days, without the list growing forever. */
const MOST_FACES = 25;

interface Props {
  people: Person[];
  reload: () => Promise<void>;
  video: RefObject<HTMLVideoElement | null>;
  openCamera: () => Promise<MediaStream>;
}

export function People({ people, reload, video, openCamera }: Props) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"" | "hearing" | "learning">("");
  const [progress, setProgress] = useState(0);
  const run = useRef(new AbortController());

  useEffect(
    () => () => {
      run.current.abort();
      speaker.stop();
    },
    [],
  );

  const tell = (text: string) => {
    setStatus(text);
    return speaker.sayNow(text);
  };

  async function start(work: (signal: AbortSignal) => Promise<void>) {
    run.current.abort();
    run.current = new AbortController();
    const { signal } = run.current;
    try {
      await work(signal);
    } catch (error) {
      if (signal.aborted) return;
      const known = error instanceof CameraError || error instanceof ListenError;
      if (!known) console.error(error);
      void tell(known ? error.message : "Something went wrong. Please try again.");
    } finally {
      if (!signal.aborted) setBusy("");
    }
  }

  async function hearName(signal: AbortSignal): Promise<string> {
    setBusy("hearing");
    await tell("What is their name?");
    const heard = (await listen(signal, setName)).replace(/[.?!]+$/, "").slice(0, 60);
    if (!signal.aborted && !heard) await tell("I didn't hear a name.");
    setName(heard);
    return heard;
  }

  const learn = () =>
    start(async (signal) => {
      let who = name.trim().replace(/\s+/g, " ");
      if (!who) {
        if (!canListen()) return void tell("Type their name first.");
        who = await hearName(signal);
        if (!who || signal.aborted) return;
      }
      setBusy("learning");
      setProgress(0);
      void tell(`Learning ${who}. Point the phone at their face.`);
      await openCamera();
      if (signal.aborted || !video.current) return;
      let lastHint: Hint | "" = "";
      const studied = await studyFace(video.current, signal, (hint, done) => {
        if (signal.aborted) return;
        setProgress(done);
        if (hint !== lastHint) void tell(HINTS[hint]);
        lastHint = hint;
      });
      if (signal.aborted) return;
      if (!studied) return void tell(`I couldn't get a clear look at ${who}. Try again in better light.`);
      const known = people.find((person) => person.name.toLowerCase() === who.toLowerCase());
      await store.savePerson({
        id: known?.id ?? crypto.randomUUID(),
        name: known?.name ?? who,
        faces: [...(known?.faces ?? []), ...studied.faces].slice(-MOST_FACES),
        photo: studied.photo ?? known?.photo ?? null,
      });
      await reload();
      setName("");
      navigator.vibrate?.([40, 60, 40]);
      void tell(known ? `I know ${known.name} better now.` : `I'll recognise ${who} from now on.`);
    });

  function stop() {
    run.current.abort();
    speaker.stop();
    setBusy("");
    setStatus("");
  }

  return (
    <div className="people">
      <h1 tabIndex={-1}>People Netra knows</h1>
      <p className="hint">
        Teach Netra a face and it will use their name. Ask them first. Faces stay on this device.
      </p>
      <div className="row">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void learn();
          }}
        >
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-label="Their name"
            placeholder="Their name"
            maxLength={60}
            autoComplete="off"
            disabled={busy !== ""}
          />
        </form>
        {canListen() && (
          <button type="button" disabled={busy !== ""} onClick={() => start(async (signal) => void (await hearName(signal)))}>
            Say it
          </button>
        )}
      </div>
      {status && <p className="status">{status}</p>}
      <button
        type="button"
        className="primary"
        style={{ "--progress": busy === "learning" ? progress : 0 } as CSSProperties}
        onClick={busy ? stop : learn}
      >
        <span>{busy ? "Stop" : "Learn this face"}</span>
      </button>
      {people.length > 0 && (
        <ul className="list">
          {people.map((person) => (
            <li key={person.id}>
              <BlobImage blob={person.photo} />
              <strong>{person.name}</strong>
              <ForgetButton
                what={person.name}
                onForget={async () => {
                  await store.forgetPerson(person.id);
                  await reload();
                  void tell(`${person.name} has been deleted.`);
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
