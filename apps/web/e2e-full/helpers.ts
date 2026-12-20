import { expect, type Browser, type Page } from "@playwright/test";

export interface Person {
  email: string;
  name: string;
}

export const PROF: Person = { email: "prof@pilani.bits-pilani.ac.in", name: "Prof. Test" };

type Hooked = { __e2eSignIn: (email: string, name: string) => Promise<unknown> };

/** Signs in through the Auth emulator; the roster blocking functions still decide. */
export async function signIn(browser: Browser, who: Person, errors: string[]): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(`${who.email}: ${String(e)}`));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await page.evaluate(([email, name]) => (window as unknown as Hooked).__e2eSignIn(email!, name!), [who.email, who.name]);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeHidden();
  return page;
}

export async function trySignIn(page: Page, who: Person): Promise<string> {
  await page.goto("/");
  return page.evaluate(
    ([email, name]) => (window as unknown as Hooked).__e2eSignIn(email!, name!).then(() => "signed in", (e: Error) => e.message),
    [who.email, who.name],
  );
}

export async function dump(pages: Record<string, Page | undefined>) {
  for (const [who, page] of Object.entries(pages)) {
    if (!page) continue;
    const text = await page.locator("body").innerText().catch(() => "(no body)");
    console.log(`\n===== ${who} at ${page.url()} =====\n${text.slice(0, 3000)}`);
  }
}

/** A tiny valid one-page PDF. */
export function pdfBytes(): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
}

/** Saves a screenshot when E2E_SHOTS names a folder (used to show what the app looks like). */
export async function shot(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${name}.jpg`, type: "jpeg", quality: 82 });
}

/** Monaco follows the platform the browser reports: Safari reports macOS, where shortcuts use Cmd. */
export const mod = (page: Page) => (page.context().browser()?.browserType().name() === "webkit" ? "Meta" : "Control");
