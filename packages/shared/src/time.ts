/** Calendar day in India Standard Time (UTC+05:30, no daylight saving), used for daily usage limits. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDayKey(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}
