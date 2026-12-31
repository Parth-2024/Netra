import { type CSSProperties, useEffect, useRef, useState } from "react";
import { canListen } from "../lib/listen";
import type { Narration, Phase } from "../useNarration";

const DOING: Record<Phase, string> = {
  idle: "",
  opening: "Opening the camera",
  filming: "Filming",
  thinking: "Looking closely",
  speaking: "Speaking",
  listening: "Listening",
};

export function Describe({ narration, seconds }: { narration: Narration; seconds: number }) {
  const { phase, turns, moment, notice, heard, saved } = narration;
  const [typed, setTyped] = useState("");
  const words = useRef<HTMLDivElement>(null);
  const lastText = turns.at(-1)?.text;

  useEffect(() => {
    words.current?.scrollTo({ top: words.current.scrollHeight });
  }, [lastText, notice, heard]);

  const idle = phase === "idle";
  const primary = idle
    ? { label: moment ? "Describe again" : "Describe", act: narration.describe }
    : phase === "filming"
      ? { label: "Finish now", act: narration.finishFilming }
      : { label: "Stop", act: narration.stop };

  return (
    <div className="describe">
      <h1 tabIndex={-1} className="for-readers">
        Describe
      </h1>
      <div className="words" ref={words} tabIndex={0} role="region" aria-label="What Netra said">
        {turns.length === 0 && !notice && phase !== "listening" && (
          <p className="hint">Hold your phone up and press Describe. Netra films for a moment, then tells you what is there.</p>
        )}
        {turns.map((turn, index) => (
          <p key={index} className={turn.role}>
            {turn.role === "user" && <span className="for-readers">You asked: </span>}
            {turn.text}
          </p>
        ))}
        {phase === "listening" && <p className="user">{heard || "Listening…"}</p>}
        {notice && <p className="notice">{notice}</p>}
      </div>

      {!idle && <p className="doing">{DOING[phase]}</p>}
      {idle && moment && (
        <div className="row">
          {turns.length === 0 ? (
            <button type="button" onClick={narration.retry}>
              Try this moment again
            </button>
          ) : (
            <>
              <button type="button" onClick={narration.repeat}>
                Repeat
              </button>
              <button type="button" onClick={narration.save} disabled={saved}>
                {saved ? "Saved" : "Save"}
              </button>
            </>
          )}
        </div>
      )}
      {idle && (
        <div className="row">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!typed.trim()) return;
              setTyped("");
              narration.type(typed);
            }}
          >
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              aria-label="Type a question or command"
              placeholder={moment ? "Ask about it" : "Ask anything"}
              maxLength={500}
              enterKeyHint="send"
            />
            {(typed || !canListen()) && <button type="submit">Send</button>}
          </form>
          {canListen() && !typed && (
            <button type="button" onClick={narration.talk}>
              Speak
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        className="primary"
        data-filling={phase === "filming"}
        style={{ "--seconds": `${seconds}s` } as CSSProperties}
        onClick={primary.act}
      >
        <span>{primary.label}</span>
      </button>
    </div>
  );
}
