import { describe, expect, it } from "vitest";
import { cleanTraceback } from "./traceback";

const pyodideSyntax = `Traceback (most recent call last):
  File "/lib/python312.zip/_pyodide/_base.py", line 606, in eval_code_async
    .compile()
     ^^^^^^^^^
  File "/lib/python312.zip/_pyodide/_base.py", line 297, in compile
    self._gen.send(self.ast)
  File "<exec>", line 5
SyntaxError: 'return' outside function
`;

const pyodideRuntime = `Traceback (most recent call last):
  File "/lib/python312.zip/_pyodide/_base.py", line 574, in eval_code_async
    await CodeRunner(
  File "<exec>", line 3, in <module>
  File "<exec>", line 2, in f
NameError: name 'undefined_name' is not defined
`;

describe("cleanTraceback", () => {
  it("drops Pyodide frames and their code lines, renaming <exec> to main.py", () => {
    expect(cleanTraceback(pyodideSyntax)).toBe(`Traceback (most recent call last):
  File "main.py", line 5
SyntaxError: 'return' outside function
`);
  });
  it("keeps every user frame of a runtime error", () => {
    expect(cleanTraceback(pyodideRuntime)).toBe(`Traceback (most recent call last):
  File "main.py", line 3, in <module>
  File "main.py", line 2, in f
NameError: name 'undefined_name' is not defined
`);
  });
  it("leaves plain messages alone", () => {
    expect(cleanTraceback("KeyboardInterrupt")).toBe("KeyboardInterrupt\n");
  });
});
