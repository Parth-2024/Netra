import type { Person } from "./store";

export interface Sighting {
  name: string;
  seconds: number;
  position: "left" | "centre" | "right";
}

export interface SeenFace {
  face: ArrayLike<number>;
  seconds: number;
  /** Centre of the face across the picture, from 0 (left) to 1 (right). */
  x: number;
}

/**
 * How alike two faces must be. face-api suggests 0.6. This is stricter, because hearing the
 * wrong name is worse than hearing "a woman in a red sari".
 */
export const MATCH_DISTANCE = 0.5;
const SIGHTINGS_NEEDED = 2;

export function distance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

function whoIs(face: ArrayLike<number>, people: Person[]): Person | null {
  let best: Person | null = null;
  let nearest = MATCH_DISTANCE;
  for (const person of people) {
    for (const known of person.faces) {
      const gap = distance(face, known);
      if (gap < nearest) [best, nearest] = [person, gap];
    }
  }
  return best;
}

/** Names the people seen in at least two frames, placed where each was first seen. */
export function recognise(seen: SeenFace[], people: Person[]): Sighting[] {
  const found = new Map<string, SeenFace[]>();
  for (const face of seen) {
    const person = whoIs(face.face, people);
    if (person) found.set(person.name, [...(found.get(person.name) ?? []), face]);
  }
  return [...found]
    .filter(([, faces]) => new Set(faces.map((face) => face.seconds)).size >= SIGHTINGS_NEEDED)
    .map(([name, [first]]) => ({
      name,
      seconds: Math.round(first.seconds * 10) / 10,
      position: first.x < 1 / 3 ? "left" : first.x > 2 / 3 ? "right" : "centre",
    }));
}
