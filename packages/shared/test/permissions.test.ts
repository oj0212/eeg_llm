import { describe, expect, it } from "vitest";
import {
  DENY_MESSAGES,
  allowedModels,
  canChat,
  canDownloadMaterial,
  canRun,
  canSubmit,
  canViewMaterial,
  inAudience,
  mergePermissions,
  resolveAccess,
  type DenyReason,
  type ResolveInput,
} from "../src/permissions.js";
import { PermissionOverrides, SYSTEM_DEFAULTS, type AccessMode } from "../src/schema.js";

const H = 60 * 60 * 1000;
const D = 24 * H;
const T0 = Date.UTC(2027, 0, 10, 9, 0, 0);
const LAB = ["10.20.0.0/16"];

function input(overrides: Partial<ResolveInput> = {}): ResolveInput {
  return {
    courseDefaults: {},
    labNetworks: LAB,
    assignment: {
      status: "published",
      window: { availableFrom: T0, dueAt: T0 + D, hardCloseAt: T0 + 2 * D },
      latePolicy: { penaltyPctPerDay: 10, maxPenaltyPct: 100 },
      permissions: {},
    },
    student: { uid: "s1", section: "P1" },
    access: { ip: "203.0.113.9", codeUnlocked: false },
    now: T0 + H,
    ...overrides,
  };
}

function withPerms(assignment: PermissionOverrides, question?: PermissionOverrides, course: PermissionOverrides = {}) {
  const base = input();
  return resolveAccess({
    ...base,
    courseDefaults: course,
    assignment: { ...base.assignment, permissions: assignment },
    questionOverrides: question,
  });
}

describe("mergePermissions: inheritance", () => {
  it("returns system defaults when nothing overrides", () => {
    expect(mergePermissions(SYSTEM_DEFAULTS)).toEqual(SYSTEM_DEFAULTS);
  });

  it("does not mutate the base", () => {
    const copy = structuredClone(SYSTEM_DEFAULTS);
    mergePermissions(SYSTEM_DEFAULTS, { llmEnabled: "deny" });
    expect(SYSTEM_DEFAULTS).toEqual(copy);
  });

  it("applies course, then assignment, then question; the most specific wins", () => {
    const p = mergePermissions(
      SYSTEM_DEFAULTS,
      { llmEnabled: "deny", llmMaxTurns: 5 },
      { llmEnabled: "allow" },
      { llmMaxTurns: 2 },
    );
    expect(p.llmEnabled).toBe("allow");
    expect(p.llmMaxTurns).toBe(2);
  });

  it("treats an absent field as inherit at every level", () => {
    const p = mergePermissions(SYSTEM_DEFAULTS, { llmModels: ["claude"] }, {}, undefined);
    expect(p.llmModels).toEqual(["claude"]);
    expect(p.editorRun).toBe(SYSTEM_DEFAULTS.editorRun);
  });

  it("lets null (unlimited) override a number and vice versa", () => {
    expect(mergePermissions(SYSTEM_DEFAULTS, { llmMaxTurns: null }).llmMaxTurns).toBeNull();
    expect(mergePermissions(SYSTEM_DEFAULTS, { llmMaxTurns: null }, { llmMaxTurns: 3 }).llmMaxTurns).toBe(3);
  });

  it("lets a question deny what the assignment allows, and allow what it denies", () => {
    expect(withPerms({ llmEnabled: "allow" }, { llmEnabled: "deny" }).permissions.llmEnabled).toBe("deny");
    expect(withPerms({ llmEnabled: "deny" }, { llmEnabled: "allow" }).permissions.llmEnabled).toBe("allow");
  });

  it("covers every permission field at every level", () => {
    const allFields: PermissionOverrides = {
      llmEnabled: "deny",
      llmModels: ["gemini"],
      llmMaxTurns: 1,
      llmMaxTokensPerDay: 1,
      llmContextQuestion: "deny",
      llmContextCode: "allow",
      materialsVisible: { mode: "none" },
      materialsDownload: "allow",
      editorRun: "deny",
      editorMaxRuns: 1,
      editorExternalPaste: "deny",
      languages: ["c"],
      accessMode: "lab_code",
      singleSession: "allow",
    };
    for (const level of ["course", "assignment", "question"] as const) {
      const p =
        level === "course"
          ? withPerms({}, undefined, allFields).permissions
          : level === "assignment"
            ? withPerms(allFields).permissions
            : withPerms({}, allFields).permissions;
      expect(p).toEqual(allFields);
    }
  });
});

