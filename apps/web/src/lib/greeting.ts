export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** "Asha Rao" -> "Asha"; titles keep the full name: "Prof. S. R. Gandhi". */
export function addressName(name: string): string {
  const trimmed = name.trim();
  if (/^(prof|dr|professor)\.?\s/i.test(trimmed)) return trimmed;
  return trimmed.split(/\s+/)[0] ?? trimmed;
}
