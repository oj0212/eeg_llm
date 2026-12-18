/** Storage rules: staff upload course files; students never read them directly. */
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { ref, uploadBytes, getBytes } from "firebase/storage";
import { afterAll, beforeAll, describe, it } from "vitest";

let env: RulesTestEnvironment;
const PDF = { contentType: "application/pdf" };
const bytes = new Uint8Array([37, 80, 68, 70]);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-platform",
    storage: { rules: readFileSync(new URL("../../infra/storage.rules", import.meta.url), "utf8") },
  });
});
afterAll(async () => env.cleanup());

const store = (uid: string, claims: Record<string, unknown>) => env.authenticatedContext(uid, claims).storage();

describe("course material files", () => {
  const path = "courses/ca/materials/m1/l1.pdf";

  it("lets a publisher upload a PDF and read it back", async () => {
    const s = store("ta1", { role: "ta", powers: ["publish_materials"] });
    await assertSucceeds(uploadBytes(ref(s, path), bytes, PDF));
    await assertSucceeds(getBytes(ref(s, path)));
  });
  it("rejects other content types", async () => {
    const s = store("adm1", { role: "admin" });
    await assertFails(uploadBytes(ref(s, "courses/ca/materials/m1/x.exe"), bytes, { contentType: "application/octet-stream" }));
  });
  it("blocks students from reading or uploading files", async () => {
    const s = store("stu1", { role: "student" });
    await assertFails(getBytes(ref(s, path)));
    await assertFails(uploadBytes(ref(s, "courses/ca/materials/m1/mine.pdf"), bytes, PDF));
  });
  it("blocks TAs without publish_materials", async () => {
    const s = store("ta2", { role: "ta", powers: ["grade"] });
    await assertFails(uploadBytes(ref(s, path), bytes, PDF));
  });
  it("denies every other path", async () => {
    const s = store("adm1", { role: "admin" });
    await assertFails(uploadBytes(ref(s, "anything/else.pdf"), bytes, PDF));
  });
});
