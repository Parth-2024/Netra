import { useEffect, useState } from "react";

export interface Settings {
  detail: "short" | "normal" | "rich";
  seconds: 5 | 10 | 15;
  camera: "environment" | "user";
  /** "netra" speaks with the browser's voice. "reader" leaves speaking to a screen reader. */
  speaker: "netra" | "reader";
  voice: string;
  rate: number;
  handsFree: boolean;
  look: "auto" | "day" | "night";
}

export const DEFAULTS: Settings = {
  detail: "normal",
  seconds: 10,
  camera: "environment",
  speaker: "netra",
  voice: "",
  rate: 1,
  handsFree: false,
  look: "auto",
};

const KEY = "netra-settings";

function read(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(read);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // Private browsing can refuse storage. The choice still holds until the page closes.
    }
    document.documentElement.dataset.look = settings.look;
  }, [settings]);
  const change = (part: Partial<Settings>) => setSettings((now) => ({ ...now, ...part }));
  return [settings, change] as const;
}
