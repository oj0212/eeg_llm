import { describe, expect, it } from "vitest";
import { SYSTEM_DEFAULTS } from "@platform/shared";
import { FIELD_LABELS, inherited, parseLimit, setOverride, toggleInList } from "./permissionsEditor";

describe("setOverride", () => {
  it("sets and removes a field without mutating", () => {
    const a = { llmEnabled: "deny" as const };
    const b = setOverride(a, "llmMaxTurns", 5);
    expect(b).toEqual({ llmEnabled: "deny", llmMaxTurns: 5 });
    expect(a).toEqual({ llmEnabled: "deny" });
    expect(setOverride(b, "llmEnabled", undefined)).toEqual({ llmMaxTurns: 5 });
  });
  it("keeps null (unlimited) as an explicit value", () => {
    expect(setOverride({}, "llmMaxTurns", null)).toEqual({ llmMaxTurns: null });
  });
});

describe("inherited", () => {
  it("merges the levels above over the system defaults", () => {
    expect(inherited([])).toEqual(SYSTEM_DEFAULTS);
    expect(inherited([{ llmEnabled: "deny" }, { llmMaxTurns: 3 }])).toMatchObject({ llmEnabled: "deny", llmMaxTurns: 3 });
  });
});

describe("toggleInList", () => {
  const order = ["claude", "gpt", "gemini"] as const;
  it("adds in canonical order and removes", () => {
    expect(toggleInList(["gemini"], "claude", true, order)).toEqual(["claude", "gemini"]);
    expect(toggleInList(["claude", "gemini"], "claude", false, order)).toEqual(["gemini"]);
    expect(toggleInList(["claude"], "claude", true, order)).toEqual(["claude"]);
  });
});

describe("parseLimit", () => {
  it.each([
    ["", null],
    ["  ", null],
    ["0", 0],
    ["25", 25],
    ["-1", "invalid"],
    ["2.5", "invalid"],
    ["abc", "invalid"],
  ])("%j -> %j", (text, out) => expect(parseLimit(text)).toBe(out));
});

describe("FIELD_LABELS", () => {
  it("labels every permission field", () => expect(Object.keys(FIELD_LABELS).sort()).toEqual(Object.keys(SYSTEM_DEFAULTS).sort()));
});
