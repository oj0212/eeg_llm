import { describe, expect, it } from "vitest";
import { csvToObjects } from "../src/csv.js";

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
