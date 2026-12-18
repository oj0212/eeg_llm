import { describe, expect, it } from "vitest";
import { ipInAnyCidr, ipInCidr, isValidCidr, parseIp } from "../src/network.js";

describe("parseIp", () => {
  it.each([
    ["10.0.0.1", 4],
    ["255.255.255.255", 4],
    ["0.0.0.0", 4],
    ["::1", 6],
    ["::", 6],
    ["2001:db8::1", 6],
    ["2001:0db8:0000:0000:0000:0000:0000:0001", 6],
    ["1:2:3:4:5:6:7::", 6],
    ["fe80::1:2", 6],
    ["::ffff:10.0.0.5", 4],
    ["  10.0.0.1  ", 4],
  ] as const)("parses %s as IPv%i", (ip, version) => {
    expect(parseIp(ip)?.version).toBe(version);
  });

  it("maps ::ffff:a.b.c.d onto the plain IPv4 value", () => {
    expect(parseIp("::ffff:10.0.0.5")?.value).toBe(parseIp("10.0.0.5")?.value);
  });

  it.each([
    "",
    "10.0.0",
    "10.0.0.256",
    "10.0.0.-1",
    "10.0.0.1.2",
    "a.b.c.d",
    "1::2::3",
    "1:2:3:4:5:6:7:8:9",
    "1:2:3:4:5:6:7",
    "1:2:3:4:5:6:7:8::",
    "12345::",
    "g::1",
    "::ffff:10.0.0.999",
  ])("rejects %j", (ip) => {
    expect(parseIp(ip)).toBeNull();
  });
});

describe("ipInCidr", () => {
  it.each([
    ["10.20.5.7", "10.20.0.0/16", true],
    ["10.21.5.7", "10.20.0.0/16", false],
    ["10.20.0.0", "10.20.0.0/16", true],
    ["10.20.255.255", "10.20.0.0/16", true],
    ["192.168.1.10", "192.168.1.10", true],
    ["192.168.1.11", "192.168.1.10", false],
    ["1.2.3.4", "0.0.0.0/0", true],
    ["::ffff:10.20.1.1", "10.20.0.0/16", true],
    ["2001:db8::abcd", "2001:db8::/32", true],
    ["2001:db9::abcd", "2001:db8::/32", false],
    ["10.20.1.1", "2001:db8::/32", false],
    ["10.20.1.1", "10.20.0.0/33", false],
    ["10.20.1.1", "10.20.0.0/abc", false],
    ["not-an-ip", "10.20.0.0/16", false],
    ["10.20.1.1", "garbage/16", false],
    ["10.20.1.1", "10.20.0.0/16/8", false],
  ] as const)("%s in %s is %s", (ip, cidr, expected) => {
    expect(ipInCidr(ip, cidr)).toBe(expected);
  });
});

describe("ipInAnyCidr", () => {
  it("is false without an IP", () => {
    expect(ipInAnyCidr(undefined, ["10.0.0.0/8"])).toBe(false);
  });
  it("is false with no ranges", () => {
    expect(ipInAnyCidr("10.0.0.1", [])).toBe(false);
  });
  it("matches any of several ranges", () => {
    expect(ipInAnyCidr("172.16.4.4", ["10.0.0.0/8", "172.16.0.0/12"])).toBe(true);
  });
});

describe("isValidCidr", () => {
  it.each([
    ["10.0.0.0/8", true],
    ["10.0.0.1", true],
    ["2001:db8::/32", true],
    ["10.0.0.0/33", false],
    ["2001:db8::/129", false],
    ["10.0.0.0/x", false],
    ["nope/8", false],
    ["10.0.0.0/8/8", false],
  ] as const)("%s -> %s", (cidr, ok) => {
    expect(isValidCidr(cidr)).toBe(ok);
  });
});
