/** Collects program output up to a cap, so an infinite print loop cannot freeze the page. */
export const MAX_OUTPUT_CHARS = 100_000;

export type Stream = "stdout" | "stderr";

export class OutputBuffer {
  private parts: { stream: Stream; text: string }[] = [];
  private size = 0;
  truncated = false;

  constructor(private readonly cap = MAX_OUTPUT_CHARS) {}

  /** Returns the text actually kept (possibly shortened), or "" once the cap is hit. */
  append(stream: Stream, text: string): string {
    if (this.truncated) return "";
    const room = this.cap - this.size;
    const kept = text.length > room ? text.slice(0, room) : text;
    if (kept.length < text.length) this.truncated = true;
    if (kept) {
      const last = this.parts[this.parts.length - 1];
      if (last && last.stream === stream) last.text += kept;
      else this.parts.push({ stream, text: kept });
      this.size += kept.length;
    }
    return kept;
  }

  get chunks(): readonly { stream: Stream; text: string }[] {
    return this.parts;
  }

  text(stream: Stream): string {
    return this.parts.filter((p) => p.stream === stream).map((p) => p.text).join("");
  }
}
