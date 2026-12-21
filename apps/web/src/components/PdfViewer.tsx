/**
 * The study viewer: a PDF drawn page by page with pdf.js (only pages near the view are drawn),
 * with selectable text, a page counter that follows scrolling, zoom, and "Ask AI" on selected text.
 * If the file cannot be loaded here (for example the storage bucket refuses cross-origin reads),
 * it falls back to the browser's own viewer with a page box, so study mode still works.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { GlobalWorkerOptions, TextLayer, getDocument, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
import { askAboutSelection, clampPage, mostVisiblePage, pageWidth, stepZoom } from "../lib/pdfView";
import { IconSparkle } from "./Icons";

GlobalWorkerOptions.workerSrc = workerUrl;

interface Props {
  url: string;
  title: string;
  /** Called with the page most in view and the page count. */
  onPage: (page: number, count: number) => void;
  /** Called with a ready-made question about the selected text. */
  onAsk?: (message: string) => void;
}

export function PdfViewer({ url, title, onPage, onAsk }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState(9 / 16);
  const [zoom, setZoom] = useState(1);
  const [paneWidth, setPaneWidth] = useState(800);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("1");
  const [selection, setSelection] = useState<{ text: string; x: number; y: number; page: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const visible = useRef(new Map<number, number>());

  useEffect(() => {
    let cancelled = false;
    const task = getDocument({ url });
    task.promise
      .then(async (d) => {
        const first = await d.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (cancelled) return;
        setRatio(vp.height / vp.width);
        setDoc(d);
        onPage(1, d.numPages);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      void task.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setPaneWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc, failed]);

  const report = useCallback(
    (n: number, r: number) => {
      visible.current.set(n, r);
      const best = mostVisiblePage(visible.current);
      if (best !== null && doc) {
        setPage((p) => (p === best ? p : best));
        onPage(best, doc.numPages);
      }
    },
    [doc, onPage],
  );

  useEffect(() => setTyped(String(page)), [page]);

  function goTo(n: number) {
    if (!doc) return;
    const target = clampPage(n, doc.numPages);
    scroller.current?.querySelector(`[data-page="${target}"]`)?.scrollIntoView({ block: "start" });
  }

  function onMouseUp() {
    const sel = window.getSelection();
    const text = sel?.toString().trim() ?? "";
    if (!onAsk || !sel || text.length < 2 || !scroller.current) return setSelection(null);
    const range = sel.getRangeAt(0);
    const host = (range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest("[data-page]");
    if (!host || !scroller.current.contains(host)) return setSelection(null);
    const box = range.getBoundingClientRect();
    const outer = scroller.current.getBoundingClientRect();
    setSelection({ text, page: Number(host.getAttribute("data-page")), x: box.left - outer.left + box.width / 2, y: box.top - outer.top + scroller.current.scrollTop - 8 });
  }

  if (failed) return <FallbackViewer url={url} title={title} onPage={onPage} />;

  const width = pageWidth(paneWidth, zoom);
  const count = doc?.numPages ?? 0;
  return (
    <div className="flex h-full flex-col bg-slate-100">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-surface px-3 py-1.5 text-sm">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => goTo(page - 1)} className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40">‹</button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            goTo(Number(typed));
          }}
          className="flex items-center gap-1.5 text-slate-600"
        >
          <input aria-label="Page" value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" className="w-12 rounded-md border border-slate-300 bg-canvas px-1.5 py-0.5 text-center" />
          <span>of {count || "…"}</span>
        </form>
        <button type="button" aria-label="Next page" disabled={page >= count} onClick={() => goTo(page + 1)} className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40">›</button>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => stepZoom(z, -1))} className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100">−</button>
          <button type="button" aria-label="Fit width" onClick={() => setZoom(1)} className="w-12 rounded-md py-1 text-xs text-slate-600 hover:bg-slate-100">{Math.round(zoom * 100)}%</button>
          <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => stepZoom(z, 1))} className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100">+</button>
        </div>
      </div>
      <div ref={scroller} onMouseUp={onMouseUp} onScroll={() => selection && setSelection(null)} aria-label={`${title}, page ${page} of ${count}`} className="relative min-h-0 flex-1 overflow-auto px-6 py-4">
        {!doc && <div role="status" aria-label="Loading document" className="skeleton mx-auto aspect-video w-full max-w-3xl" />}
        {doc &&
          Array.from({ length: count }, (_, i) => (
            <PdfPage key={i + 1} doc={doc} n={i + 1} width={width} ratio={ratio} root={scroller} onVisible={report} />
          ))}
        {selection && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onAsk?.(askAboutSelection(selection.text, selection.page));
              setSelection(null);
              window.getSelection()?.removeAllRanges();
            }}
            style={{ left: selection.x, top: selection.y }}
            className="absolute z-10 flex -translate-x-1/2 -translate-y-full items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-canvas shadow-lg"
          >
            <IconSparkle width={14} height={14} />
            Ask AI about this
          </button>
        )}
      </div>
    </div>
  );
}

