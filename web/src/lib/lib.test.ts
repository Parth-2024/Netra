import { describe, expect, it } from "vitest";
import { readLines } from "./api";
import { parseCommand } from "./commands";
import { recognise } from "./matching";
import { SentenceSplitter } from "./sentences";
import type { Person } from "./store";

describe("parseCommand", () => {
  it.each([
    ["Shoot", "describe"],
    ["Netra, describe this please", "describe"],
    ["What's happening?", "describe"],
    ["what is going on around me", "describe"],
    ["take a look", "describe"],
    ["remember this person", "teach"],
    ["upload a new face", "teach"],
    ["Add someone new", "teach"],
    ["save this", "save"],
    ["remember this", "save"],
    ["say that again", "repeat"],
    ["Thank you.", "stop"],
    ["open my people", "open"],
  ])("%s is %s", (heard, kind) => expect(parseCommand(heard)?.kind).toBe(kind));

  it.each(["Did someone take the cake?", "Who is the person on the left?", "What colour is her face paint?"])(
    "%s is a question",
    (heard) => expect(parseCommand(heard)).toEqual({ kind: "ask", question: heard }),
  );

  it("ignores silence", () => expect(parseCommand("  ")).toBeNull());
});

describe("SentenceSplitter", () => {
  it("gives sentences as soon as they are whole", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Asha is smil")).toEqual([]);
    expect(splitter.push("ing. She is 1.5 metres aw")).toEqual(["Asha is smiling."]);
    expect(splitter.push("ay! Dr. Rao wav")).toEqual(["She is 1.5 metres away!"]);
    expect(splitter.push("es.")).toEqual([]);
    expect(splitter.flush()).toEqual(["Dr. Rao waves."]);
  });
});

describe("recognise", () => {
  const person = (name: string, face: number[]): Person => ({ id: name, name, faces: [face], photo: null });
  const people = [person("Asha", [0, 0]), person("Ravi", [1, 0])];

  it("names the nearest person, where they were first seen", () => {
    const seen = [
      { face: [0.1, 0], seconds: 1, x: 0.1 },
      { face: [0.1, 0], seconds: 2, x: 0.9 },
      { face: [0.9, 0], seconds: 1, x: 0.8 },
      { face: [0.9, 0], seconds: 2, x: 0.8 },
    ];
    expect(recognise(seen, people)).toEqual([
      { name: "Asha", seconds: 1, position: "left" },
      { name: "Ravi", seconds: 1, position: "right" },
    ]);
  });

  it("stays quiet about strangers and one-off matches", () => {
    expect(
      recognise(
        [
          { face: [0, 3], seconds: 1, x: 0.5 },
          { face: [0, 3], seconds: 2, x: 0.5 },
          { face: [0, 0], seconds: 1, x: 0.5 },
        ],
        people,
      ),
    ).toEqual([]);
  });
});

describe("readLines", () => {
  const body = (...pieces: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
        controller.close();
      },
    });
  const all = async (stream: ReadableStream<Uint8Array>) => {
    const words: string[] = [];
    for await (const word of readLines(stream)) words.push(word);
    return words;
  };

  it("joins lines split across packets", async () =>
    expect(await all(body('{"text":"He', 'llo"}\n{"done":true}\n'))).toEqual(["Hello"]));
  it("reports an error", () => expect(all(body('{"error":"Try later."}\n'))).rejects.toThrow("Try later."));
  it("notices a cut-off stream", () => expect(all(body('{"text":"Hel"}\n'))).rejects.toThrow("dropped"));
});
