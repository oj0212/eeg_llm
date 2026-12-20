import { PanelResizeHandle } from "react-resizable-panels";

export function ResizeHandle({ direction }: { direction: "horizontal" | "vertical" }) {
  return (
    <PanelResizeHandle
      className={`group relative flex items-center justify-center bg-slate-200 transition-colors hover:bg-teal-600 data-[resize-handle-state=drag]:bg-teal-600 ${direction === "horizontal" ? "w-px cursor-col-resize before:absolute before:inset-y-0 before:-left-1 before:-right-1" : "h-px cursor-row-resize before:absolute before:inset-x-0 before:-top-1 before:-bottom-1"}`}
    />
  );
}

/** Clears saved pane sizes so the default layout comes back. */
export function resetLayout(storage: Storage = localStorage): void {
  for (const key of Object.keys(storage)) if (key.startsWith("react-resizable-panels:")) storage.removeItem(key);
}
