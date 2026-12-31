export class CameraError extends Error {}

export async function openCamera(facing: "environment" | "user"): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("The camera only works on a secure page. Open Netra with an https address.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    throw new CameraError(
      name === "NotAllowedError"
        ? "Netra isn't allowed to use the camera. Turn it on in the browser's site settings."
        : name === "NotFoundError"
          ? "I can't find a camera on this device."
          : "I couldn't open the camera. Another app may be using it.",
    );
  }
}

const FORMATS = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

/**
 * Films until the time is up, or until `finish` is aborted. The microphone is opened only for
 * this long, because holding it open stops voice commands from working on iPhones.
 */
export async function film(camera: MediaStream, seconds: number, finish: AbortSignal, onStart: () => void): Promise<Blob> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
  try {
    if (finish.aborted) return new Blob();
    const tracks = [...camera.getVideoTracks(), ...(mic?.getAudioTracks() ?? [])];
    const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
    const recorder = new MediaRecorder(new MediaStream(tracks), {
      mimeType,
      videoBitsPerSecond: 2_000_000,
      audioBitsPerSecond: 64_000,
    });
    return await new Promise<Blob>((resolve, reject) => {
      const pieces: Blob[] = [];
      const stop = () => {
        if (recorder.state !== "inactive") recorder.stop();
      };
      const timer = setTimeout(stop, seconds * 1000);
      finish.addEventListener("abort", stop, { once: true });
      recorder.ondataavailable = (event) => pieces.push(event.data);
      recorder.onerror = () => {
        clearTimeout(timer);
        reject(new CameraError("Filming stopped unexpectedly. Please try again."));
      };
      recorder.onstop = () => {
        clearTimeout(timer);
        resolve(new Blob(pieces, { type: recorder.mimeType.split(";")[0] }));
      };
      recorder.onstart = onStart;
      recorder.start();
    });
  } finally {
    mic?.getTracks().forEach((track) => track.stop());
  }
}
