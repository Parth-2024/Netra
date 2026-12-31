import { useCallback, useEffect, useRef, useState } from "react";
import { serverStatus } from "./lib/api";
import { warmUp } from "./lib/faces";
import { useSettings } from "./lib/settings";
import { speaker } from "./lib/speech";
import { type Person, store } from "./lib/store";
import { Describe } from "./screens/Describe";
import { Memories } from "./screens/Memories";
import { People } from "./screens/People";
import { SettingsScreen } from "./screens/Settings";
import { useCamera } from "./useCamera";
import { type Screen, useNarration } from "./useNarration";

const SCREENS: [Screen, string][] = [
  ["describe", "Describe"],
  ["people", "People"],
  ["memories", "Memories"],
  ["settings", "Settings"],
];

export function App() {
  const [settings, changeSettings] = useSettings();
  const [screen, setScreen] = useState<Screen>("describe");
  const [people, setPeople] = useState<Person[]>([]);
  const [banner, setBanner] = useState("");
  const main = useRef<HTMLElement>(null);

  const usesCamera = screen === "describe" || screen === "people";
  const camera = useCamera(settings.camera, usesCamera);

  const reloadPeople = useCallback(async () => setPeople(await store.people()), []);

  const goTo = useCallback((next: Screen) => {
    setScreen(next);
    // Move a screen reader to the new screen, as a page load would.
    requestAnimationFrame(() => main.current?.querySelector<HTMLElement>("h1")?.focus());
  }, []);

  const narration = useNarration({
    settings,
    people,
    video: camera.video,
    openCamera: camera.open,
    onOpen: goTo,
  });

  useEffect(() => speaker.configure(settings), [settings]);
  useEffect(() => void reloadPeople().catch(console.error), [reloadPeople]);
  useEffect(() => {
    serverStatus().then(
      ({ ready, demo }) =>
        setBanner(
          demo
            ? "Demo mode. Descriptions are made up."
            : ready
              ? ""
              : "Netra needs a Gemini key before it can describe anything. Add one to the .env file and restart.",
        ),
      (error) => setBanner(error instanceof Error ? error.message : String(error)),
    );
  }, []);

  const knowsPeople = people.length > 0;
  useEffect(() => {
    if (camera.on && knowsPeople && camera.video.current) warmUp(camera.video.current).catch(console.warn);
  }, [camera.on, camera.video, knowsPeople]);

  return (
    <div className="app" data-screen={screen} data-phase={narration.phase}>
      <header>
        <span className="wordmark">Netra</span>
        <nav aria-label="Screens">
          {SCREENS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={screen === id ? "page" : undefined}
              onClick={() => {
                narration.stop();
                goTo(id);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>
      {banner && (
        <p className="banner" role="status">
          {banner}
        </p>
      )}
      <div className="stage" hidden={!usesCamera}>
        <video ref={camera.video} muted playsInline aria-hidden="true" data-front={settings.camera === "user"} />
        {!camera.on && <p>The camera opens when you need it.</p>}
      </div>
      <main ref={main}>
        {screen === "describe" && <Describe narration={narration} seconds={settings.seconds} />}
        {screen === "people" && (
          <People people={people} reload={reloadPeople} video={camera.video} openCamera={camera.open} />
        )}
        {screen === "memories" && (
          <Memories
            onAsk={(moment) => {
              narration.recall(moment);
              goTo("describe");
            }}
            onForget={narration.forget}
          />
        )}
        {screen === "settings" && <SettingsScreen settings={settings} change={changeSettings} />}
      </main>
      <div className="for-readers" role="log" aria-live="polite" ref={(live) => speaker.attach(live)} />
    </div>
  );
}
