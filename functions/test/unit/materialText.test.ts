import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { MAX_PAGE_CHARS, materialPages, pdfPages, pptxSlides, slideText, tidy } from "../../src/logic/materialText.js";
// @ts-expect-error plain .mjs without types
import { slidesPdf, textPdf } from "../../../infra/demo/pdf.mjs";

describe("tidy", () => {
  it("collapses spaces and blank lines, trims, and caps the length", () => {
    expect(tidy("  a \t b\r\n\n\n\n c  ")).toBe("a b\n\nc");
    expect(tidy("x".repeat(MAX_PAGE_CHARS + 10))).toHaveLength(MAX_PAGE_CHARS);
  });
});

describe("PDF text", () => {
  it("reads each page of a PDF", async () => {
    const pages = await pdfPages(new Uint8Array(slidesPdf("Lecture 2", [["The 5-stage pipeline", "IF ID EX MEM WB"], ["Hazards (data)"]])));
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("The 5-stage pipeline");
    expect(pages[1]).toContain("Hazards (data)");
    expect(await materialPages("courses/ca/x/Lecture.PDF", new Uint8Array(textPdf("T", ["one"])))).toEqual([expect.stringContaining("one")]);
  });
});

describe("PowerPoint text", () => {
  it("reads paragraphs of each slide in slide order, unescaping XML", () => {
    expect(slideText('<p:sld><a:p><a:r><a:t>Pipe</a:t></a:r><a:r><a:t>lining &amp; hazards</a:t></a:r></a:p><a:p><a:r><a:t></a:t></a:r></a:p><a:p lvl="1"><a:t>&lt;IF&gt; &quot;ID&quot; &apos;EX&apos;</a:t></a:p></p:sld>')).toBe(
      "Pipelining & hazards\n<IF> \"ID\" 'EX'",
    );
  });
  it("orders slides by number, not by name", async () => {
    const zip = new JSZip();
    zip.file("ppt/slides/slide10.xml", "<a:p><a:t>ten</a:t></a:p>");
    zip.file("ppt/slides/slide2.xml", "<a:p><a:t>two</a:t></a:p>");
    zip.file("ppt/slides/_rels/slide2.xml.rels", "<x/>");
    zip.file("ppt/presentation.xml", "<x/>");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    expect(await pptxSlides(bytes)).toEqual(["two", "ten"]);
    expect(await materialPages("deck.pptx", bytes)).toEqual(["two", "ten"]);
  });
  it("returns null for files it cannot read", async () => {
    expect(await materialPages("notes.docx", new Uint8Array([1, 2]))).toBeNull();
  });
});
