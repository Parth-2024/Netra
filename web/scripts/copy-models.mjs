// The face models ship inside the face-api package. Serve them ourselves, so faces never
// depend on, or are seen by, another site.
import { copyFileSync, mkdirSync } from "node:fs";

const from = new URL("../node_modules/@vladmandic/face-api/model/", import.meta.url);
const to = new URL("../public/models/", import.meta.url);
mkdirSync(to, { recursive: true });
for (const model of ["ssd_mobilenetv1", "face_landmark_68", "face_recognition"]) {
  for (const file of [`${model}_model-weights_manifest.json`, `${model}_model.bin`]) {
    copyFileSync(new URL(file, from), new URL(file, to));
  }
}
