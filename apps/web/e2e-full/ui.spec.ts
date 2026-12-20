/**
 * The look and feel: light and dark themes that persist, a layout that works on a phone, and
 * no serious accessibility problems (contrast, labels, roles) on the main screens in either theme.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PROF, dump, mod, shot, signIn } from "./helpers";

const STUDENT = { email: "f20230001@pilani.bits-pilani.ac.in", name: "Asha Student" };

test.describe.configure({ mode: "serial" });

let student: Page;
let prof: Page;
const errors: string[] = [];

test.beforeAll(async ({ browser }) => {
  student = await signIn(browser, STUDENT, errors);
  const agree = student.getByRole("button", { name: "I agree" });
  if (await agree.isVisible().catch(() => false)) await agree.click();
  prof = await signIn(browser, PROF, errors);
});

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await dump({ student, prof });
});

async function setTheme(page: Page, theme: "Light" | "Dark") {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menu", { name: "Account" }).getByRole("radio", { name: theme }).click();
  await expect(page.locator("html")).toHaveClass(theme === "Dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "Account" })).toBeHidden();
}

async function axe(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).exclude(".monaco-editor").analyze();
  const bad = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const summary = bad.map((v) => `${label}: ${v.id} (${v.impact}) ${v.help}\n  ${v.nodes.slice(0, 4).map((n) => n.target.join(" ")).join("\n  ")}`);
  expect(summary, summary.join("\n")).toEqual([]);
}

test("the chosen theme applies everywhere, including the editor, and survives a reload", async () => {
  await student.goto("/courses/ca/assignments/a1");
  await expect(student.locator(".monaco-editor")).toBeVisible({ timeout: 30_000 });
  await setTheme(student, "Dark");
  await expect(student.locator(".monaco-editor")).toHaveClass(/vs-dark/);
  await shot(student, "dark-01-workspace");
  await student.reload();
  await expect(student.locator("html")).toHaveClass(/\bdark\b/);
  await student.getByRole("button", { name: "Account menu" }).click();
  await expect(student.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  await student.keyboard.press("Escape");
  await setTheme(student, "Light");
  await expect(student.locator(".monaco-editor")).not.toHaveClass(/vs-dark/);
});

for (const theme of ["Light", "Dark"] as const) {
  test(`main screens have no serious accessibility problems (${theme.toLowerCase()})`, async () => {
    await setTheme(student, theme);
    for (const [path, ready] of [
      ["/", "My courses"],
      ["/courses/ca", "Lab 1: Pipelines"],
      ["/courses/ca/assignments/a1", "Print the sum of 2 and 3."],
    ] as const) {
      await student.goto(path);
      await expect(student.getByText(ready).first()).toBeVisible();
      await axe(student, `student ${path} ${theme}`);
      if (theme === "Dark") await shot(student, `dark-student${path.replaceAll("/", "-")}`);
    }
    await prof.goto("/admin");
    await setTheme(prof, theme);
    for (const [path, ready] of [
      ["/admin", "Computer Architecture"],
      ["/admin/courses/ca/assignments/a1/grading", "Grade by question"],
      ["/admin/courses/ca/chats", "Chats"],
      ["/admin/courses/ca/experiments", "Experiments"],
      ["/admin/courses/ca/roster", "Roster"],
    ] as const) {
      await prof.goto(path);
      await expect(prof.getByText(ready).first()).toBeVisible();
      await axe(prof, `staff ${path} ${theme}`);
      if (theme === "Dark") await shot(prof, `dark-${path.split("/").filter(Boolean).pop()}`);
    }
  });
}

test("Ctrl/Cmd+K finds any page and goes there", async () => {
  await prof.goto("/admin");
  await expect(prof.getByRole("heading", { name: "Computer Architecture" })).toBeVisible();
  await prof.keyboard.press(`${mod(prof)}+K`);
  const dialog = prof.getByRole("dialog", { name: "Search and commands" });
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await prof.keyboard.type("chats");
  await expect(dialog.getByRole("option").first()).toContainText("Chats");
  await prof.keyboard.press("Enter");
  await expect(prof).toHaveURL(/\/admin\/courses\/ca\/chats$/);
  await expect(dialog).toBeHidden();
  // The sidebar button opens the same search.
  await prof.getByRole("button", { name: /^Search/ }).click();
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await prof.keyboard.type("computer architecture");
  await expect(dialog.getByRole("option").first()).toContainText("Computer Architecture");
  await prof.keyboard.press("Enter");
  await expect(prof).toHaveURL(/\/courses\/ca$/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: false });

  test("the menu opens as a drawer and pages fit the screen", async ({ browser }) => {
    const page = await signIn(browser, STUDENT, errors);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByRole("complementary", { name: "Sidebar" });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: /Computer Architecture/ }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("link", { name: /Lab 1: Pipelines/ })).toBeVisible();
    await shot(page, "phone-course");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test("no uncaught errors", () => {
  expect(errors).toEqual([]);
});
