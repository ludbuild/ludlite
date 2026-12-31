import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";

export async function launch() {
  await mkdir("reports", { recursive: true });
  const bin = process.env.CHROME_BIN;
  return chromium.launch({
    ...(bin ? { executablePath: bin } : { channel: "chrome" }),
    headless: !process.env.HEADED,
  });
}

export async function pageFor(browser, preview = false, errors = []) {
  const page = await browser.newPage({ viewport: { width: 1320, height: 872 } });
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => {
    if (r.status() >= 400 && !r.url().endsWith("favicon.ico"))
      errors.push(r.status() + " " + r.url());
  });
  page.setDefaultTimeout(7500);
  if (preview) {
    if (process.env.LUD_INPUT) await page.addInitScript({ path: process.env.LUD_INPUT });
    else await page.addInitScript(() => { window.__ludInputHooked = true; });
  }
  return page;
}
