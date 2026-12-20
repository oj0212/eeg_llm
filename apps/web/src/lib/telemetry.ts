/**
 * Batches editor events and sends them to the server: every 10 seconds, when
 * 40 are waiting, or on flush (submit, leaving the page). Failed sends are
 * kept and retried, up to a cap, so a flaky network loses nothing.
 */
import type { EditorEvent } from "@platform/shared";

export const BATCH_SIZE = 40;
export const MAX_PENDING = 1000;
export const FLUSH_MS = 10_000;

export class EventQueue {
  private pending: EditorEvent[] = [];
  /** Events at the front of `pending` currently being sent; trimming never touches them. */
  private inFlight = 0;
  private flushing: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  dropped = 0;

  constructor(private readonly send: (events: EditorEvent[]) => Promise<void>) {}

  push(event: EditorEvent): void {
    this.pending.push(event);
    const overflow = this.pending.length - MAX_PENDING;
    if (overflow > 0) {
      // Drop the oldest events that are not mid-send; count them for diagnostics.
      this.pending.splice(this.inFlight, overflow);
      this.dropped += overflow;
    }
    if (this.pending.length >= BATCH_SIZE) void this.flush();
  }

  get size(): number {
    return this.pending.length;
  }

  start(): void {
    this.timer ??= setInterval(() => void this.flush(), FLUSH_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Single-flight: concurrent callers share one drain, so no event is ever sent twice. */
  flush(): Promise<void> {
    if (this.flushing) {
      this.again = true;
      return this.flushing;
    }
    this.flushing = (async () => {
      let ok = true;
      do {
        this.again = false;
        ok = await this.drain();
      } while (ok && this.again && this.pending.length > 0);
    })().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  /** Sends everything pending. Returns false if a send failed (events kept for retry). */
  private async drain(): Promise<boolean> {
    while (this.pending.length > 0) {
      const batch = this.pending.slice(0, BATCH_SIZE);
      this.inFlight = batch.length;
      try {
        await this.send(batch);
        this.pending = this.pending.slice(batch.length);
      } catch {
        return false;
      } finally {
        this.inFlight = 0;
      }
    }
    return true;
  }
}