describe("PermissionOverrides schema", () => {
  it("rejects unknown fields so typos never silently inherit", () => {
    expect(PermissionOverrides.safeParse({ llmEnabeld: "deny" }).success).toBe(false);
  });
  it("rejects an empty language list", () => {
    expect(PermissionOverrides.safeParse({ languages: [] }).success).toBe(false);
  });
  it("rejects negative limits", () => {
    expect(PermissionOverrides.safeParse({ llmMaxTurns: -1 }).success).toBe(false);
  });
});

describe("inAudience", () => {
  const s = { uid: "s1", section: "P1" };
  it.each([
    [undefined, true],
    [{}, true],
    [{ sections: [], uids: [] }, true],
    [{ sections: ["P1"] }, true],
    [{ sections: ["P2"] }, false],
    [{ uids: ["s1"] }, true],
    [{ uids: ["s2"] }, false],
    [{ sections: ["P2"], uids: ["s1"] }, true],
  ])("audience %j -> %s", (audience, expected) => {
    expect(inAudience(audience, s)).toBe(expected);
  });
  it("excludes a student with no section from a section-only audience", () => {
    expect(inAudience({ sections: ["P1"] }, { uid: "s9" })).toBe(false);
  });
});

describe("resolveAccess: publication, audience and time", () => {
  it("allows an open, published assignment", () => {
    const d = resolveAccess(input());
    expect(d.canView).toBe(true);
    expect(d.canAttempt).toBe(true);
    expect(d.denyReasons).toEqual([]);
    expect(d.phase).toBe("open");
    expect(d.latePenaltyPctNow).toBe(0);
  });

  it.each(["draft", "scheduled", "archived"] as const)("blocks a %s assignment", (status) => {
    const base = input();
    const d = resolveAccess({ ...base, assignment: { ...base.assignment, status } });
    expect(d.canView).toBe(false);
    expect(d.denyReasons).toContain("assignment_not_published");
  });

  it("blocks a student outside the audience", () => {
    const base = input();
    const d = resolveAccess({ ...base, assignment: { ...base.assignment, audience: { sections: ["P9"] } } });
    expect(d.canView).toBe(false);
    expect(d.denyReasons).toEqual(["not_in_audience"]);
  });

  it("lets a student view but not attempt before opening", () => {
    const d = resolveAccess(input({ now: T0 - 1 }));
    expect(d.canView).toBe(true);
    expect(d.canAttempt).toBe(false);
    expect(d.denyReasons).toEqual(["not_open_yet"]);
  });

  it("allows attempting in the late period and reports the penalty", () => {
    const d = resolveAccess(input({ now: T0 + D + 1 }));
    expect(d.phase).toBe("late");
    expect(d.canAttempt).toBe(true);
    expect(d.latePenaltyPctNow).toBe(10);
  });

  it("blocks attempting after hard close but still allows viewing", () => {
    const d = resolveAccess(input({ now: T0 + 2 * D + 1 }));
    expect(d.canView).toBe(true);
    expect(d.canAttempt).toBe(false);
    expect(d.denyReasons).toEqual(["closed"]);
  });

  it("re-opens attempting for a student with an extension", () => {
    const base = input({ now: T0 + 3 * D });
    expect(resolveAccess(base).canAttempt).toBe(false);
    const d = resolveAccess({
      ...base,
      student: { ...base.student, extension: { dueAt: T0 + 4 * D, grantedBy: "admin" } },
    });
    expect(d.phase).toBe("open");
    expect(d.canAttempt).toBe(true);
  });
});

