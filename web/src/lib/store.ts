import { type DBSchema, openDB } from "idb";
import type { Sighting } from "./matching";

export interface Person {
  id: string;
  name: string;
  /** Numbers that summarise a face. They can't be turned back into a picture. */
  faces: number[][];
  photo: Blob | null;
}

export interface Turn {
  role: "user" | "netra";
  text: string;
}

export interface Moment {
  id: string;
  at: number;
  video: Blob;
  people: Sighting[];
  turns: Turn[];
}

interface Schema extends DBSchema {
  people: { key: string; value: Person };
  moments: { key: string; value: Moment; indexes: { at: number } };
}

const db = () =>
  (opened ??= openDB<Schema>("netra", 1, {
    upgrade(database) {
      database.createObjectStore("people", { keyPath: "id" });
      database.createObjectStore("moments", { keyPath: "id" }).createIndex("at", "at");
    },
  }));
let opened: ReturnType<typeof openDB<Schema>> | undefined;

export const store = {
  people: async () => (await (await db()).getAll("people")).sort((a, b) => a.name.localeCompare(b.name)),
  savePerson: async (person: Person) => void (await (await db()).put("people", person)),
  forgetPerson: async (id: string) => (await db()).delete("people", id),
  moments: async () => (await (await db()).getAllFromIndex("moments", "at")).reverse(),
  saveMoment: async (moment: Moment) => void (await (await db()).put("moments", moment)),
  forgetMoment: async (id: string) => (await db()).delete("moments", id),
};
