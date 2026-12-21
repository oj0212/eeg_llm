/**
 * Staff tools end to end: roster import lets a new student in, a published material notifies
 * students and opens for them, and a lab-code assignment stays locked until the code shown on
 * the projector is entered.
 */
import { expect, test, type Page } from "@playwright/test";
import { PROF, dump, pdfBytes, shot, signIn, trySignIn } from "./helpers";

const RAVI = { email: "f20230002@pilani.bits-pilani.ac.in", name: "Ravi Second" };

test.describe.configure({ mode: "serial" });

let prof: Page;
let ravi: Page | undefined;
const errors: string[] = [];

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await dump({ prof, ravi });
});

test.beforeAll(async ({ browser }) => {
  prof = await signIn(browser, PROF, errors);
});

test("a student can sign in only after the roster import adds them", async ({ browser }) => {
  const probe = await (await browser.newContext()).newPage();
  expect(await trySignIn(probe, RAVI)).not.toBe("signed in");

  await prof.goto("/admin/courses/ca/roster");
  await prof.getByLabel("or paste CSV").fill(`email,name,bitsId,section,role\n${RAVI.email},${RAVI.name},2023A7PS0002P,P2,student`);
  await expect(prof.getByText("1 rows ready.")).toBeVisible();
  await prof.getByRole("button", { name: "Import roster" }).click();
  await expect(prof.getByText(/Imported 1 people/)).toBeVisible();
  await shot(prof, "16-roster-import");

  ravi = await signIn(browser, RAVI, errors);
  await ravi.getByRole("button", { name: "I agree" }).click();
  await expect(ravi.getByRole("main").getByRole("link", { name: /Computer Architecture/ })).toBeVisible();
});

test("a published material notifies students and opens for them", async () => {
  await prof.goto("/admin/courses/ca/materials");
  await prof.getByLabel("Title").fill("Week 1 slides");
  await prof.getByLabel(/File \(PDF or PPTX/).setInputFiles({ name: "week1.pdf", mimeType: "application/pdf", buffer: pdfBytes() });
  await prof.getByLabel("Publish now").check();
  await prof.getByRole("button", { name: "Upload" }).click();
  await expect(prof.getByText("Week 1 slides")).toBeVisible();
  await shot(prof, "17-materials");

  const bell = ravi!.getByRole("button", { name: /Notifications, [1-9]\d* unread/ });
  await expect(bell).toBeVisible({ timeout: 30_000 });
  await bell.click();
  await shot(ravi!, "08-student-notification");
  await ravi!.getByRole("link", { name: /Week 1 slides/ }).first().click();
  // By title: Safari also has Firebase Auth's hidden iframe on the page.
  const frame = ravi!.locator('iframe[title="Week 1 slides"]');
  await expect(frame).toBeVisible();
  const src = (await frame.getAttribute("src"))!;
  expect(src, "the viewer should load the file from Storage").toMatch(/^https?:\/\/[^/]+\/v0\/b\//);
  const res = await ravi!.request.get(src.split("#")[0]!);
  expect(res.status()).toBe(200);
  expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("a lab-code assignment opens only with the code shown in the lab", async () => {
  await ravi!.goto("/courses/ca/assignments/a2");
  await expect(ravi!.getByText("Enter the access code shown in the lab.")).toBeVisible();
  await shot(ravi!, "09-student-lab-code");
  await ravi!.getByLabel("Access code").fill("WRONG1");
  await ravi!.getByRole("button", { name: "Unlock" }).click();
  await expect(ravi!.getByRole("alert")).toContainText(/not correct/);

  await prof.goto("/admin/courses/ca/assignments/a2/code");
  const code = (await prof.getByText("Fixed lab code").locator("xpath=following-sibling::p[1]").innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await shot(prof, "18-lab-code-projector");

  await ravi!.getByLabel("Access code").fill(code.toLowerCase());
  await ravi!.getByRole("button", { name: "Unlock" }).click();
  await expect(ravi!.getByText("What is a cache hit rate?")).toBeVisible();
});

test("the AI models page tests models and explains a retired model id", async () => {
  await prof.goto("/admin/ai-models");
  await prof.getByRole("button", { name: "Test models" }).click();
  await expect(prof.getByText(/Answered in/)).toHaveCount(3, { timeout: 60_000 });

  await prof.getByLabel("GPT", { exact: true }).fill("openai/gpt-does-not-exist");
  await expect(prof.getByText("Not in OpenRouter's current list. Test it before saving.")).toBeVisible();
  await prof.getByRole("button", { name: "Test models" }).click();
  await expect(prof.getByText(/does not offer this model id/)).toBeVisible({ timeout: 60_000 });

  await prof.getByLabel("GPT", { exact: true }).fill("anthropic/claude-haiku-5.5");
  await expect(prof.getByText("Must start with openai/")).toBeVisible();
  await expect(prof.getByRole("button", { name: "Save" })).toBeDisabled();

  await prof.getByLabel("GPT", { exact: true }).fill("openai/gpt-4o-mini");
  await prof.getByRole("button", { name: "Save" }).click();
  await expect(prof.getByText(/Saved\. New chats use these models/)).toBeVisible();
  await prof.reload();
  await expect(prof.getByLabel("GPT", { exact: true })).toHaveValue("openai/gpt-4o-mini");
  prof.once("dialog", (d) => void d.accept());
  await prof.getByRole("button", { name: "Reset to defaults" }).click();
  await expect(prof.getByLabel("GPT", { exact: true })).toHaveValue("openai/gpt-6-luna");
});

test("staff pages render (screenshots only)", async () => {
  test.skip(!process.env.E2E_SHOTS, "only when taking screenshots");
  await prof.goto("/admin/courses/ca/students");
  await expect(prof.getByText("Asha Student").first()).toBeVisible();
  await shot(prof, "19-students");
  await prof.goto("/admin/staff");
  await shot(prof, "20-staff-powers");
});

test("no uncaught errors", () => {
  expect(errors).toEqual([]);
});