describe("resolveAccess: access modes", () => {
  const LAB_IP = "10.20.3.4";
  const HOME_IP = "203.0.113.9";
  const cases: [AccessMode, string, boolean, DenyReason[]][] = [
    ["anywhere", HOME_IP, false, []],
    ["lab_code", HOME_IP, false, ["access_code_required"]],
    ["lab_code", HOME_IP, true, []],
    ["rotating_code", LAB_IP, false, ["access_code_required"]],
    ["rotating_code", HOME_IP, true, []],
    ["lab_network", HOME_IP, true, ["network_not_allowed"]],
    ["lab_network", LAB_IP, false, []],
    ["code_and_network", HOME_IP, true, ["network_not_allowed"]],
    ["code_and_network", LAB_IP, false, ["access_code_required"]],
    ["code_and_network", HOME_IP, false, ["network_not_allowed", "access_code_required"]],
    ["code_and_network", LAB_IP, true, []],
  ];
  it.each(cases)("%s from %s with code=%s -> %j", (accessMode, ip, codeUnlocked, reasons) => {
    const base = input({ access: { ip, codeUnlocked } });
    const d = resolveAccess({ ...base, assignment: { ...base.assignment, permissions: { accessMode } } });
    expect(d.denyReasons).toEqual(reasons);
    expect(d.canView).toBe(reasons.length === 0);
  });

  it("blocks lab_network when the request has no IP", () => {
    const base = input({ access: { codeUnlocked: false } });
    const d = resolveAccess({
      ...base,
      assignment: { ...base.assignment, permissions: { accessMode: "lab_network" } },
    });
    expect(d.denyReasons).toEqual(["network_not_allowed"]);
  });

  it("blocks lab_network when the course has no lab ranges configured", () => {
    const base = input({ labNetworks: [], access: { ip: LAB_IP, codeUnlocked: false } });
    const d = resolveAccess({
      ...base,
      assignment: { ...base.assignment, permissions: { accessMode: "lab_network" } },
    });
    expect(d.canView).toBe(false);
  });

  it("applies a question-level access mode on top of an open assignment", () => {
    const d = withPerms({ accessMode: "anywhere" }, { accessMode: "lab_code" });
    expect(d.denyReasons).toEqual(["access_code_required"]);
  });
});

describe("canChat", () => {
  const usage = { turnsOnQuestion: 0, tokensToday: 0 };

  it("allows a permitted model under the limits", () => {
    expect(canChat(resolveAccess(input()), "claude", usage)).toEqual({ allowed: true, reasons: [] });
  });

  it("blocks when the LLM is off, and reports only that", () => {
    const v = canChat(withPerms({ llmEnabled: "deny", llmMaxTurns: 0 }), "claude", usage);
    expect(v).toEqual({ allowed: false, reasons: ["llm_disabled"] });
  });

  it("blocks a model outside the allowed list", () => {
    const v = canChat(withPerms({ llmModels: ["claude"] }), "gpt", usage);
    expect(v.reasons).toEqual(["model_not_allowed"]);
  });

  it("blocks at the turn limit, not before", () => {
    const d = withPerms({ llmMaxTurns: 3 });
    expect(canChat(d, "claude", { turnsOnQuestion: 2, tokensToday: 0 }).allowed).toBe(true);
    expect(canChat(d, "claude", { turnsOnQuestion: 3, tokensToday: 0 }).reasons).toEqual(["turn_limit_reached"]);
  });

  it("blocks at the daily token limit", () => {
    const d = withPerms({ llmMaxTokensPerDay: 1000 });
    expect(canChat(d, "claude", { turnsOnQuestion: 0, tokensToday: 999 }).allowed).toBe(true);
    expect(canChat(d, "claude", { turnsOnQuestion: 0, tokensToday: 1000 }).reasons).toEqual([
      "token_limit_reached",
    ]);
  });

  it("never limits when limits are null", () => {
    const d = withPerms({ llmMaxTurns: null, llmMaxTokensPerDay: null });
    expect(canChat(d, "claude", { turnsOnQuestion: 1e6, tokensToday: 1e9 }).allowed).toBe(true);
  });

  it("carries assignment-level reasons such as a closed window", () => {
    const v = canChat(resolveAccess(input({ now: T0 + 5 * D })), "claude", usage);
    expect(v).toEqual({ allowed: false, reasons: ["closed"] });
  });
});

