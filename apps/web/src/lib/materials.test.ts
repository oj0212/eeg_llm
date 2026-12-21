import { describe, expect, it } from "vitest";
import { fromLocalInput, groupMaterials, safeFileName, toLocalInput, validateUpload, type MaterialRow } from "./materials";

const m = (over: Partial<MaterialRow>): MaterialRow => ({
  id: "x",
  kind: "slides",
  title: "T",
  status: "published",
  order: 0,
  storagePath: "p",
  ...over,
});

describe("groupMaterials", () => {
  it("groups in fixed kind order, skipping empty groups", () => {
    const groups = groupMaterials([m({ id: "a", kind: "lab" }), m({ id: "b", kind: "slides" })]);
    expect(groups.map((g) => g.kind)).toEqual(["slides", "lab"]);
    expect(groups[0]!.label).toBe("Lecture slides");
    expect(groupMaterials([m({ id: "p", kind: "pyq" }), m({ id: "o", kind: "other" })]).map((g) => g.label)).toEqual(["Previous year questions", "Other"]);
  });
  it("sorts by week, then order, then title, with no week last", () => {
    const groups = groupMaterials([
      m({ id: "nw", title: "No week" }),
      m({ id: "w2", week: 2 }),
      m({ id: "w1b", week: 1, order: 2 }),
      m({ id: "w1a2", week: 1, order: 1, title: "B" }),
      m({ id: "w1a1", week: 1, order: 1, title: "A" }),
    ]);
    expect(groups[0]!.items.map((i) => i.id)).toEqual(["w1a1", "w1a2", "w1b", "w2", "nw"]);
  });
  it("returns nothing for no materials", () => {
    expect(groupMaterials([])).toEqual([]);
  });
});

describe("validateUpload", () => {
  it.each([
    [{ type: "application/pdf", size: 10, name: "a.pdf" }, null],
    [{ type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", size: 10, name: "a.pptx" }, null],
    [{ type: "image/png", size: 10, name: "a.png" }, "Upload a PDF or PowerPoint (.pptx) file."],
    [{ type: "application/pdf", size: 101 * 1024 * 1024, name: "big.pdf" }, "Files must be under 100 MB."],
    [{ type: "application/pdf", size: 0, name: "e.pdf" }, "That file is empty."],
  ])("%j -> %s", (file, expected) => {
    expect(validateUpload(file)).toBe(expected);
  });
});

describe("safeFileName", () => {
  it("replaces unsafe characters", () => {
    expect(safeFileName("Lecture 3: Pipelining (final).pdf")).toBe("Lecture_3_Pipelining_final_.pdf");
  });
  it("never returns an empty name", () => {
    expect(safeFileName("///")).toBe("file");
  });
  it("caps length, keeping the extension end", () => {
    const name = safeFileName("a".repeat(300) + ".pdf");
    expect(name.length).toBe(120);
    expect(name.endsWith(".pdf")).toBe(true);
  });
});

describe("local datetime conversion", () => {
  it("round-trips", () => {
    const ms = new Date(2027, 0, 15, 14, 30).getTime();
    expect(fromLocalInput(toLocalInput(ms))).toBe(ms);
  });
  it("rejects malformed input", () => {
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("2027-13-45T99:99")).toBeNull();
  });
});
