/** The demo's documents must pass the same validation as real ones. */
import { describe, expect, it } from "vitest";
import { ARM_TEMPLATES, Assignment, Course, Material, Question } from "@platform/shared";
import { ExperimentConfig } from "../../src/logic/experiments.js";
// @ts-expect-error plain .mjs without types
import { COURSE, MATERIALS, STAFF, STUDENTS, assignments, experiment } from "../../../infra/demo/data.mjs";
// @ts-expect-error plain .mjs without types
import { textPdf } from "../../../infra/demo/pdf.mjs";

describe("demo data", () => {
  it("assignments, questions, materials and the course are valid", () => {
    const t = Date.UTC(2027, 0, 12, 9);
    Course.parse({ title: COURSE.title, term: COURSE.term, defaults: {}, labNetworks: [] });
    for (const a of assignments(t)) {
      Assignment.parse({ ...a.doc, createdAt: t, updatedAt: t });
      for (const q of a.questions) {
        Question.parse(q.doc);
        if (q.doc.type === "mcq") expect(q.secret.correctOption).toBeLessThan(q.doc.options.length);
      }
    }
    for (const m of MATERIALS) Material.parse({ title: m.title, kind: m.kind, week: m.week, storagePath: "x", status: "published", order: 0 });
  });

  it("runs a valid experiment on an assignment that exists, with the real Socratic template", () => {
    const config = ExperimentConfig.parse(experiment(ARM_TEMPLATES.socratic));
    const ids = assignments(Date.UTC(2027, 0, 12, 9)).map((a: { id: string }) => a.id);
    for (const a of config.assignments) expect(ids).toContain(a);
    expect(config.arms.find((a) => a.id === "socratic")!.instructions).toBe(ARM_TEMPLATES.socratic);
    expect(config.arms.find((a) => a.id === "control")!.instructions).toBe("");
  });

  it("has unique roster emails on the student domain, and a valid PDF", () => {
    const emails = [...STAFF, ...STUDENTS].map((p: { email: string }) => p.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((e: string) => e.endsWith("@pilani.bits-pilani.ac.in"))).toBe(true);
    const pdf = textPdf("Title (with) parens", ["line"]).toString();
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("\\(with\\)");
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
  });
});
