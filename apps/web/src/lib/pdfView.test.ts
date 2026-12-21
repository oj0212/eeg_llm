import { describe, expect, it } from "vitest";
import { askAboutSelection, clampPage, mostVisiblePage, pageWidth, stepZoom } from "./pdfView";

describe("mostVisiblePage", () => {
  it("picks the page showing the most, the earlier on a tie", () => {
    expect(mostVisiblePage(new Map([[3, 0.2], [4, 0.9], [5, 0.1]]))).toBe(4);
    expect(mostVisiblePage(new Map([[7, 0.5], [6, 0.5]]))).toBe(6);
    expect(mostVisiblePage(new Map([[2, 0]]))).toBeNull();
    expect(mostVisiblePage(new Map())).toBeNull();
  });
});

describe("clampPage", () => {
  it("keeps a page number inside the document", () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(12, 10)).toBe(10);
    expect(clampPage(3.6, 10)).toBe(4);
    expect(clampPage(Number.NaN, 10)).toBe(1);
    expect(clampPage(5, 0)).toBe(1);
  });
});

describe("stepZoom", () => {
  it("moves one step, stops at the ends, and snaps from between steps", () => {
    expect(stepZoom(1, 1)).toBe(1.15);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(2, 1)).toBe(2);
    expect(stepZoom(0.6, -1)).toBe(0.6);
    expect(stepZoom(1.05, 1)).toBe(1.15);
    expect(stepZoom(1.05, -1)).toBe(1);
    expect(stepZoom(5, -1)).toBe(1.75);
  });
});

describe("pageWidth", () => {
  it("fits the pane less padding, scaled, with a floor", () => {
    expect(pageWidth(848, 1)).toBe(800);
    expect(pageWidth(848, 1.5)).toBe(1200);
    expect(pageWidth(100, 1)).toBe(240);
  });
});

describe("askAboutSelection", () => {
  it("quotes the selection with its page", () => {
    expect(askAboutSelection("  load-use\n  stall ", 4)).toBe('On page 4: "load-use stall"\n\nCan you explain this?');
    expect(askAboutSelection("x".repeat(2000), 1)).toContain(`"${"x".repeat(1500)}"`);
  });
});
