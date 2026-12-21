/** Pure helpers for the study viewer, kept out of the component so they are unit-tested. */

export const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2] as const;

/** The page that shows the most of itself; ties go to the earlier page. Null when none is visible. */
export function mostVisiblePage(visible: ReadonlyMap<number, number>): number | null {
  let best: number | null = null;
  let bestRatio = 0;
  for (const [page, ratio] of [...visible.entries()].sort((a, b) => a[0] - b[0])) {
    if (ratio > bestRatio) {
      best = page;
      bestRatio = ratio;
    }
  }
  return best;
}

export function clampPage(page: number, count: number): number {
  if (!Number.isFinite(page) || count < 1) return 1;
  return Math.min(Math.max(1, Math.round(page)), count);
}

/** Next zoom step in a direction, staying within the steps. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const i = ZOOM_STEPS.findIndex((z) => z >= zoom - 1e-9);
  const at = i === -1 ? ZOOM_STEPS.length - 1 : i;
  const exact = Math.abs(ZOOM_STEPS[at]! - zoom) < 1e-9;
  const next = direction === 1 ? (exact ? at + 1 : at) : at - 1;
  return ZOOM_STEPS[Math.min(Math.max(next, 0), ZOOM_STEPS.length - 1)]!;
}

/** CSS width of a page: the pane's width less padding, times the zoom, never below 240px. */
export function pageWidth(paneWidth: number, zoom: number, padding = 48): number {
  return Math.max(240, Math.floor((paneWidth - padding) * zoom));
}

/** Text selected on a slide, cleaned up and quoted into a message the student can finish. */
export function askAboutSelection(selected: string, page: number): string {
  const text = selected.replace(/\s+/g, " ").trim().slice(0, 1500);
  return `On page ${page}: "${text}"\n\nCan you explain this?`;
}
