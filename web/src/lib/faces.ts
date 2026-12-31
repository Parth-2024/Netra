import type { SeenFace } from "./matching";

type FaceApi = typeof import("@vladmandic/face-api");
let loading: Promise<FaceApi> | undefined;

/** Loads the face models once. Everything runs on this device. */
export function loadFaces(): Promise<FaceApi> {
  loading ??= (async () => {
    const api = await import("@vladmandic/face-api");
    const tf = api.tf as unknown as { setBackend(name: string): Promise<boolean>; ready(): Promise<void> };
    if (!(await tf.setBackend("webgl").catch(() => false))) await tf.setBackend("cpu");
    await tf.ready();
    await Promise.all([
      api.nets.ssdMobilenetv1.loadFromUri("/models"),
      api.nets.faceLandmark68Net.loadFromUri("/models"),
      api.nets.faceRecognitionNet.loadFromUri("/models"),
    ]);
    return api;
  })();
  loading.catch(() => (loading = undefined));
  return loading;
}

async function facesIn(video: HTMLVideoElement) {
  const api = await loadFaces();
  return api
    .detectAllFaces(video, new api.SsdMobilenetv1Options({ minConfidence: 0.6 }))
    .withFaceLandmarks()
    .withFaceDescriptors();
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The first look compiles the models and is slow, so do it before it matters. */
export const warmUp = (video: HTMLVideoElement) => facesIn(video).then(() => undefined);

/** Watches the live picture until told to stop, adding every face to `seen` as it goes. */
export async function watchFaces(video: HTMLVideoElement, signal: AbortSignal, seen: SeenFace[]): Promise<void> {
  const start = performance.now();
  while (!signal.aborted) {
    const seconds = (performance.now() - start) / 1000;
    for (const { descriptor, detection } of await facesIn(video)) {
      const { x, width } = detection.box;
      seen.push({ face: descriptor, seconds, x: (x + width / 2) / detection.imageWidth });
    }
    await pause(400);
  }
}

export type Hint = "none" | "many" | "far" | "good";
const LOOKS_NEEDED = 5;

/** Collects a few clear looks at one face. Gives back null if there wasn't a clear one in time. */
export async function studyFace(
  video: HTMLVideoElement,
  signal: AbortSignal,
  onLook: (hint: Hint, progress: number) => void,
): Promise<{ faces: number[][]; photo: Blob | null } | null> {
  const faces: number[][] = [];
  let photo: Blob | null = null;
  await loadFaces();
  const deadline = performance.now() + 20_000;
  while (!signal.aborted && performance.now() < deadline) {
    const found = await facesIn(video);
    const box = found[0]?.detection.box;
    const hint: Hint =
      found.length === 0 ? "none" : found.length > 1 ? "many" : box.width < 80 ? "far" : "good";
    if (hint === "good") {
      faces.push(Array.from(found[0].descriptor));
      photo ??= await crop(video, box);
    }
    onLook(hint, faces.length / LOOKS_NEEDED);
    if (faces.length >= LOOKS_NEEDED) return signal.aborted ? null : { faces, photo };
    await pause(350);
  }
  return null;
}

function crop(video: HTMLVideoElement, box: { x: number; y: number; width: number; height: number }) {
  const size = Math.max(box.width, box.height) * 1.5;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  canvas
    .getContext("2d")
    ?.drawImage(video, box.x + (box.width - size) / 2, box.y + (box.height - size) / 2, size, size, 0, 0, 192, 192);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}
