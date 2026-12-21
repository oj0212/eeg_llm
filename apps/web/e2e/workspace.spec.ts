import { expect, test, type Page } from "@playwright/test";

/** Monaco follows the platform the browser reports: Safari reports macOS, where shortcuts use Cmd. */
const mod = (page: Page) => (page.context().browser()?.browserType().name() === "webkit" ? "Meta" : "Control");

const output = (page: Page) => page.getByLabel("Program output");
const editorLines = (page: Page) => page.locator(".monaco-editor .view-lines");

async function setCode(page: Page, lines: string[]) {
  await editorLines(page).click();
  await page.keyboard.press(`${mod(page)}+A`);
  await page.keyboard.press("Delete");
  // Type line by line and reset indentation with Home so Monaco's auto-indent cannot drift.
  for (const [i, line] of lines.entries()) {
    if (i > 0) {
      await page.keyboard.press("Enter");
      await page.keyboard.press("Shift+Home");
      await page.keyboard.press("Delete");
    }
    await page.keyboard.type(line);
  }
}

async function openCodeQuestion(page: Page, paste = "log") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // The harness has no Firebase backend, so Firebase's own config lookups may fail (WebKit makes
  // one); any other failed request, or any other console error, is a real problem.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && !new URL(r.url()).hostname.endsWith("googleapis.com") && errors.push(`HTTP ${r.status()} ${r.url()}`));
  await page.goto(`/preview.html?q=code&paste=${paste}`);
  await expect(page.locator(".monaco-editor")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Python is loading")).toBeHidden({ timeout: 60_000 });
  return errors;
}

test("runs Python with stdin and shows output", async ({ page }) => {
  const errors = await openCodeQuestion(page);
  await setCode(page, ["def fib(n):", "    a, b = 0, 1", "    for _ in range(n):", "        a, b = b, a + b", "    return a", "print([fib(i) for i in range(10)])", "print('hi', input())"]);
  await page.getByLabel("Input (stdin)").fill("Ojaswi");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(output(page)).toHaveText("[0, 1, 1, 2, 3, 5, 8, 13, 21, 34]\nhi Ojaswi\n");
  expect(errors).toEqual([]);
});

test("shows a clean traceback that points at main.py", async ({ page }) => {
  await openCodeQuestion(page);
  await setCode(page, ["print(undefined_name)"]);
  await page.keyboard.press(`${mod(page)}+Enter`);
  await expect(output(page)).toContainText('File "main.py", line 1');
  await expect(output(page)).toContainText("NameError");
  await expect(output(page)).not.toContainText("_pyodide");
});

test("stops an infinite loop after 10 seconds and recovers", async ({ page }) => {
  await openCodeQuestion(page);
  await setCode(page, ["while True:", "    pass"]);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(output(page)).toContainText("Stopped", { timeout: 20_000 });
  await setCode(page, ["print(2 + 2)"]);
  await expect(page.getByText("Python is loading")).toBeHidden({ timeout: 60_000 });
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(output(page)).toHaveText("4\n");
});

test("labels pastes internal or external and blocks external pastes when told to", async ({ page, browserName }) => {
  // Only Chromium lets a test read and write the system clipboard; the paste rules themselves are
  // unit-tested (lib/clipboard), and the handler is the same DOM event in every engine.
  test.skip(browserName !== "chromium", "system clipboard access is Chromium-only in Playwright");
  await openCodeQuestion(page, "deny");
  // Copying the AI's code inside the page makes it internal.
  await page.locator("pre code").first().selectText();
  await page.keyboard.press("Control+C");
  await editorLines(page).click();
  await page.keyboard.press(`${mod(page)}+A`);
  await page.keyboard.press("Control+V");
  await expect(editorLines(page)).toContainText("a, b = 0, 1".replace(/ /g, "\u00a0"));
  // Text placed on the clipboard from outside the page is external and blocked.
  await page.evaluate(() => navigator.clipboard.writeText("import requests  # from a website"));
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+V");
  await expect(page.getByTestId("pastes")).toHaveText("internal:false|external:true");
  await expect(editorLines(page)).not.toContainText("requests");
});
