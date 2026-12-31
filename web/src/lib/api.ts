import type { Sighting } from "./matching";
import type { Turn } from "./store";

export class ApiError extends Error {}

const OFFLINE = "I couldn't reach Netra's server. Please check the connection.";

export async function serverStatus(): Promise<{ ready: boolean; demo: boolean }> {
  const response = await fetch("/api/status");
  if (!response.ok) throw new ApiError(OFFLINE);
  return response.json();
}

export function describeMoment(video: Blob, people: Sighting[], detail: string, signal: AbortSignal) {
  const form = new FormData();
  form.set("video", video, "moment");
  form.set("people", JSON.stringify(people));
  form.set("detail", detail);
  return stream("/api/describe", form, signal);
}

export function ask(
  question: string,
  moment: { video: Blob; people: Sighting[] } | null,
  history: Turn[],
  signal: AbortSignal,
) {
  const form = new FormData();
  form.set("question", question.slice(0, 500));
  form.set("history", JSON.stringify(history));
  if (moment) {
    form.set("video", moment.video, "moment");
    form.set("people", JSON.stringify(moment.people));
  }
  return stream("/api/ask", form, signal);
}

async function* stream(url: string, body: FormData, signal: AbortSignal): AsyncGenerator<string> {
  try {
    const response = await fetch(url, { method: "POST", body, signal });
    if (!response.ok || !response.body) {
      const { detail } = await response.json().catch(() => ({ detail: null }));
      throw new ApiError(typeof detail === "string" ? detail : "Something went wrong. Please try again.");
    }
    yield* readLines(response.body);
  } catch (error) {
    if (signal.aborted || error instanceof ApiError) throw error;
    throw new ApiError(OFFLINE);
  }
}

/** Reads one JSON object per line. A stream that ends without {"done"} was cut off. */
export async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new ApiError("The connection dropped before I could finish.");
    rest += decoder.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const message = JSON.parse(line) as { text?: string; error?: string; done?: boolean };
      if (message.error) throw new ApiError(message.error);
      if (message.done) return;
      if (message.text) yield message.text;
    }
  }
}
