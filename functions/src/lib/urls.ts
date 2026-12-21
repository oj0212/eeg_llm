import { randomUUID } from "node:crypto";
import type { storage } from "./firebase.js";

type File = ReturnType<ReturnType<(typeof storage)["bucket"]>["file"]>;

/**
 * A short-lived read link for a Cloud Storage file. In production this is a signed URL.
 * The Storage emulator cannot sign, so under the emulator only, the file gets a download
 * token instead; that is what lets local development and the full-stack tests open files.
 */
export async function readUrl(file: File, opts: { expiresAt: number; disposition?: string }): Promise<string> {
  const emulatorHost = process.env.FUNCTIONS_EMULATOR === "true" ? process.env.STORAGE_EMULATOR_HOST : undefined;
  if (emulatorHost) {
    const token = randomUUID();
    await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: token } });
    const host = emulatorHost.replace(/^https?:\/\//, "");
    return `http://${host}/v0/b/${file.bucket.name}/o/${encodeURIComponent(file.name)}?alt=media&token=${token}`;
  }
  const [url] = await file.getSignedUrl({ action: "read", expires: opts.expiresAt, ...(opts.disposition ? { responseDisposition: opts.disposition } : {}) });
  return url;
}
