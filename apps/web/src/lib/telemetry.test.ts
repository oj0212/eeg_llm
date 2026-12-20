import { describe, expect, it, vi } from "vitest";
import type { EditorEvent } from "@platform/shared";
import { BATCH_SIZE, EventQueue, FLUSH_MS, MAX_PENDING } from "./telemetry";

const ev = (n: number): EditorEvent => ({ type: "focus", clientTs: n, state: "lost" });

describe("EventQueue", () => {
  it("sends in batches of at most 40, in order", async () => {
    const sent: number[][] = [];
    const q = new EventQueue(async (b) => void sent.push(b.map((e) => e.clientTs)));
    for (let i = 0; i < 39; i++) q.push(ev(i));
    expect(sent).toEqual([]);
    q.push(ev(39));
    await q.flush();
    expect(sent).toEqual([Array.from({ length: 40 }, (_, i) => i)]);
    expect(q.size).toBe(0);
  });
  it("splits a large backlog into several batches", async () => {
    const sizes: number[] = [];
    let fail = true;
    const q = new EventQueue(async (b) => {
      if (fail) throw new Error("offline");
      sizes.push(b.length);
    });
    for (let i = 0; i < 95; i++) q.push(ev(i));
    await q.flush();
    expect(q.size).toBe(95);
    fail = false;
    await q.flush();
    expect(sizes).toEqual([BATCH_SIZE, BATCH_SIZE, 15]);
  });
  it("keeps events after a failed send and retries them", async () => {
    let fail = true;
    const sent: EditorEvent[] = [];
    const q = new EventQueue(async (b) => {
      if (fail) throw new Error("offline");
      sent.push(...b);
    });
    q.push(ev(1));
    await q.flush();
    expect(q.size).toBe(1);
    fail = false;
    await q.flush();
    expect(sent).toEqual([ev(1)]);
  });
  it("drops the oldest beyond the cap and counts them", () => {
    const q = new EventQueue(() => new Promise(() => undefined));
    for (let i = 0; i < MAX_PENDING + 5; i++) q.push(ev(i));
    expect(q.size).toBeLessThanOrEqual(MAX_PENDING);
    expect(q.dropped).toBeGreaterThan(0);
  });
  it("flushes on a timer while started", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => undefined);
    const q = new EventQueue(send);
    q.start();
    q.start();
    q.push(ev(1));
    await vi.advanceTimersByTimeAsync(FLUSH_MS + 1);
    expect(send).toHaveBeenCalledTimes(1);
    q.stop();
    q.push(ev(2));
    await vi.advanceTimersByTimeAsync(FLUSH_MS * 2);
    expect(send).toHaveBeenCalledTimes(1);
    q.stop();
    vi.useRealTimers();
  });
  it("never sends an event twice when flushes overlap", async () => {
    let release!: () => void;
    const sent: number[] = [];
    const q = new EventQueue((b) => {
      sent.push(...b.map((e) => e.clientTs));
      return sent.length === BATCH_SIZE ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    });
    for (let i = 0; i < BATCH_SIZE; i++) q.push(ev(i));
    q.push(ev(99));
    const a = q.flush();
    const b = q.flush();
    release();
    await Promise.all([a, b]);
    expect(sent).toEqual([...Array.from({ length: BATCH_SIZE }, (_, i) => i), 99]);
    expect(new Set(sent).size).toBe(sent.length);
  });

  it("never trims events that are mid-send", async () => {
    let release!: () => void;
    const sent: number[] = [];
    const q = new EventQueue((b) => {
      sent.push(...b.map((e) => e.clientTs));
      return sent.length === BATCH_SIZE ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    });
    for (let i = 0; i < BATCH_SIZE; i++) q.push(ev(i));
    for (let i = 0; i < MAX_PENDING; i++) q.push(ev(1000 + i));
    release();
    await q.flush();
    expect(sent.slice(0, BATCH_SIZE)).toEqual(Array.from({ length: BATCH_SIZE }, (_, i) => i));
    expect(new Set(sent).size).toBe(sent.length);
    expect(q.dropped).toBe(BATCH_SIZE);
  });

  it("waits for an in-flight send before flushing again", async () => {
    let release!: () => void;
    const batches: number[] = [];
    const q = new EventQueue((b) => {
      batches.push(b.length);
      return batches.length === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    });
    for (let i = 0; i < BATCH_SIZE; i++) q.push(ev(i));
    q.push(ev(99));
    const second = q.flush();
    release();
    await second;
    expect(batches).toEqual([BATCH_SIZE, 1]);
    expect(q.size).toBe(0);
  });
});
