import { useEffect, useState } from "react";
import { speaker } from "../lib/speech";
import { type Moment, store } from "../lib/store";
import { ForgetButton } from "./ForgetButton";
import { useBlobUrl } from "./blobs";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" });

interface Props {
  onAsk: (moment: Moment) => void;
  onForget: (id: string) => void;
}

export function Memories({ onAsk, onForget }: Props) {
  const [moments, setMoments] = useState<Moment[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    store.moments().then(setMoments, () => setFailed(true));
    return () => speaker.stop();
  }, []);

  return (
    <div className="memories">
      <h1 tabIndex={-1}>Memories</h1>
      {failed && <p className="notice">This browser isn't letting Netra keep memories. Private browsing can cause this.</p>}
      {moments?.length === 0 && (
        <p className="hint">Nothing saved yet. After Netra describes a moment, press Save to keep it here.</p>
      )}
      <ul className="moments">
        {moments?.map((moment) => (
          <Memory
            key={moment.id}
            moment={moment}
            onAsk={() => onAsk(moment)}
            onForget={async () => {
              await store.forgetMoment(moment.id);
              onForget(moment.id);
              setMoments(await store.moments());
              void speaker.sayNow("Deleted.");
            }}
          />
        ))}
      </ul>
    </div>
  );
}

function Memory({ moment, onAsk, onForget }: { moment: Moment; onAsk: () => void; onForget: () => void }) {
  const video = useBlobUrl(moment.video);
  const date = when.format(moment.at);
  return (
    <li>
      <h2>{date}</h2>
      <video src={video} controls playsInline preload="metadata" aria-label={`Video from ${date}`} />
      {moment.turns.map((turn, index) => (
        <p key={index} className={turn.role}>
          {turn.role === "user" && <span className="for-readers">You asked: </span>}
          {turn.text}
        </p>
      ))}
      <div className="row">
        <button
          type="button"
          onClick={() => {
            speaker.stop();
            for (const turn of moment.turns) void speaker.say(turn.role === "user" ? `You asked: ${turn.text}` : turn.text);
          }}
        >
          Listen
        </button>
        <button type="button" onClick={onAsk}>
          Ask more
        </button>
        <ForgetButton what={`the memory from ${date}`} onForget={onForget} />
      </div>
    </li>
  );
}
