import { useCallback, useEffect, useMemo, useRef } from "react";
import type { EditorEvent } from "@platform/shared";
import { api } from "./api";
import { EventQueue } from "./telemetry";

export const SNAPSHOT_MS = 20_000;

/** One event queue per question; flushed on a timer, on hide, on submit and on leaving. */
export function useTelemetry(courseId: string, asgId: string, enabled: boolean) {
  const queues = useRef(new Map<string, EventQueue>());

  const queueFor = useCallback(
    (qId: string) => {
      let q = queues.current.get(qId);
      if (!q) {
        q = new EventQueue(async (events) => {
          await api.logEditorEvents({ courseId, asgId, qId, events });
        });
        q.start();
        queues.current.set(qId, q);
      }
      return q;
    },
    [courseId, asgId],
  );

  const log = useCallback(
    (qId: string, event: EditorEvent) => {
      if (enabled) queueFor(qId).push(event);
    },
    [enabled, queueFor],
  );

  const flushAll = useCallback(async () => {
    await Promise.all([...queues.current.values()].map((q) => q.flush()));
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushAll();
    };
    document.addEventListener("visibilitychange", onHide);
    const all = queues.current;
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      for (const q of all.values()) {
        void q.flush();
        q.stop();
      }
    };
  }, [flushAll]);

  return useMemo(() => ({ log, flushAll }), [log, flushAll]);
}
