import { describe, expect, it } from "vitest";
import { csvToObjects, toCsv, toJsonl } from "../src/csv.js";

describe("csvToObjects", () => {
  it("parses a header and rows, with quotes, escaped quotes, CRLF and a BOM", () => {
    const text = '\uFEFFemail,name,section\r\na@x.com,"Rao, Asha",P1\r\nb@x.com,"Say ""hi""",P2\n\n';
    expect(csvToObjects(text)).toEqual([
      { email: "a@x.com", name: "Rao, Asha", section: "P1" },
      { email: "b@x.com", name: 'Say "hi"', section: "P2" },
    ]);
  });
  it("handles a last line without a newline and short rows", () => {
    expect(csvToObjects("email,name,section\na@x.com,A")).toEqual([{ email: "a@x.com", name: "A", section: "" }]);
  });
  it("returns nothing for empty input", () => {
    expect(csvToObjects("")).toEqual([]);
  });
  it("keeps a quoted newline inside a field", () => {
    expect(csvToObjects('email,name\na@x.com,"Line1\nLine2"\n')).toEqual([{ email: "a@x.com", name: "Line1\nLine2" }]);
  });
});

describe("toCsv", () => {
  it("quotes commas, quotes and newlines, and serialises objects", () => {
    const csv = toCsv([{ a: 'He said "hi", ok', b: "line1\nline2", c: { x: 1 }, d: null, e: 3 }], ["a", "b", "c", "d", "e"]);
    expect(csv).toBe('a,b,c,d,e\n"He said ""hi"", ok","line1\nline2","{""x"":1}",,3\n');
  });
  it("neutralises spreadsheet formulas", () => {
    expect(toCsv([{ a: "=HYPERLINK(1)" }, { a: "+1" }, { a: "-2" }, { a: "@x" }], ["a"])).toBe("a\n'=HYPERLINK(1)\n'+1\n'-2\n'@x\n");
  });
  it("writes a header for no rows", () => expect(toCsv([], ["a", "b"])).toBe("a,b\n"));
});

describe("toJsonl", () => {
  it("writes one object per line", () => {
    expect(toJsonl([{ a: 1 }, { b: "x" }])).toBe('{"a":1}\n{"b":"x"}\n');
    expect(toJsonl([])).toBe("");
  });
});

