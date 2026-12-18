import { describe, expect, it } from "vitest";
import { UpsertCourseRequest } from "../../src/logic/course.js";

const base = { courseId: "comp-arch", title: "Computer Architecture", term: "2027 Sem 2" };

describe("UpsertCourseRequest", () => {
  it("accepts a valid course with defaults", () => {
    expect(UpsertCourseRequest.parse(base)).toEqual({ ...base, defaults: {}, labNetworks: [] });
  });
  it.each(["CA", "c", "comp arch", "comp_arch"])("rejects course id %j", (courseId) => {
    expect(UpsertCourseRequest.safeParse({ ...base, courseId }).success).toBe(false);
  });
  it("validates lab networks", () => {
    expect(UpsertCourseRequest.safeParse({ ...base, labNetworks: ["10.20.0.0/16"] }).success).toBe(true);
    expect(UpsertCourseRequest.safeParse({ ...base, labNetworks: ["10.20.0.0/40"] }).success).toBe(false);
  });
  it("validates default permissions strictly", () => {
    expect(UpsertCourseRequest.safeParse({ ...base, defaults: { llmEnabled: "maybe" } }).success).toBe(false);
    expect(UpsertCourseRequest.safeParse({ ...base, defaults: { llmModels: ["claude"] } }).success).toBe(true);
  });
});
