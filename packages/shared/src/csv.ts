/** Minimal CSV reader for roster uploads (RFC 4180 quoting, CRLF, BOM). */
/** Parses simple CSV text with a header row: email,name,bitsId,section,role. Quoted fields supported. */
export function csvToObjects(text: string): Record<string, string>[] {
  const lines = splitCsvRecords(text.replace(/^\uFEFF/, ""));
  const header = lines.shift();
  if (!header) return [];
  const keys = header.map((h) => h.trim());
  return lines
    .filter((cells) => cells.some((c) => c.trim() !== ""))
    .map((cells) => Object.fromEntries(keys.map((k, i) => [k, cells[i] ?? ""])));
}

function splitCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      record.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}
