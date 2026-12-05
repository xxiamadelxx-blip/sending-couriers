import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const modulePath = process.env.PLAYWRIGHT_MODULE || (runtime ? `${runtime}/playwright-core` : 'playwright-core');

export const { chromium } = require(modulePath);
export const executablePath = process.env.CHROME_PATH || undefined;

// Poll with explicit CDP evaluations instead of waitForFunction's in-page eval.
// This keeps the app's production CSP enabled on older Playwright releases.
export async function waitForBrowserValue(page, read, argument, { timeout = 8000 } = {}) {
  const end = performance.now() + timeout;
  do {
    if (await page.evaluate(read, argument)) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (performance.now() < end);
  throw new Error(`Browser condition not reached within ${timeout} ms: ${read}`);
}
