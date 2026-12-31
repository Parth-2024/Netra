interface Recognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  start(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognitionClass = new () => Recognition;

function recognition(): RecognitionClass | undefined {
  const w = window as unknown as Record<string, RecognitionClass | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => recognition() !== undefined;

const PATIENCE = 12_000;

export class ListenError extends Error {}

/** Hears one phrase. Gives back "" if nobody spoke or listening was stopped. */
export function listen(signal: AbortSignal, onPartial?: (text: string) => void): Promise<string> {
  const Class = recognition();
  if (!Class) return Promise.reject(new ListenError("This browser can't listen. Please type instead."));
  return new Promise((resolve, reject) => {
    if (signal.aborted) return resolve("");
    const ear = new Class();
    let heard = "";
    // Some browsers never report the end if their speech service is missing.
    const giveUp = () => {
      ear.abort();
      resolve(signal.aborted ? "" : heard);
    };
    let timer = setTimeout(giveUp, PATIENCE);
    ear.lang = navigator.language.startsWith("en") ? navigator.language : "en-IN";
    ear.interimResults = true;
    ear.onresult = (event) => {
      heard = Array.from(event.results, (result) => result[0].transcript).join(" ").trim();
      onPartial?.(heard);
      clearTimeout(timer);
      timer = setTimeout(giveUp, PATIENCE);
    };
    ear.onerror = ({ error }) => {
      if (error === "no-speech" || error === "aborted") return;
      reject(
        new ListenError(
          error === "not-allowed" || error === "service-not-allowed"
            ? "Netra isn't allowed to use the microphone. Turn it on in the browser's site settings."
            : "Listening isn't working right now. Please type instead.",
        ),
      );
    };
    ear.onend = () => {
      clearTimeout(timer);
      resolve(signal.aborted ? "" : heard);
    };
    signal.addEventListener("abort", giveUp, { once: true });
    ear.start();
  });
}
