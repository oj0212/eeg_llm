/**
 * IP and CIDR matching for the "lab network" access mode. Supports IPv4,
 * IPv6 (including :: compression) and IPv4-mapped IPv6 addresses such as
 * ::ffff:10.0.0.5, which Cloud Functions may report for IPv4 clients.
 */

interface ParsedIp {
  version: 4 | 6;
  value: bigint;
}

function parseIPv4(text: string): bigint | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = (value << 8n) | BigInt(n);
  }
  return value;
}

function parseIPv6(text: string): bigint | null {
  let input = text;
  // Embedded IPv4 tail, e.g. ::ffff:10.0.0.5
  let tail: bigint[] = [];
  const lastColon = input.lastIndexOf(":");
  if (input.includes(".")) {
    const v4 = parseIPv4(input.slice(lastColon + 1));
    if (v4 === null) return null;
    tail = [(v4 >> 16n) & 0xffffn, v4 & 0xffffn];
    input = input.slice(0, lastColon + 1) + "0:0";
  }
  const doubleColon = input.split("::");
  if (doubleColon.length > 2) return null;
  const head = doubleColon[0] ? doubleColon[0].split(":") : [];
  const rest = doubleColon.length === 2 && doubleColon[1] ? doubleColon[1].split(":") : [];
  const groupsGiven = head.length + rest.length;
  if (doubleColon.length === 1 && groupsGiven !== 8) return null;
  if (doubleColon.length === 2 && groupsGiven > 7) return null;
  const zeros = new Array<string>(8 - groupsGiven).fill("0");
  const groups = doubleColon.length === 2 ? [...head, ...zeros, ...rest] : head;
  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(group)) return null;
    value = (value << 16n) | BigInt(parseInt(group, 16));
  }
  if (tail.length === 2) {
    value = (value & ~0xffffffffn) | (tail[0]! << 16n) | tail[1]!;
  }
  return value;
}

export function parseIp(text: string): ParsedIp | null {
  const trimmed = text.trim();
  if (trimmed.includes(":")) {
    const value = parseIPv6(trimmed);
    if (value === null) return null;
    // Treat IPv4-mapped IPv6 as plain IPv4 so lab ranges written in IPv4 match.
    if (value >> 32n === 0xffffn) return { version: 4, value: value & 0xffffffffn };
    return { version: 6, value };
  }
  const v4 = parseIPv4(trimmed);
  return v4 === null ? null : { version: 4, value: v4 };
}

/** Splits "a.b.c.d/nn"; split() always yields at least one part. */
function splitCidr(cidr: string): { range: string; prefixText: string | undefined; parts: number } {
  const parts = cidr.trim().split("/");
  return { range: parts[0] as string, prefixText: parts[1], parts: parts.length };
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const { range, prefixText, parts } = splitCidr(cidr);
  if (parts > 2) return false;
  const parsedIp = parseIp(ip);
  const parsedRange = parseIp(range);
  if (!parsedIp || !parsedRange || parsedIp.version !== parsedRange.version) return false;
  const bits = parsedRange.version === 4 ? 32 : 128;
  const prefix = prefixText === undefined ? bits : Number(prefixText);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) return false;
  const shift = BigInt(bits - prefix);
  return parsedIp.value >> shift === parsedRange.value >> shift;
}

export function ipInAnyCidr(ip: string | undefined, cidrs: readonly string[]): boolean {
  if (!ip) return false;
  return cidrs.some((cidr) => ipInCidr(ip, cidr));
}

/** True when the CIDR string is well formed; used to validate admin input. */
export function isValidCidr(cidr: string): boolean {
  const { range, prefixText, parts } = splitCidr(cidr);
  if (parts > 2) return false;
  const parsed = parseIp(range);
  if (!parsed) return false;
  if (prefixText === undefined) return true;
  if (!/^\d{1,3}$/.test(prefixText)) return false;
  return Number(prefixText) <= (parsed.version === 4 ? 32 : 128);
}
