/**
 * Text of course materials, page by page (PDF) or slide by slide (PowerPoint), so the study AI
 * can read what the student has open. Diagrams carry no text; the prompt tells the model so.
 */
// unpdf (pdf.js) and jszip load only when a file is read: they are large, and every function
// shares one bundle, so importing them up front would slow every cold start.

/** Per page, so one dense page cannot crowd out the rest of a deck in Firestore (1 MiB a document). */
export const MAX_PAGE_CHARS = 8000;
export const MAX_PAGES = 400;

export function tidy(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_PAGE_CHARS);
}

export async function pdfPages(bytes: Uint8Array): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return (text as string[]).slice(0, MAX_PAGES).map(tidy);
}

const XML_ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const unescapeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => XML_ENTITIES[m]!);

/** Text of one slide's XML: each paragraph (<a:p>) on its own line, runs (<a:t>) joined. */
export function slideText(xml: string): string {
  const paragraphs = xml.split(/<a:p[ >]/).slice(1);
  const lines = paragraphs.map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => unescapeXml(m[1]!)).join(""));
  return tidy(lines.filter((l) => l.trim() !== "").join("\n"));
}

export async function pptxSlides(bytes: Uint8Array): Promise<string[]> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const slides = Object.keys(zip.files)
    .map((name) => ({ name, n: Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1]) }))
    .filter((s) => Number.isFinite(s.n))
    .sort((a, b) => a.n - b.n)
    .slice(0, MAX_PAGES);
  return Promise.all(slides.map(async (s) => slideText(await zip.file(s.name)!.async("string"))));
}

/** Pages of a material file by its name, or null for a kind we cannot read. */
export async function materialPages(fileName: string, bytes: Uint8Array): Promise<string[] | null> {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "pdf") return pdfPages(bytes);
  if (ext === "pptx") return pptxSlides(bytes);
  return null;
}
