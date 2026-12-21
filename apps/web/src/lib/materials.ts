import type { MaterialKind } from "@platform/shared";

export interface MaterialRow {
  id: string;
  kind: MaterialKind;
  title: string;
  status: string;
  order: number;
  week?: number;
  publishAt?: number;
  storagePath: string;
}

export const KIND_LABELS: Record<MaterialKind, string> = {
  slides: "Lecture slides",
  tut: "Tutorial sheets",
  lab: "Lab sheets",
  pyq: "Previous year questions",
  other: "Other",
};

const KIND_ORDER: MaterialKind[] = ["slides", "tut", "lab", "pyq", "other"];

/** Groups materials by kind (fixed order), sorted by week, then order, then title. */
export function groupMaterials(items: readonly MaterialRow[]): { kind: MaterialKind; label: string; items: MaterialRow[] }[] {
  return KIND_ORDER.map((kind) => ({
    kind,
    label: KIND_LABELS[kind],
    items: items
      .filter((m) => m.kind === kind)
      .sort(
        (a, b) =>
          (a.week ?? Number.MAX_SAFE_INTEGER) - (b.week ?? Number.MAX_SAFE_INTEGER) ||
          a.order - b.order ||
          a.title.localeCompare(b.title),
      ),
  })).filter((g) => g.items.length > 0);
}

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

export function validateUpload(file: { type: string; size: number; name: string }): string | null {
  if (!ALLOWED_TYPES.has(file.type)) return "Upload a PDF or PowerPoint (.pptx) file.";
  if (file.size > MAX_UPLOAD_BYTES) return "Files must be under 100 MB.";
  if (file.size === 0) return "That file is empty.";
  return null;
}

/** Storage-safe file name: keeps letters, digits, dot, dash, underscore. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return cleaned.length > 0 ? cleaned.slice(-120) : "file";
}

/** datetime-local input value <-> epoch ms, in the browser's time zone (IST for students). */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}
