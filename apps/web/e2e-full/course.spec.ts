/**
 * One assignment from start to finish across two real users: a student signs in through the
 * roster gate, consents, writes and runs code, asks the AI, answers and submits; the instructor
 * grades, finds the chat, sets up an experiment and releases grades; the student sees them.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";

const PROF = { email: "prof@pilani.bits-pilani.ac.in", name: "Prof. Test" };
const STUDENT = { email: "f20230001@pilani.bits-pilani.ac.in", name: "Asha Student" };
const ASG = "/courses/ca/assignments/a1";

test.describe.configure({ mode: "serial" });

let student: Page;
let prof: Page;
const pageErrors: string[] = [];
const consoleLines: string[] = [];

async function signedIn(browser: Browser, who: { email: string; name: string }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${who.email}: ${String(e)}`));
  page.on("console", (m) => consoleLines.push(`${who.email} [${m.type()}] ${m.text()}`));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await page.evaluate(([email, name]) => (window as unknown as { __e2eSignIn: (e: string, n: string) => Promise<unknown> }).__e2eSignIn(email!, name!), [who.email, who.name]);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeHidden();
  return page;
}

async function setCode(page: Page, line: string) {
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await page.keyboard.type(line);
}

test.beforeAll(async ({ browser }) => {
  student = await signedIn(browser, STUDENT);
  prof = await signedIn(browser, PROF);
});

// CI cannot always fetch artifacts, so on failure print what each user was looking at.
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const [who, page] of [["student", student], ["prof", prof]] as const) {
    if (!page) continue;
    console.log(`\n===== ${who} at ${page.url()} =====\n${(await page.locator("body").innerText().catch(() => "(no body)")).slice(0, 3000)}`);
  }
  console.log(`\n===== console =====\n${consoleLines.slice(-40).join("\n")}`);
});

test("a student off the roster cannot sign in", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  const message = await page.evaluate(() =>
    (window as unknown as { __e2eSignIn: (e: string, n: string) => Promise<unknown> })
      .__e2eSignIn("stranger@pilani.bits-pilani.ac.in", "Stranger")
      .then(() => "signed in", (e: Error) => e.message),
  );
  expect(message).not.toBe("signed in");
});

test("student consents, codes, runs, asks the AI and submits", async () => {
  await expect(student.getByText("Before you start: how this platform uses your data")).toBeVisible();
  await student.getByRole("button", { name: "I agree" }).click();
  await student.getByRole("link", { name: /Computer Architecture/ }).click();
  await student.getByRole("link", { name: /Lab 1: Pipelines/ }).click();

  await expect(student.locator(".monaco-editor")).toBeVisible({ timeout: 30_000 });
  await expect(student.getByText("Python is loading")).toBeHidden({ timeout: 90_000 });
  await setCode(student, "print(2 + 3)");
  await student.getByRole("button", { name: "Run", exact: true }).click();
  await expect(student.getByLabel("Program output")).toHaveText("5\n");

  await student.getByLabel("Message").fill("How do I add two numbers in Python?");
  await student.getByLabel("Message").press("Enter");
  await expect(student.getByText(/Think about what each pipeline stage/)).toBeVisible({ timeout: 60_000 });

  const nav = student.getByRole("navigation", { name: "Questions" });
  await nav.getByRole("button", { name: /Question 2/ }).click();
  await student.getByLabel("MEM").check();
  await nav.getByRole("button", { name: /Question 3/ }).click();
  await student.getByLabel("Your answer").fill("A data hazard happens when an instruction needs a value that an earlier instruction has not written yet.");

  await nav.getByRole("button", { name: "Submit", exact: true }).click();
  await student.getByRole("dialog").getByRole("button", { name: "Submit", exact: true }).click();
  await expect(student.getByText(/Submitted \(version 1\)/)).toBeVisible();
});

test("instructor grades, finds the chat, drafts an experiment and releases grades", async () => {
  await prof.goto("/admin");
  await expect(prof.getByRole("status")).toContainText("integrity check has not run yet");

  await prof.goto("/admin/courses/ca/assignments/a1/grading");
  const question = prof.locator("aside").getByRole("combobox");
  await question.selectOption({ index: 2 });
  await expect(prof.getByText("A data hazard happens")).toBeVisible();
  await prof.getByLabel(/Score \/ 3/).fill("2");
  await prof.getByRole("button", { name: "Save and next" }).click();
  await question.selectOption({ index: 0 });
  await expect(prof.getByText("print(2 + 3)")).toBeVisible();
  await prof.getByLabel(/Score \/ 5/).fill("5");
  await prof.getByRole("button", { name: "Save and next" }).click();

  await prof.getByRole("tab", { name: "Gradebook" }).click();
  await expect(prof.getByRole("table")).toContainText("9");
  prof.once("dialog", (d) => void d.accept());
  await prof.getByRole("button", { name: "Release grades" }).click();
  await expect(prof.getByRole("button", { name: "Withdraw grades" })).toBeVisible();

  await prof.goto("/admin/courses/ca/chats");
  await prof.getByRole("button", { name: /Asha Student/ }).first().click();
  await expect(prof.getByText("How do I add two numbers in Python?").first()).toBeVisible();
  await expect(prof.getByText(/Think about what each pipeline stage/).first()).toBeVisible();

  await prof.goto("/admin/courses/ca/experiments");
  await prof.getByRole("button", { name: "New experiment" }).click();
  await prof.getByLabel("Name").fill("Socratic pilot");
  await prof.getByRole("button", { name: "Save draft" }).click();
  await expect(prof.getByRole("heading", { name: "Socratic pilot" })).toBeVisible();
  await prof.getByRole("button", { name: "Allocate students" }).click();
  await expect(prof.getByRole("cell", { name: "P1" })).toBeVisible();
});

test("student sees released grades", async () => {
  await student.reload();
  await expect(student.getByText("Question 2: 2 / 2")).toBeVisible();
  await expect(student.getByText("Question 3: 2 / 3")).toBeVisible();
  await expect(student.getByText("Question 1: 5 / 5")).toBeVisible();
});

test("no uncaught errors in either browser", () => {
  expect(pageErrors).toEqual([]);
});
