import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask, describeMoment } from "./lib/api";
import { CameraError, film } from "./lib/camera";
import { parseCommand } from "./lib/commands";
import { watchFaces } from "./lib/faces";
import { ListenError, canListen, listen } from "./lib/listen";
import { type SeenFace, recognise } from "./lib/matching";
import { SentenceSplitter } from "./lib/sentences";
import type { Settings } from "./lib/settings";
import { speaker } from "./lib/speech";
import { type Moment, type Person, type Turn, store } from "./lib/store";

export type Phase = "idle" | "opening" | "filming" | "thinking" | "speaking" | "listening";
export type Screen = "describe" | "people" | "memories" | "settings";

export const HELP =
  "Say describe, to hear what is around you. Then ask anything about it. " +
  "You can also say: repeat that, save this, remember this person, open memories, or stop.";

interface Options {
  settings: Settings;
  people: Person[];
  video: RefObject<HTMLVideoElement | null>;
  openCamera: () => Promise<MediaStream>;
  onOpen: (screen: Screen) => void;
}

/** Everything that happens between a tap or a spoken command and Netra falling silent again. */
export function useNarration(options: Options) {
  const latest = useRef(options);
  latest.current = options;

  const [phase, setPhase] = useState<Phase>("idle");
  const [heard, setHeard] = useState("");
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState(false);
  const [moment, setMomentState] = useState<Moment | null>(null);
  const [chat, setChatState] = useState<Turn[]>([]);

  // Long-running work reads these, because state from an old render would be stale.
  const momentNow = useRef<Moment | null>(null);
  const chatNow = useRef<Turn[]>([]);
  const run = useRef(new AbortController());
  const finish = useRef(new AbortController());

  const setMoment = useCallback((next: Moment | null) => {
    momentNow.current = next;
    setMomentState(next);
  }, []);
  /** Turns belong to the current moment, or to a plain chat if nothing has been filmed. */
  const setTurns = useCallback(
    (turns: Turn[]) => {
      if (momentNow.current) setMoment({ ...momentNow.current, turns });
      else {
        chatNow.current = turns;
        setChatState(turns);
      }
    },
    [setMoment],
  );
  const turnsNow = () => momentNow.current?.turns ?? chatNow.current;

  /** Ends whatever is going on. The returned signal lasts until the next thing begins. */
  const begin = useCallback(() => {
    run.current.abort();
    finish.current.abort();
    run.current = new AbortController();
    speaker.stop();
    setNotice("");
    setHeard("");
    return run.current.signal;
  }, []);

  const stop = useCallback(() => {
    begin();
    setPhase("idle");
  }, [begin]);

  const attempt = useCallback(async (signal: AbortSignal, work: () => Promise<void>) => {
    try {
      await work();
      if (!signal.aborted) setPhase("idle");
    } catch (error) {
      if (signal.aborted) return;
      const known = error instanceof ApiError || error instanceof CameraError || error instanceof ListenError;
      if (!known) console.error(error);
      const message = known ? error.message : "Something went wrong. Please try again.";
      setNotice(message);
      setPhase("idle");
      await speaker.sayNow(message);
    }
  }, []);

  const narrate = useCallback(
    async (words: AsyncGenerator<string>, before: Turn[], signal: AbortSignal) => {
      const splitter = new SentenceSplitter();
      let text = "";
      let spoken: Promise<void> = Promise.resolve();
      for await (const word of words) {
        if (signal.aborted) return;
        text += word;
        setPhase("speaking");
        setTurns([...before, { role: "netra", text }]);
        for (const sentence of splitter.push(text.slice(text.length - word.length))) spoken = speaker.say(sentence);
      }
      if (signal.aborted) return;
      for (const sentence of splitter.flush()) spoken = speaker.say(sentence);
      await spoken;
    },
    [setTurns],
  );

  const tellMoment = useCallback(
    async (signal: AbortSignal) => {
      const now = momentNow.current;
      if (!now) return;
      setPhase("thinking");
      await narrate(describeMoment(now.video, now.people, latest.current.settings.detail, signal), [], signal);
    },
    [narrate],
  );

  const doDescribe = useCallback(
    async (signal: AbortSignal) => {
      const { settings, people, video, openCamera } = latest.current;
      setPhase("opening");
      // Speaking straight away, inside the tap, is what lets iPhones speak later on.
      const ready = speaker.say("Filming.");
      const camera = await openCamera();
      await ready;
      if (signal.aborted) return;

      const done = new AbortController();
      finish.current = done;
      const seen: SeenFace[] = [];
      let watching: Promise<void> = Promise.resolve();
      const clip = await film(camera, settings.seconds, done.signal, () => {
        setPhase("filming");
        navigator.vibrate?.(60);
        if (people.length && video.current) {
          // Names are a bonus. If matching fails, the description still goes ahead.
          watching = watchFaces(video.current, done.signal, seen).catch((error) => console.warn(error));
        }
      });
      done.abort();
      if (signal.aborted) return;
      navigator.vibrate?.([40, 60, 40]);
      if (!clip.size) throw new CameraError("Nothing was filmed. Please try again.");
      setPhase("thinking");
      void speaker.say("Got it. One moment.");
      await Promise.race([watching, new Promise((resolve) => setTimeout(resolve, 3000))]);
      if (signal.aborted) return;
      setSaved(false);
      setMoment({
        id: crypto.randomUUID(),
        at: Date.now(),
        video: clip,
        people: recognise(seen, people),
        turns: [],
      });
      await tellMoment(signal);
    },
    [setMoment, tellMoment],
  );

  const doAsk = useCallback(
    async (question: string, signal: AbortSignal) => {
      const before = turnsNow();
      const asked: Turn[] = [...before, { role: "user", text: question }];
      setPhase("thinking");
      setTurns(asked);
      setSaved(false);
      try {
        await narrate(ask(question, momentNow.current, before.slice(-20), signal), asked, signal);
      } finally {
        // An unanswered question would confuse the next one.
        if (turnsNow().at(-1)?.role === "user") setTurns(before);
      }
    },
    [narrate, setTurns],
  );

  const doSave = useCallback(async () => {
    const now = momentNow.current;
    if (!now?.turns.length) return void (await speaker.say("There is nothing to save yet."));
    await store.saveMoment(now);
    setSaved(true);
    await speaker.say("Saved to your memories.");
  }, []);

  /** Gives back false when a spoken conversation should end. */
  const obey = useCallback(
    async (phrase: string, signal: AbortSignal): Promise<boolean> => {
      const command = parseCommand(phrase);
      if (!command) return true;
      switch (command.kind) {
        case "stop":
          await speaker.say("Okay.");
          return false;
        case "describe":
          await doDescribe(signal);
          return true;
        case "ask":
          await doAsk(command.question, signal);
          return true;
        case "repeat": {
          setPhase("speaking");
          const last = turnsNow().findLast((turn) => turn.role === "netra");
          await speaker.say(last?.text ?? "I haven't said anything yet.");
          return true;
        }
        case "save":
          await doSave();
          return true;
        case "help":
          setPhase("speaking");
          await speaker.say(HELP);
          return true;
        case "teach":
          latest.current.onOpen("people");
          return false;
        case "open":
          latest.current.onOpen(command.screen);
          return false;
      }
    },
    [doAsk, doDescribe, doSave],
  );

  const converse = useCallback(
    async (signal: AbortSignal) => {
      let quiet = 0;
      do {
        setPhase("listening");
        setHeard("");
        navigator.vibrate?.(30);
        const phrase = await listen(signal, setHeard);
        if (signal.aborted) return;
        if (!phrase) {
          quiet++;
          if (quiet >= 2 || !latest.current.settings.handsFree) {
            await speaker.say("I didn't hear anything.");
            return;
          }
          continue;
        }
        quiet = 0;
        if (!(await obey(phrase, signal)) || signal.aborted) return;
      } while (latest.current.settings.handsFree);
    },
    [obey],
  );

  const goOn = useCallback(
    async (signal: AbortSignal) => {
      if (!signal.aborted && latest.current.settings.handsFree && canListen()) await converse(signal);
    },
    [converse],
  );

  const start = useCallback(
    (work: (signal: AbortSignal) => Promise<unknown>, thenListen = true) => {
      const signal = begin();
      void attempt(signal, async () => {
        await work(signal);
        if (thenListen) await goOn(signal);
      });
    },
    [attempt, begin, goOn],
  );

  useEffect(
    () => () => {
      run.current.abort();
      finish.current.abort();
      speaker.stop();
    },
    [],
  );

  return {
    phase,
    heard,
    notice,
    saved,
    moment,
    turns: moment?.turns ?? chat,
    stop,
    finishFilming: () => finish.current.abort(),
    describe: () => start(doDescribe),
    retry: () => start(tellMoment),
    talk: () => start(converse, false),
    type: (text: string) => start((signal) => obey(text, signal)),
    repeat: () => start((signal) => obey("repeat", signal)),
    save: () => start(doSave),
    /** Brings back a saved moment, to ask more about it. */
    recall: (old: Moment) => {
      stop();
      setMoment(old);
      setSaved(true);
    },
    forget: (id: string) => {
      if (momentNow.current?.id === id) setSaved(false);
    },
  };
}

export type Narration = ReturnType<typeof useNarration>;
