import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const modulePath = process.env.PLAYWRIGHT_MODULE || (runtime ? `${runtime}/playwright-core` : 'playwright-core');

export const { chromium } = require(modulePath);
export const executablePath = process.env.CHROME_PATH || undefined;
