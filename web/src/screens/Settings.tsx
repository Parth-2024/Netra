import { useEffect, useId, useState } from "react";
import { canListen } from "../lib/listen";
import type { Settings } from "../lib/settings";
import { speaker } from "../lib/speech";

interface ChoiceProps<T> {
  title: string;
  note?: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({ title, note, value, options, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset>
      <legend>{title}</legend>
      {note && <p>{note}</p>}
      <div className="choices">
        {options.map(([option, label]) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices().filter((voice) => voice.lang.startsWith("en")));
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  return voices;
}

export function SettingsScreen({ settings, change }: { settings: Settings; change: (part: Partial<Settings>) => void }) {
  const voices = useVoices();
  const sample = (part: Partial<Settings>) => {
    change(part);
    speaker.configure({ ...settings, ...part });
    void speaker.sayNow("This is how I sound.");
  };
  return (
    <div className="settings">
      <h1 tabIndex={-1}>Settings</h1>
      <Choice
        title="Descriptions"
        value={settings.detail}
        options={[["short", "Short"], ["normal", "Normal"], ["rich", "Rich"]]}
        onChange={(detail) => change({ detail })}
      />
      <Choice
        title="Filming time"
        value={settings.seconds}
        options={[[5, "5 seconds"], [10, "10 seconds"], [15, "15 seconds"]]}
        onChange={(seconds) => change({ seconds })}
      />
      <Choice
        title="Camera"
        value={settings.camera}
        options={[["environment", "Back"], ["user", "Front"]]}
        onChange={(camera) => change({ camera })}
      />
      <Choice
        title="Who speaks"
        note="If you use VoiceOver or TalkBack, choose My screen reader so two voices don't talk at once."
        value={settings.speaker}
        options={[["netra", "Netra"], ["reader", "My screen reader"]]}
        onChange={(who) => {
          speaker.stop();
          change({ speaker: who });
        }}
      />
      {settings.speaker === "netra" && (
        <>
          <Choice
            title="Speed"
            value={settings.rate}
            options={[[0.8, "Slow"], [1, "Normal"], [1.35, "Fast"], [1.8, "Very fast"]]}
            onChange={(rate) => sample({ rate })}
          />
          {voices.length > 1 && (
            <label className="select">
              <span>Voice</span>
              <select value={settings.voice} onChange={(event) => sample({ voice: event.target.value })}>
                <option value="">Device default</option>
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {canListen() && (
        <Choice
          title="After speaking"
          note="Hands-free keeps the conversation going by listening after each answer, until you say stop."
          value={settings.handsFree ? "listen" : "wait"}
          options={[["wait", "Wait for me"], ["listen", "Hands-free"]]}
          onChange={(value) => change({ handsFree: value === "listen" })}
        />
      )}
      <Choice
        title="Colours"
        value={settings.look}
        options={[["auto", "Match device"], ["day", "Day"], ["night", "Night"]]}
        onChange={(look) => change({ look })}
      />
      <section>
        <h2>Where things go</h2>
        <p>
          Each moment you film, and the names of people recognised in it, are sent to Google Gemini to be described.
          Faces, saved memories and settings stay in this browser. Clearing its data deletes them.
        </p>
        <p>When you speak to Netra, your browser may send the sound to its maker to turn it into text.</p>
        <p>Netra can be wrong. Don't rely on it to cross a road, read a medicine label or tell you a path is clear.</p>
      </section>
    </div>
  );
}
