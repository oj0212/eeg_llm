import { describe, expect, it } from "vitest";
import {
  ExperimentConfig,
  allocate,
  appliesTo,
  armIndexFor,
  balanceTable,
  hashSeed,
  lateJoinerArm,
  overlaps,
  prng,
  stratumOf,
} from "../../src/logic/experiments.js";

const arms = [
  { id: "control", label: "Control", instructions: "" },
  { id: "socratic", label: "Socratic", instructions: "Guide with questions; never give the final answer." },
];
const people = (n: number, sections = ["P1", "P2"]) => Array.from({ length: n }, (_, i) => ({ uid: `u${String(i).padStart(3, "0")}`, section: sections[i % sections.length] }));

describe("ExperimentConfig", () => {
  const base = { name: "Socratic pilot", arms, targetModels: ["claude"], seed: "2027-s2" };
  it("fills defaults", () => {
    expect(ExperimentConfig.parse(base)).toMatchObject({ assignments: [], stratifyBy: "section", crossover: {} });
  });
  it("requires at least two arms with unique ids", () => {
    expect(ExperimentConfig.safeParse({ ...base, arms: [arms[0]] }).success).toBe(false);
    expect(ExperimentConfig.safeParse({ ...base, arms: [arms[0], { ...arms[1]!, id: "control" }] }).success).toBe(false);
    expect(ExperimentConfig.safeParse({ ...base, arms: [arms[0], { ...arms[1]!, id: "Bad Id" }] }).success).toBe(false);
  });
});

describe("seeded randomness", () => {
  it("hashes deterministically and spreads values", () => {
    expect(hashSeed("abc")).toBe(hashSeed("abc"));
    expect(hashSeed("abc")).not.toBe(hashSeed("abd"));
    const r = prng(42);
    const xs = Array.from({ length: 1000 }, () => r());
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(xs.reduce((a, b) => a + b, 0) / 1000).toBeCloseTo(0.5, 1);
  });
});

describe("allocate", () => {
  const config = { arms, stratifyBy: "section" as const, seed: "seed-1" };

  it("is reproducible from the seed and independent of input order", () => {
    const p = people(40);
    const a = allocate(p, config);
    const b = allocate([...p].reverse(), config);
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
    expect(allocate(p, { ...config, seed: "seed-2" })).not.toEqual(a);
  });

  it("balances arms within each stratum to within one", () => {
    const p = people(61);
    const table = balanceTable(p, allocate(p, config), config);
    expect(Object.keys(table).sort()).toEqual(["P1", "P2"]);
    for (const counts of Object.values(table)) expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it("supports three arms and no stratification", () => {
    const three = { arms: [...arms, { id: "hint", label: "Hints", instructions: "x" }], stratifyBy: "none" as const, seed: "s" };
    const p = people(10);
    const t = balanceTable(p, allocate(p, three), three);
    expect(t.all!.sort()).toEqual([3, 3, 4]);
  });

  it("puts students without a section in their own stratum", () => {
    expect(stratumOf({ uid: "x" }, "section")).toBe("none");
    expect(stratumOf({ uid: "x", section: null }, "section")).toBe("none");
    expect(stratumOf({ uid: "x", section: "P1" }, "none")).toBe("all");
  });
});

describe("balanceTable", () => {
  it("skips people with no allocation", () => {
    expect(balanceTable([{ uid: "a", section: "P1" }], new Map(), { arms, stratifyBy: "section" })).toEqual({});
  });
});

describe("lateJoinerArm", () => {
  it.each([
    [[3, 2], 1],
    [[2, 2], 0],
    [[4, 3, 3], 1],
    [[0, 0, 1], 0],
  ])("%j -> %i", (counts, arm) => expect(lateJoinerArm(counts)).toBe(arm));
});

describe("armIndexFor (crossover)", () => {
  const config = { arms, crossover: { a2: 1 } };
  it("rotates arms on crossover assignments only", () => {
    expect(armIndexFor(0, "a1", config)).toBe(0);
    expect(armIndexFor(0, "a2", config)).toBe(1);
    expect(armIndexFor(1, "a2", config)).toBe(0);
  });
});

describe("appliesTo and overlaps", () => {
  it("matches assignment scope and target models", () => {
    expect(appliesTo({ assignments: [], targetModels: ["claude"] }, "a1", "claude")).toBe(true);
    expect(appliesTo({ assignments: ["a1"], targetModels: ["claude"] }, "a2", "claude")).toBe(false);
    expect(appliesTo({ assignments: ["a1"], targetModels: ["claude"] }, "a1", "gpt")).toBe(false);
  });
  it.each([
    [{ assignments: ["a1"], targetModels: ["claude"] }, { assignments: ["a1"], targetModels: ["claude", "gpt"] }, true],
    [{ assignments: ["a1"], targetModels: ["claude"] }, { assignments: ["a2"], targetModels: ["claude"] }, false],
    [{ assignments: [], targetModels: ["claude"] }, { assignments: ["a2"], targetModels: ["claude"] }, true],
    [{ assignments: ["a1"], targetModels: ["claude"] }, { assignments: ["a1"], targetModels: ["gpt"] }, false],
  ] as const)("%j vs %j -> %s", (a, b, out) => expect(overlaps(a as never, b as never)).toBe(out));
});
