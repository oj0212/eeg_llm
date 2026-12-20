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

test("the TA signs in with teaching tools", async ({ browser }) => {
  const ta = await as(browser, "Meera Iyer");
  await expect(ta).toHaveURL(/\/admin$/);
  await expect(ta.getByRole("link", { name: "Chats" }).first()).toBeVisible();
});

test("no uncaught errors", () => {
  expect(errors).toEqual([]);
});
