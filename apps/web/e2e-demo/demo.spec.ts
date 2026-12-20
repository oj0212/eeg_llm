import { expect, test, type Browser, type Page } from "@playwright/test";

const errors: string[] = [];

async function as(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${String(e)}`));
  await page.goto("/");
  await page.getByRole("region", { name: "Demo accounts" }).getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
  return page;
}

test("the professor finds the simulated class activity", async ({ browser }) => {
  const prof = await as(browser, "Prof. S. R. Gandhi");
  // Staff land on their teaching overview.
  await expect(prof).toHaveURL(/\/admin$/);
  await expect(prof.getByRole("heading", { name: "Computer Architecture" })).toBeVisible();

  await prof.goto("/admin/courses/ca/assignments/lab1/grading");
  await expect(prof.getByText(/4 submitted/)).toBeVisible();

  await prof.goto("/admin/courses/ca/chats");
  await prof.getByRole("button", { name: /Aarav Sharma/ }).first().click();
  await expect(prof.getByText("How should I check the two previous instructions?")).toBeVisible();
  await expect(prof.getByText("Code history").first()).toBeVisible();
});

test("a student sees materials, released quiz grades and gets AI help", async ({ browser }) => {
  const student = await as(browser, "Diya Patel");
  await student.getByRole("main").getByRole("link", { name: /Computer Architecture/ }).click();
  await expect(student.getByRole("link", { name: /Lecture 2: Pipelining/ })).toBeVisible();
  await expect(student.getByRole("link", { name: /Assignment 2: Branch prediction/ })).toBeVisible();

  await student.getByRole("link", { name: /Quiz 1/ }).click();
  await expect(student.getByText(/Your grade:/)).toBeVisible();

  await student.goto("/courses/ca/assignments/lab1");
  await expect(student.getByText("Count RAW hazards").first()).toBeVisible();
  await student.getByLabel("Message").fill("Why does the load-use stall remain?");
  await student.getByLabel("Message").press("Enter");
  await expect(student.getByText(/Think about what each pipeline stage/).last()).toBeVisible({ timeout: 60_000 });
});

test("the TA signs in with teaching tools", async ({ browser }) => {
  const ta = await as(browser, "Meera Iyer");
  await expect(ta).toHaveURL(/\/admin$/);
  await expect(ta.getByRole("link", { name: "Chats" }).first()).toBeVisible();
});

test("no uncaught errors", () => {
  expect(errors).toEqual([]);
});
