import { useEffect, useState } from "react";
import { speaker } from "../lib/speech";

/** Deleting can't be undone, so it takes a second press within a few seconds. */
export function ForgetButton({ what, onForget }: { what: string; onForget: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 6000);
    return () => clearTimeout(timer);
  }, [sure]);
  return (
    <button
      type="button"
      className="forget"
      aria-label={sure ? `Press again to delete ${what}` : `Delete ${what}`}
      onClick={() => {
        if (sure) return onForget();
        setSure(true);
        void speaker.sayNow(`Press again to delete ${what}.`);
      }}
    >
      {sure ? "Press again to delete" : "Delete"}
    </button>
  );
}
