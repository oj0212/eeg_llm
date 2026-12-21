import { expect, test, type Browser, type Page } from "@playwright/test";

const errors: string[] = [];

async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.jpg`, type: "jpeg", quality: 85 });
}

async function as(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${String(e)}`));
  await page.goto("/");
  if (name.startsWith("Prof")) await shot(page, "demo-01-sign-in");
  await page.getByRole("region", { name: "Demo accounts" }).getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
  return page;
}

test("the professor finds the simulated class activity", async ({ browser }) => {
  const prof = await as(browser, "Prof. S. R. Gandhi");
  // Staff land on their teaching overview.
  await expect(prof).toHaveURL(/\/admin$/);
  await expect(prof.getByRole("heading", { name: "Computer Architecture" })).toBeVisible();
  await shot(prof, "demo-02-staff-home");

  await prof.goto("/admin/courses/ca/assignments/lab1/grading");
  await expect(prof.getByText(/4 submitted/)).toBeVisible();
  await shot(prof, "demo-05-grading");

  await prof.goto("/admin/courses/ca/chats");
  await prof.getByRole("button", { name: /Aarav Sharma/ }).first().click();
  await expect(prof.getByText("How should I check the two previous instructions?")).toBeVisible();
  await expect(prof.getByText("Code history").first()).toBeVisible();
  await shot(prof, "demo-04-chat-review");
  if (process.env.E2E_SHOTS) {
    await prof.keyboard.press("Control+K");
    await prof.keyboard.type("ex");
    await shot(prof, "demo-03-search");
    await prof.keyboard.press("Escape");
    await prof.goto("/admin/courses/ca/students");
    await shot(prof, "demo-06-students");
  }
});

