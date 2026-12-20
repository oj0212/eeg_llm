/**
 * Remembers what the student copied inside the platform (from the chat, the
 * question, or their own editor), so a paste can be labelled internal or
 * external. Whether a paste matches an AI answer is decided on the server.
 */
const MAX_REMEMBERED = 30;

function norm(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export class ClipboardTracker {
  private recent: string[] = [];

  record(text: string): void {
    const n = norm(text);
    if (!n) return;
    this.recent = [n, ...this.recent.filter((t) => t !== n)].slice(0, MAX_REMEMBERED);
  }

  isInternal(text: string): boolean {
    const n = norm(text);
    return n !== "" && this.recent.includes(n);
  }

  /** Listens for copy/cut anywhere in the page. Returns a function that stops listening. */
  attach(doc: Document): () => void {
    const onCopy = (e: ClipboardEvent) => {
      // Monaco and textareas put the text on clipboardData; plain page text is the selection.
      const data = e.clipboardData?.getData("text/plain");
      this.record(data || doc.getSelection()?.toString() || "");
    };
    doc.addEventListener("copy", onCopy);
    doc.addEventListener("cut", onCopy);
    return () => {
      doc.removeEventListener("copy", onCopy);
      doc.removeEventListener("cut", onCopy);
    };
  }
}

export const clipboard = new ClipboardTracker();