describe("allowedModels", () => {
  it("lists permitted models", () => {
    expect(allowedModels(withPerms({ llmModels: ["gemini", "claude"] }))).toEqual(["gemini", "claude"]);
  });
  it("is empty when the LLM is off", () => {
    expect(allowedModels(withPerms({ llmEnabled: "deny" }))).toEqual([]);
  });
  it("is empty when the student cannot attempt", () => {
    expect(allowedModels(resolveAccess(input({ now: T0 - 1 })))).toEqual([]);
  });
  it("returns a copy that callers cannot use to mutate the decision", () => {
    const d = resolveAccess(input());
    allowedModels(d).push("gpt");
    expect(d.permissions.llmModels).toEqual(SYSTEM_DEFAULTS.llmModels);
  });
});

describe("canRun", () => {
  it("allows an allowed language under the limit", () => {
    expect(canRun(resolveAccess(input()), "python", 0).allowed).toBe(true);
  });
  it("blocks when running is off, and reports only that", () => {
    expect(canRun(withPerms({ editorRun: "deny" }), "cobol", 999).reasons).toEqual(["run_disabled"]);
  });
  it("blocks a language that is not allowed", () => {
    expect(canRun(resolveAccess(input()), "c", 0).reasons).toEqual(["language_not_allowed"]);
  });
  it("blocks at the run limit", () => {
    const d = withPerms({ editorMaxRuns: 2 });
    expect(canRun(d, "python", 1).allowed).toBe(true);
    expect(canRun(d, "python", 2).reasons).toEqual(["run_limit_reached"]);
  });
  it("never limits runs when the limit is null", () => {
    expect(canRun(withPerms({ editorMaxRuns: null }), "python", 1e6).allowed).toBe(true);
  });
});

describe("materials", () => {
  it("shows every material when visibility is all", () => {
    expect(canViewMaterial(resolveAccess(input()), "m1").allowed).toBe(true);
  });
  it("hides every material when visibility is none", () => {
    expect(canViewMaterial(withPerms({ materialsVisible: { mode: "none" } }), "m1").reasons).toEqual([
      "material_not_visible",
    ]);
  });
  it("shows only listed materials", () => {
    const d = withPerms({ materialsVisible: { mode: "list", ids: ["m1"] } });
    expect(canViewMaterial(d, "m1").allowed).toBe(true);
    expect(canViewMaterial(d, "m2").allowed).toBe(false);
  });
  it("still shows materials outside the time window", () => {
    expect(canViewMaterial(resolveAccess(input({ now: T0 - 1 })), "m1").allowed).toBe(true);
    expect(canViewMaterial(resolveAccess(input({ now: T0 + 9 * D })), "m1").allowed).toBe(true);
  });
  it("hides materials when access checks fail", () => {
    const d = withPerms({ accessMode: "lab_code" });
    expect(canViewMaterial(d, "m1").reasons).toEqual(["access_code_required"]);
  });
  it("blocks downloads unless allowed", () => {
    expect(canDownloadMaterial(resolveAccess(input()), "m1").reasons).toEqual(["download_not_allowed"]);
    expect(canDownloadMaterial(withPerms({ materialsDownload: "allow" }), "m1").allowed).toBe(true);
  });
  it("blocks downloading a hidden material for both reasons", () => {
    const d = withPerms({ materialsVisible: { mode: "none" } });
    expect(canDownloadMaterial(d, "m1").reasons).toEqual(["material_not_visible", "download_not_allowed"]);
  });
});

describe("canSubmit", () => {
  it("allows submitting while open with no limit", () => {
    expect(canSubmit(resolveAccess(input()), 50, null).allowed).toBe(true);
  });
  it("enforces the submission limit", () => {
    const d = resolveAccess(input());
    expect(canSubmit(d, 0, 1).allowed).toBe(true);
    expect(canSubmit(d, 1, 1).reasons).toEqual(["submission_limit_reached"]);
  });
  it("blocks after hard close", () => {
    expect(canSubmit(resolveAccess(input({ now: T0 + 3 * D })), 0, null).reasons).toEqual(["closed"]);
  });
});

describe("DENY_MESSAGES", () => {
  it("has a non-empty message for every reason", () => {
    for (const message of Object.values(DENY_MESSAGES)) expect(message.length).toBeGreaterThan(5);
    expect(Object.keys(DENY_MESSAGES)).toHaveLength(16);
  });
});
