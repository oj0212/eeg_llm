import { useEffect, useState } from "react";
import { IconCheck, IconCopy } from "./Icons";

/** Copies text and shows a tick for a moment. */
export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      aria-label={done ? "Copied" : label}
      title={done ? "Copied" : label}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => setDone(true), () => undefined);
      }}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-ink ${className}`}
    >
      {done ? <IconCheck width={14} height={14} /> : <IconCopy width={14} height={14} />}
      <span>{done ? "Copied" : label}</span>
    </button>
  );
}
