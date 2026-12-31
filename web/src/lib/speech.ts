import type { Settings } from "./settings";

type Voice = Pick<Settings, "speaker" | "voice" | "rate">;

/** Says things in order, either with the browser's voice or through the page's live region. */
export class Speaker {
  private voice: Voice = { speaker: "netra", voice: "", rate: 1 };
  private queue: Promise<void> = Promise.resolve();
  private turn = 0;
  private release: (() => void) | null = null;
  private live: HTMLElement | null = null;

  configure(voice: Voice) {
    this.voice = voice;
  }

  attach(live: HTMLElement | null) {
    this.live = live;
  }

  /** Resolves once this text, and everything before it, has been said or stopped. */
  say(text: string): Promise<void> {
    const turn = this.turn;
    this.queue = this.queue.then(() => (turn === this.turn ? this.utter(text) : undefined));
    return this.queue;
  }

  /** Drops whatever is being said and says this instead. */
  sayNow(text: string): Promise<void> {
    this.stop();
    return this.say(text);
  }

  stop() {
    this.turn++;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    this.release?.();
    this.live?.replaceChildren();
  }

  private utter(text: string): Promise<void> {
    if (this.voice.speaker === "reader" || !("speechSynthesis" in window)) {
      const line = document.createElement("p");
      line.textContent = text;
      this.live?.append(line);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const speech = new SpeechSynthesisUtterance(text);
      const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === this.voice.voice);
      if (voice) speech.voice = voice;
      speech.lang = voice?.lang ?? "en";
      speech.rate = this.voice.rate;
      const done = () => {
        clearTimeout(timer);
        this.release = null;
        resolve();
      };
      // Some browsers never report the end of an utterance. Don't let that silence the rest.
      const timer = setTimeout(done, 3000 + (text.length * 130) / this.voice.rate);
      this.release = done;
      speech.onend = done;
      speech.onerror = done;
      speechSynthesis.speak(speech);
    });
  }
}

export const speaker = new Speaker();
