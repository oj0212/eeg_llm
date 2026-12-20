/**
 * Removes Pyodide's internal frames from a Python traceback so students see
 * only their own code (shown as main.py), the way a normal Python prints it.
 */
export function cleanTraceback(text: string): string {
  const lines = text.replace(/\n$/, "").split("\n");
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const frame = line.match(/^\s+File "([^"]+)"/);
    if (frame) {
      skipping = frame[1] !== "<exec>" && frame[1] !== "main.py";
      if (!skipping) out.push(line.replace('"<exec>"', '"main.py"'));
      continue;
    }
    // Code-context lines (indented) belong to the frame above them.
    if (skipping && /^\s/.test(line)) continue;
    skipping = false;
    out.push(line);
  }
  return out.join("\n") + "\n";
}