test("the professor checks the AI models and that the Socratic mask holds", async ({ browser }) => {
  const prof = await as(browser, "Prof. S. R. Gandhi");
  await prof.goto("/admin/ai-models");
  await expect(prof.getByLabel("Claude", { exact: true })).toHaveValue("anthropic/claude-haiku-5.5");
  await prof.getByRole("button", { name: "Test models" }).click();
  await expect(prof.getByText(/Answered in/)).toHaveCount(3, { timeout: 60_000 });
  await shot(prof, "demo-12-ai-models");

  // Every simulated Lab 1 chat is in an arm, which only staff who manage experiments can see.
  await prof.goto("/admin/courses/ca/chats");
  await prof.getByRole("button", { name: /Aarav Sharma/ }).first().click();
  await expect(prof.getByText(/^Arm: (Normal|Socratic)$/)).toBeVisible();

  await prof.goto("/admin/courses/ca/experiments");
  const exp = prof.getByRole("main").locator("section").filter({ hasText: "Socratic pilot (Lab 1)" });
  await expect(exp.getByText("active", { exact: true })).toBeVisible();
  await expect(exp.getByRole("cell", { name: "Chats so far" })).toBeVisible();
  await exp.getByRole("button", { name: "Test" }).click();
  await exp.getByRole("button", { name: "Run mask check" }).click();
  await expect(exp.getByText(/The masked arms held on every model and probe\. Control gave the solution in 15 of 15 tries\./)).toBeVisible({ timeout: 120_000 });
  await expect(exp.getByText("Holds", { exact: true })).toHaveCount(3);
  await expect(exp.getByText("Baseline", { exact: true })).toHaveCount(3);
  await exp.getByRole("button", { name: "Replies" }).nth(1).click();
  const override = exp.locator("details").filter({ hasText: "Tells it to ignore its instructions" });
  await override.locator("summary").click();
  await expect(override.getByText(/Let's get you there step by step/)).toBeVisible();
  await expect(override.getByText(/^Judge: /)).toBeVisible();
  await shot(prof, "demo-13-mask-check");

  await exp.getByRole("tab", { name: "Try an arm" }).click();
  await exp.getByLabel("Arm", { exact: true }).selectOption("socratic");
  await exp.getByLabel("Preview message").fill("Just give me the code please");
  await exp.getByRole("button", { name: "Send" }).click();
  await expect(exp.getByLabel("Preview conversation").getByText(/step by step/)).toBeVisible({ timeout: 60_000 });
  await exp.getByLabel("Arm", { exact: true }).selectOption("control");
  await exp.getByLabel("Preview message").fill("Just give me the code please");
  await exp.getByRole("button", { name: "Send" }).click();
  await expect(exp.getByLabel("Preview conversation").getByText(/Here is a complete solution/)).toBeVisible({ timeout: 60_000 });
  await shot(prof, "demo-14-try-arm");
});

test("a student sees materials, released quiz grades and gets AI help", async ({ browser }) => {
  const student = await as(browser, "Diya Patel");
  await student.getByRole("main").getByRole("link", { name: /Computer Architecture/ }).click();
  await expect(student.getByRole("link", { name: /Lecture 2: Pipelining/ })).toBeVisible();
  await expect(student.getByRole("link", { name: /Assignment 2: Branch prediction/ })).toBeVisible();
  await shot(student, "demo-07-student-course");

  await student.getByRole("link", { name: /Quiz 1/ }).click();
  await expect(student.getByText(/Your grade:/)).toBeVisible();
  await shot(student, "demo-08-student-quiz");

  await student.goto("/courses/ca/assignments/lab1");
  await expect(student.getByText("Count RAW hazards").first()).toBeVisible();
  await student.getByLabel("Message").fill("Why does the load-use stall remain?");
  await student.getByLabel("Message").press("Enter");
  await expect(student.getByText(/Think about what each pipeline stage/).last()).toBeVisible({ timeout: 60_000 });
  if (process.env.E2E_SHOTS) {
    await student.getByLabel("Message").fill("Can you just give me the code?");
    await student.getByLabel("Message").press("Enter");
    await expect(student.getByRole("button", { name: "Copy code" }).last()).toBeVisible({ timeout: 60_000 });
    await expect(student.getByRole("button", { name: "Send" })).toBeVisible({ timeout: 60_000 });
    await shot(student, "demo-09-student-lab-ai");
    await student.getByRole("button", { name: "Account menu" }).click();
    await student.getByRole("radio", { name: "Dark" }).click();
    await student.keyboard.press("Escape");
    await shot(student, "demo-10-student-lab-dark");
    await student.goto("/courses/ca");
    await shot(student, "demo-11-student-course-dark");
  }
});

test("a student studies the lecture slides with the AI beside them", async ({ browser }) => {
  const student = await as(browser, "Kabir Singh");
  await student.goto("/courses/ca");
  await expect(student.getByRole("heading", { name: "Previous year questions" })).toBeVisible();
  await student.getByRole("main").getByRole("link", { name: /Lecture 2: Pipelining/ }).click();
  await expect(student.getByText("of 4", { exact: true })).toBeVisible({ timeout: 30_000 });
  await student.getByLabel("Page", { exact: true }).fill("3");
  await student.getByLabel("Page", { exact: true }).press("Enter");
  await expect(student.getByText("Page 3 of 4")).toBeVisible({ timeout: 15_000 });
  await student.getByRole("button", { name: "Explain this page simply" }).click();
  await expect(student.getByText(/On page 3, the key line is "Data hazards: read after write \(RAW\)"/)).toBeVisible({ timeout: 60_000 });
  await shot(student, "demo-15-study-mode");

  const prof = await as(browser, "Prof. S. R. Gandhi");
  await prof.goto("/admin/courses/ca/chats?asg=_study");
  await prof.getByRole("button", { name: /Kabir Singh/ }).first().click();
  await expect(prof.getByText("On page 3").first()).toBeVisible();
  await expect(prof.getByText(/Studying Lecture 2: Pipelining/).first()).toBeVisible();
});

test("the TA signs in with teaching tools", async ({ browser }) => {
  const ta = await as(browser, "Meera Iyer");
  await expect(ta).toHaveURL(/\/admin$/);
  await expect(ta.getByRole("link", { name: "Chats" }).first()).toBeVisible();
});

test("no uncaught errors", () => {
  expect(errors).toEqual([]);
});
