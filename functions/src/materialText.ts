/** Cached page text of course materials for study mode (server-only collection materialText). */
import { logger } from "firebase-functions";
import { db, now, storage } from "./lib/firebase.js";
import { materialPages } from "./logic/materialText.js";

export const materialTextPath = (courseId: string, materialId: string) => `materialText/${courseId}__${materialId}`;

/**
 * The material's pages, extracted once per uploaded file and cached. A file we cannot read
 * (not PDF or PowerPoint) caches as no pages; a failed download is not cached, so it is retried.
 */
export async function materialText(courseId: string, materialId: string, storagePath: string): Promise<string[]> {
  const ref = db.doc(materialTextPath(courseId, materialId));
  const cached = await ref.get();
  if (cached.exists && cached.get("storagePath") === storagePath) return (cached.get("pages") as string[] | undefined) ?? [];
  let pages: string[] | null;
  try {
    const [bytes] = await storage.bucket().file(storagePath).download();
    pages = await materialPages(storagePath, new Uint8Array(bytes));
  } catch (err) {
    logger.warn("material text: extraction failed", { courseId, materialId, err: String(err) });
    return [];
  }
  await ref.set({ courseId, materialId, storagePath, pages: pages ?? [], readable: pages !== null, extractedAt: now() });
  return pages ?? [];
}
