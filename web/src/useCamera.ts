import { useCallback, useEffect, useRef, useState } from "react";
import { openCamera } from "./lib/camera";

/** Keeps one camera stream on one <video>, and lets go of it whenever it isn't on screen. */
export function useCamera(facing: "environment" | "user", wanted: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const opening = useRef<Promise<MediaStream> | null>(null);
  const [on, setOn] = useState(false);

  const close = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    opening.current = null;
    if (video.current) video.current.srcObject = null;
    setOn(false);
  }, []);

  const open = useCallback((): Promise<MediaStream> => {
    if (stream.current?.active) return Promise.resolve(stream.current);
    if (opening.current) return opening.current;
    const attempt: Promise<MediaStream> = openCamera(facing).then(
      async (camera) => {
        if (opening.current !== attempt) {
          // Closed while the permission question was showing.
          camera.getTracks().forEach((track) => track.stop());
          throw new DOMException("Camera closed", "AbortError");
        }
        opening.current = null;
        stream.current = camera;
        if (video.current) {
          video.current.srcObject = camera;
          await video.current.play().catch(() => undefined);
        }
        setOn(true);
        return camera;
      },
      (error) => {
        if (opening.current === attempt) opening.current = null;
        throw error;
      },
    );
    opening.current = attempt;
    return attempt;
  }, [facing]);

  useEffect(() => {
    if (!wanted) return;
    const openIfAllowed = async () => {
      if (document.hidden) return close();
      // Never surprise anyone with a permission question. Reopen only if already allowed.
      const state = await navigator.permissions
        ?.query({ name: "camera" as PermissionName })
        .then((permission) => permission.state)
        .catch(() => "prompt");
      if (state === "granted" && !document.hidden && live) open().catch(() => undefined);
    };
    let live = true;
    void openIfAllowed();
    document.addEventListener("visibilitychange", openIfAllowed);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", openIfAllowed);
      close();
    };
  }, [wanted, open, close]);

  return { video, open, on };
}