function PdfPage({ doc, n, width, ratio, root, onVisible }: { doc: PDFDocumentProxy; n: number; width: number; ratio: number; root: React.RefObject<HTMLDivElement | null>; onVisible: (n: number, r: number) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(n <= 2);
  const [height, setHeight] = useState(Math.round(width * ratio));

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const nearObs = new IntersectionObserver(([e]) => e!.isIntersecting && setNear(true), { root: root.current, rootMargin: "1200px 0px" });
    const seen = new IntersectionObserver(([e]) => onVisible(n, e!.isIntersecting ? e!.intersectionRatio : 0), { root: root.current, threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    nearObs.observe(el);
    seen.observe(el);
    return () => {
      nearObs.disconnect();
      seen.disconnect();
    };
  }, [n, root, onVisible]);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let layer: TextLayer | null = null;
    (async () => {
      const page: PDFPageProxy = await doc.getPage(n);
      if (cancelled || !canvas.current || !textLayer.current) return;
      const base = page.getViewport({ scale: 1 });
      const scale = width / base.width;
      const viewport = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      const c = canvas.current;
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      c.style.width = `${Math.floor(viewport.width)}px`;
      c.style.height = `${Math.floor(viewport.height)}px`;
      setHeight(Math.floor(viewport.height));
      const render = page.render({ canvas: c, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
      task = render;
      await render.promise;
      if (cancelled) return;
      const container = textLayer.current;
      container.replaceChildren();
      container.style.setProperty("--scale-factor", String(scale));
      container.style.setProperty("--total-scale-factor", String(scale));
      layer = new TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
      await layer.render();
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
    };
  }, [doc, n, near, width]);

  return (
    <div ref={holder} data-page={n} className="relative mx-auto mb-4 bg-white shadow-sm ring-1 ring-slate-200" style={{ width, height: near ? height : Math.round(width * ratio) }}>
      {near && <canvas ref={canvas} aria-label={`Page ${n}`} />}
      <div ref={textLayer} className="textLayer" />
    </div>
  );
}

/** The browser's own PDF viewer, with a page box so the AI still knows where the student is. */
function FallbackViewer({ url, title, onPage }: { url: string; title: string; onPage: (page: number, count: number) => void }) {
  const [typed, setTyped] = useState("1");
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-surface px-3 py-1.5 text-sm text-slate-600">
        <label className="flex items-center gap-1.5">
          Page you are reading
          <input
            aria-label="Page"
            value={typed}
            inputMode="numeric"
            onChange={(e) => {
              setTyped(e.target.value);
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n >= 1) onPage(Math.round(n), 0);
            }}
            className="w-12 rounded-md border border-slate-300 bg-canvas px-1.5 py-0.5 text-center"
          />
        </label>
        <span className="text-xs text-slate-500">Set this so the AI reads the right page.</span>
      </div>
      <iframe title={title} src={`${url}#toolbar=0`} className="min-h-0 w-full flex-1 bg-surface" />
    </div>
  );
}
