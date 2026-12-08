import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyState, periodFor, updateSettings, upsertEntry } from '../web/core.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(process.env.JUICE_OUTPUT_DIR || join(root, 'build/juice-design'));
const baseUrl = 'https://api.tryjuice.ai/v1';
const mcpUrl = 'https://api.tryjuice.ai/mcp';
const count = Number.parseInt(process.env.JUICE_DESIGN_COUNT || '3', 10);
const previewDate = '2026-10-23';
const browserNow = '2026-10-24T11:00:00Z';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const jsonWrite = async (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');

class JuiceHttpError extends Error {
  constructor(status, code, details) {
    super(`Juice API returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.status = status;
    this.code = code || null;
    this.details = details || null;
  }
}

function safeErrorFields(value) {
  return {
    code: value?.error?.code ?? value?.code ?? null,
    details: value?.error?.details ?? value?.details ?? null
  };
}

async function apiRequest(token, method, path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; }
  catch { data = text; }
  if (!response.ok) {
    const fields = safeErrorFields(data);
    throw new JuiceHttpError(response.status, fields.code, fields.details);
  }
  return { data, response };
}

function parseMcpResponse(text) {
  try { return JSON.parse(text); } catch { /* Streamable HTTP may answer with SSE. */ }
  const chunks = [...text.matchAll(/^data:\s*(.+)$/gm)].map(match => match[1]);
  for (const chunk of chunks.reverse()) {
    try { return JSON.parse(chunk); } catch { /* Try the next message. */ }
  }
  throw new Error('Juice MCP returned an unreadable response.');
}

async function mcpRequest(token, message, { sessionId = null, protocolVersion = null } = {}) {
  const response = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      ...(protocolVersion ? { 'MCP-Protocol-Version': protocolVersion } : {})
    },
    body: JSON.stringify(message)
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Juice MCP returned HTTP ${response.status}.`);
  return {
    message: text ? parseMcpResponse(text) : null,
    sessionId: response.headers.get('mcp-session-id') || sessionId
  };
}

async function getAccountViaMcp(token) {
  const initialized = await mcpRequest(token, {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: {
      protocolVersion: '2025-03-26', capabilities: {},
      clientInfo: { name: 'sending-couriers-juice-preview', version: '1.0.0' }
    }
  });
  if (initialized.message?.error) throw new Error('Juice MCP initialization failed.');
  const negotiated = initialized.message?.result?.protocolVersion || '2025-03-26';
  const sessionId = initialized.sessionId;
  const headers = { sessionId, protocolVersion: negotiated };
  const notification = await mcpRequest(token, {
    jsonrpc: '2.0', method: 'notifications/initialized'
  }, headers);
  const activeSession = notification.sessionId || sessionId;
  const activeHeaders = { sessionId: activeSession, protocolVersion: negotiated };
  const listed = await mcpRequest(token, {
    jsonrpc: '2.0', id: 2, method: 'tools/list', params: {}
  }, activeHeaders);
  if (listed.message?.error) throw new Error('Juice MCP tool discovery failed.');
  const tools = listed.message?.result?.tools || [];
  if (!tools.some(tool => tool.name === 'get_account')) throw new Error('Juice MCP does not expose get_account.');
  const called = await mcpRequest(token, {
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'get_account', arguments: {} }
  }, activeHeaders);
  if (called.message?.error || called.message?.result?.isError) throw new Error('Juice get_account failed.');
  return { result: called.message?.result, toolNames: tools.map(tool => tool.name) };
}

function normalizeKey(key) {
  return String(key).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function numberValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[$€£\s]/g, '');
  const normalized = cleaned.includes(',') && !cleaned.includes('.') ? cleaned.replace(',', '.') : cleaned.replace(/,(?=\d{3}(?:\D|$))/g, '');
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function flattenMetrics(value, path = [], result = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => flattenMetrics(item, [...path, String(index)], result));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) flattenMetrics(child, [...path, normalizeKey(key)], result);
  } else if (path.length) {
    const key = path.join('.');
    if (/(balance|credit|cost|price|estimate|usd)/i.test(key)) {
      const number = numberValue(value);
      if (number != null) result.push({ key, value: number });
    }
  }
  return result;
}

function accountText(result) {
  const pieces = [];
  const visit = value => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (typeof value.text === 'string') pieces.push(value.text);
      for (const [key, child] of Object.entries(value)) if (key !== 'text') visit(child);
    }
  };
  visit(result);
  return pieces.join('\n');
}

function metricsFromText(text) {
  const result = [];
  const balance = text.match(/(?:available|remaining|current)\s+(?:credit(?:s)?|balance)[^\d$]{0,40}\$?\s*(\d+(?:[.,]\d+)?)/i)
    || text.match(/(?:credit|account)\s+balance[^\d$]{0,40}\$?\s*(\d+(?:[.,]\d+)?)/i)
    || text.match(/\bbalance\b[^\d$]{0,24}\$?\s*(\d+(?:[.,]\d+)?)/i);
  const estimate = text.match(/(?:estimated\s+(?:cost|price)\s+(?:per\s+)?design|(?:cost|price)\s+per\s+design|estimated\s+(?:design|generation)?\s*(?:cost|price))[^\d$]{0,50}\$?\s*(\d+(?:[.,]\d+)?)/i);
  if (balance) result.push({ key: /\$|usd|dollar/i.test(text.slice(Math.max(0, balance.index - 16), balance.index + balance[0].length)) ? 'text.balance_usd' : 'text.available_credits', value: numberValue(balance[1]) });
  if (estimate) result.push({ key: /\$|usd|dollar/i.test(text.slice(Math.max(0, estimate.index - 16), estimate.index + estimate[0].length)) ? 'text.estimated_per_design_usd' : 'text.estimated_per_design', value: numberValue(estimate[1]) });
  return result;
}

function chooseBalance(metrics) {
  const priority = key => {
    if (/balance_usd|usd_balance/.test(key)) return 0;
    if (/available_balance/.test(key)) return 1;
    if (/available_credits|credits_available/.test(key)) return 2;
    if (/remaining_credits|credits_remaining/.test(key)) return 3;
    if (/credit_balance|credits_balance/.test(key)) return 4;
    if (/\bbalance\b/.test(key)) return 5;
    return 99;
  };
  return metrics.filter(item => priority(item.key) < 99 && !/(limit|used|spent|active)/.test(item.key)).sort((a, b) => priority(a.key) - priority(b.key))[0] || null;
}

function chooseEstimate(metrics) {
  const candidates = metrics.filter(item => /(estimated.*(per.*design|design|generation|cost|price)|(?:cost|price|credits?)_per_(?:design|generation)|(?:design|generation)_(?:cost|price|credits?)|per_design.*(?:usd|credit|cost|price))/.test(item.key));
  return candidates.find(item => /usd|dollar/.test(item.key)) || candidates[0] || null;
}

function chooseActualCost(job) {
  const candidates = flattenMetrics(job?.usage || job, ['generation'])
    .filter(item => /(cost_usd|amount_charged|credits_used|credits_spent|total_cost|charged_usd)/.test(item.key));
  return candidates[0] || null;
}

function makeReferenceState() {
  const period = periodFor(previewDate);
  const initial = updateSettings(emptyState(), {
    theme: 'dark', soundEnabled: false, hapticsEnabled: false,
    paymentRules: [{
      effectivePeriodStart: period.start, hourlyRate: 360, basePace: 2.1,
      premiumPace: 2.8, paceBonusPercent: 5, cycleBonusPercent: 5
    }]
  });
  return upsertEntry(initial, {
    id: 'juice-synthetic-preview-slot', date: previewDate, periodId: period.id,
    dailyHours: 9, dailyOrders: 20, reward: 3000, tips: 150,
    tax: 0, parkCommission: 0, separateBonus: 0,
    note: 'Синтетический пример для предпросмотра',
    createdAt: `${previewDate}T12:00:00Z`, updatedAt: `${previewDate}T12:00:00Z`
  });
}

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function startPreview() {
  const port = await freePort();
  const child = spawn(process.execPath, ['preview.mjs', '--port', String(port), '--host', '127.0.0.1'], {
    cwd: root, stdio: 'ignore'
  });
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode != null) throw new Error('The local app preview server exited before it was ready.');
    try {
      const response = await fetch(url);
      if (response.ok) return { child, url };
    } catch { /* Wait for preview.mjs to bind. */ }
    await sleep(250);
  }
  child.kill('SIGTERM');
  throw new Error('The local app preview server did not start.');
}

async function captureReference(chromium) {
  const preview = await startPreview();
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage']
    });
    const state = makeReferenceState();
    let referenceImage = null;
    for (const { width, height } of [{ width: 390, height: 844 }, { width: 360, height: 800 }]) {
      const context = await browser.newContext({
        viewport: { width, height }, deviceScaleFactor: 1,
        locale: 'ru-RU', timezoneId: 'Europe/Moscow', isMobile: true, hasTouch: true,
        reducedMotion: 'reduce'
      });
      await context.addInitScript(data => localStorage.setItem('courier-finance-v1', JSON.stringify(data)), state);
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(browserNow));
      await page.goto(preview.url, { waitUntil: 'domcontentloaded' });
      await page.locator('#summaryPace').waitFor();
      await page.locator('#paceSlotHours').evaluate(input => input.dispatchEvent(new Event('input', { bubbles: true })));
      await page.evaluate(() => document.fonts.ready);
      const visibleFacts = await page.evaluate(() => ({
        pace: document.querySelector('#summaryPace')?.innerText || '',
        surplus: document.querySelector('.norm-row')?.innerText || '',
        slotDuration: document.querySelector('#paceSlotDuration')?.innerText || '',
        slotOrders: document.querySelector('#paceSlotResult')?.innerText || '',
        navigation: document.querySelector('#bottomNav')?.innerText || ''
      }));
      if (!visibleFacts.pace.includes('2,22') || !visibleFacts.surplus.includes('Сверх нормы')
          || !visibleFacts.slotDuration.includes('4 ч') || !visibleFacts.slotOrders.includes('9 заказов')
          || !visibleFacts.navigation.includes('Главная') || !visibleFacts.navigation.includes('Настройки')) {
        throw new Error('The synthetic SHIFT CONTROL reference did not render the expected pace, surplus, slot or navigation values.');
      }
      const file = join(output, `reference-synthetic-${width}x${height}.png`);
      await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
      if (width === 390) referenceImage = await readFile(file);
      await context.close();
    }
    return { referenceImage, browser };
  } catch (error) {
    if (browser) await browser.close().catch(() => {});
    throw error;
  } finally {
    preview.child.kill('SIGTERM');
  }
}

async function startStaticServer(directory) {
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
      const file = resolve(directory, `.${pathname}`);
      if (file !== directory && !file.startsWith(`${directory}/`)) throw new Error('Invalid path');
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function saveScreenshots(browser, jobs, screenTargets = []) {
  const site = await startStaticServer(output);
  const screenshots = [];
  const missingScreens = [];
  try {
    for (let index = 0; index < jobs.length; index++) {
      const name = `direction-${String(index + 1).padStart(2, '0')}`;
      const htmlName = `${name}.html`;
      for (const { width, height } of [{ width: 390, height: 844 }, { width: 360, height: 800 }]) {
        const context = await browser.newContext({
          viewport: { width, height }, deviceScaleFactor: 1,
          locale: 'ru-RU', isMobile: true, hasTouch: true, reducedMotion: 'reduce'
        });
        const page = await context.newPage();
        await page.goto(`${site.url}/${htmlName}`, { waitUntil: 'load', timeout: 90000 });
        await page.evaluate(() => document.fonts.ready);
        if (screenTargets.length) {
          let found = 0;
          const missingBefore = missingScreens.length;
          for (const target of screenTargets) {
            const candidates = [`[data-screen="${target}"]`, `#${target}-screen`, `#${target}`];
            let locator = null;
            for (const selector of candidates) {
              const candidate = page.locator(selector).first();
              if (await candidate.count()) { locator = candidate; break; }
            }
            if (!locator) {
              missingScreens.push(`${name}:${target}:${width}x${height}`);
              continue;
            }
            const shot = `${name}-${target}-${width}x${height}.png`;
            await locator.screenshot({ path: join(output, shot), animations: 'disabled', timeout: 90000 });
            screenshots.push(shot);
            found++;
          }
          if (!found) {
            const shot = `${name}-fullpage-${width}x${height}.png`;
            await page.screenshot({ path: join(output, shot), fullPage: true, animations: 'disabled', timeout: 90000 });
            screenshots.push(shot);
          } else if (missingScreens.length > missingBefore) {
            const shot = `${name}-fullpage-${width}x${height}.png`;
            await page.screenshot({ path: join(output, shot), fullPage: true, animations: 'disabled', timeout: 90000 });
            screenshots.push(shot);
          }
        } else {
          const shot = `${name}-${width}x${height}.png`;
          await page.screenshot({ path: join(output, shot), fullPage: false, animations: 'disabled', timeout: 90000 });
          screenshots.push(shot);
        }
        await context.close();
      }
    }
  } finally {
    await new Promise(resolve => site.server.close(resolve));
  }
  return { files: screenshots, missingScreens };
}

function designFingerprint(prompt, model, image, amount) {
  const imageHash = createHash('sha256').update(image).digest('hex');
  return createHash('sha256').update(JSON.stringify({ prompt, model, count: amount, imageHash })).digest('hex');
}

async function findReusableBatch(token, prompt, model, fingerprint, expectedImageCount = 1) {
  let cursor = null;
  const groups = new Map();
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ limit: '100', source: 'api' });
    if (cursor) query.set('cursor', cursor);
    const response = await apiRequest(token, 'GET', `/generations?${query}`);
    const items = Array.isArray(response.data?.data) ? response.data.data : [];
    for (const job of items) {
      const image = job.images?.[0];
      const imageCountMatches = job.images == null || job.images.length === expectedImageCount;
      const sameScreen = image?.width == null || image?.height == null || (image.width === 390 && image.height === 844);
      if (job.source !== 'api' || !job.external_reference?.startsWith('sending-couriers-shift-control-')
          || job.prompt !== prompt || job.model !== model || !imageCountMatches || !sameScreen
          || !['pending', 'processing', 'completed'].includes(job.status)) continue;
      const group = groups.get(job.external_reference) || [];
      group.push(job);
      groups.set(job.external_reference, group);
    }
    cursor = response.data?.next_cursor || null;
    if (!cursor || items.length === 0) break;
  }
  const stableReference = `sending-couriers-shift-control-${fingerprint.slice(0, 24)}`;
  const candidates = [...groups.entries()]
    .map(([externalReference, jobs]) => ({ externalReference, jobs: jobs.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) }))
    .filter(group => group.jobs.length === count)
    .sort((a, b) => {
      if (a.externalReference === stableReference) return -1;
      if (b.externalReference === stableReference) return 1;
      return String(b.jobs.at(-1)?.created_at).localeCompare(String(a.jobs.at(-1)?.created_at));
    });
  return candidates[0] || null;
}

function displayMetric(metric) {
  if (!metric) return 'not exposed';
  const digits = metric.unit === 'USD' ? 2 : 4;
  return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(metric.value)} ${metric.unit}`;
}

async function writeSummary(summary) {
  await jsonWrite(join(output, 'summary.json'), summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '# TryJuice design preview', '',
      `- Result: ${summary.status}`,
      `- Models: ${(summary.models || []).map(model => model.id).join(', ') || 'unavailable'}`,
      `- Available balance: ${displayMetric(summary.preflight?.balance)}`,
      `- Estimated cost per design: ${displayMetric(summary.preflight?.estimate)}`,
      `- Estimated batch cost: ${displayMetric(summary.preflight?.estimatedTotal)}`,
      `- Generated directions: ${summary.generations?.length || 0}`,
      ...(summary.reusedExisting ? ['- Reused the matching existing batch; no second generation was created.'] : []),
      ...(summary.generations || []).map((generation, index) => `  - ${index + 1}. ${generation.title || generation.id} (${generation.status}, ${generation.model})${generation.actualCost ? ` — ${generation.actualCost.value} ${generation.actualCost.unit}` : ''}`),
      ...(summary.note ? ['', `> ${summary.note}`] : [])
    ];
    await writeFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n', { flag: 'a' });
  }
}

async function main() {
  await mkdir(output, { recursive: true });
  if (!Number.isInteger(count) || count < 1 || count > 4) throw new Error('JUICE_DESIGN_COUNT must be an integer from 1 to 4.');
  const captureOnly = process.argv.includes('--capture-reference-only');
  const token = process.env.JUICE_API_KEY;
  if (!captureOnly && !token) throw new Error('JUICE_API_KEY is unavailable to this workflow.');
  const require = createRequire(import.meta.url);
  const playwrightModule = process.env.PLAYWRIGHT_MODULE || 'playwright';
  const { chromium } = require(playwrightModule);
  const includeReferenceImage = process.env.JUICE_SEND_REFERENCE_IMAGE !== 'false';
  const briefPath = resolve(root, process.env.JUICE_BRIEF_PATH || 'design/juice/SHIFT_CONTROL_HOME_BRIEF.md');
  if (!briefPath.startsWith(`${root}/`)) throw new Error('JUICE_BRIEF_PATH must point inside the repository.');
  const { referenceImage, browser } = includeReferenceImage
    ? await captureReference(chromium)
    : { referenceImage: null, browser: await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] }) };
  const brief = (await readFile(briefPath, 'utf8')).trim();
  const screenTargets = (process.env.JUICE_SCREEN_TARGETS || '').split(',').map(value => value.trim()).filter(Boolean);
  await writeFile(join(output, 'brief.md'), `${brief}\n`);

  if (captureOnly) {
    await browser.close();
    console.log('Captured the existing SHIFT CONTROL screen with synthetic QA data at 390×844 and 360×800.');
    return;
  }

  let summary = {
    status: 'preflight',
    api: { me: null, models: null, mcpAccount: null },
    models: [], preflight: { balance: null, estimate: null, requestedCount: count },
    generations: [], screenshots: []
  };

  try {
    const meResponse = await apiRequest(token, 'GET', '/me');
    const me = meResponse.data || {};
    summary.api.me = { status: 200, activeJobs: Number.isFinite(me.active_jobs) ? me.active_jobs : null };
    console.log(`Juice authentication: GET /v1/me succeeded (active jobs: ${summary.api.me.activeJobs ?? 'not reported'}).`);

    const modelsResponse = await apiRequest(token, 'GET', '/models');
    const models = Array.isArray(modelsResponse.data?.data) ? modelsResponse.data.data : [];
    if (!models.length) throw new Error('GET /v1/models succeeded but returned no models.');
    summary.api.models = { status: 200, count: models.length };
    summary.models = models.map(model => ({ id: model.id, name: model.name || model.id, default: Boolean(model.default), aliases: model.aliases || [] }));
    const selectedModel = models.find(model => model.default) || models[0];
    console.log(`Juice models: ${summary.models.map(model => `${model.id}${model.default ? ' (default)' : ''}`).join(', ')}.`);

    const account = await getAccountViaMcp(token);
    summary.api.mcpAccount = { status: 200, toolAvailable: account.toolNames.includes('get_account') };
    const accountTextContent = accountText(account.result);
    let accountJson = account.result?.structuredContent || account.result;
    if (!account.result?.structuredContent) {
      const jsonText = accountTextContent.trim();
      try { accountJson = JSON.parse(jsonText); } catch { /* The tool may return human-readable text. */ }
    }
    const modelMetrics = models.flatMap(model => flattenMetrics(model, ['models', model.id]));
    const metrics = [
      ...flattenMetrics(me, ['me']),
      ...modelMetrics,
      ...flattenMetrics(accountJson, ['account']),
      ...metricsFromText(accountTextContent)
    ];
    const balanceMetric = chooseBalance(metrics);
    const estimateMetric = chooseEstimate(metrics);
    const unitFor = metric => /usd|dollar|balance_usd|_usd\b/.test(metric.key) ? 'USD' : /credit/.test(metric.key) ? 'credits' : 'units';
    summary.preflight.balance = balanceMetric ? { value: balanceMetric.value, unit: unitFor(balanceMetric) } : null;
    summary.preflight.estimate = estimateMetric ? { value: estimateMetric.value, unit: unitFor(estimateMetric) } : null;
    summary.preflight.metricFields = [...new Set(metrics.map(metric => metric.key))].slice(0, 40);
    summary.preflight.requestedCount = count;
    if (estimateMetric) summary.preflight.estimatedTotal = { value: estimateMetric.value * count, unit: unitFor(estimateMetric) };
    console.log(`Juice account balance: ${displayMetric(summary.preflight.balance)}.`);
    console.log(`Estimated per-design cost: ${displayMetric(summary.preflight.estimate)}.`);
    console.log(`Estimated cost for ${count} directions: ${displayMetric(summary.preflight.estimatedTotal)}.`);

    const screenshotData = referenceImage ? `data:image/png;base64,${referenceImage.toString('base64')}` : null;
    const imageFingerprintInput = referenceImage || Buffer.alloc(0);
    const fingerprint = designFingerprint(brief, selectedModel.id, imageFingerprintInput, count);
    const externalReference = `sending-couriers-shift-control-${fingerprint.slice(0, 24)}`;
    const reusable = await findReusableBatch(token, brief, selectedModel.id, fingerprint, referenceImage ? 1 : 0);
    let jobs = reusable?.jobs || null;
    if (reusable) {
      summary.reusedExisting = true;
      console.log(`Reusing the matching existing Juice batch (${reusable.externalReference}); no generation request was sent.`);
    }

    if (!jobs && !balanceMetric) {
      summary.status = 'preflight_incomplete';
      summary.note = 'Juice authenticated and returned models, but the account response did not expose a machine-readable credit balance. No generation request was sent.';
      await writeSummary(summary);
      process.exitCode = 1;
      return;
    }
    if (!jobs && balanceMetric.value <= 0) {
      summary.status = 'insufficient_credits';
      summary.note = 'Available balance is zero or below. No generation was sent and no automatic top-up was attempted.';
      await writeSummary(summary);
      return;
    }
    if (!jobs && estimateMetric && unitFor(balanceMetric) === unitFor(estimateMetric)
        && balanceMetric.value < estimateMetric.value * count) {
      summary.status = 'insufficient_credits';
      summary.preflight.estimatedTotal = { value: estimateMetric.value * count, unit: unitFor(estimateMetric) };
      summary.note = `Balance does not cover ${count} directions at the reported estimate. No generation was sent and no automatic top-up was attempted.`;
      await writeSummary(summary);
      return;
    }

    const generationBody = {
      prompt: brief,
      model: selectedModel.id,
      ...(screenshotData ? { images: [screenshotData] } : {}),
      count,
      external_reference: externalReference
    };
    let created;
    if (!jobs) try {
      const response = await fetch(`${baseUrl}/generations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json',
          'Idempotency-Key': fingerprint
        },
        body: JSON.stringify(generationBody)
      });
      const text = await response.text();
      let payload;
      try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
      if (response.status === 402) {
        const details = payload?.error?.details || payload?.details || {};
        summary.status = 'insufficient_credits';
        if (Number.isFinite(details.balance_usd)) summary.preflight.balance = { value: details.balance_usd, unit: 'USD' };
        if (Number.isFinite(details.estimated_per_design_usd)) summary.preflight.estimate = { value: details.estimated_per_design_usd, unit: 'USD' };
        summary.preflight.estimatedTotal = Number.isFinite(details.estimated_per_design_usd)
          ? { value: details.estimated_per_design_usd * count, unit: 'USD' } : null;
        summary.note = 'Juice rejected the batch before creating jobs because the balance did not cover its estimate. No top-up was attempted.';
        await writeSummary(summary);
        return;
      }
      if (!response.ok) {
        const fields = safeErrorFields(payload);
        throw new JuiceHttpError(response.status, fields.code, fields.details);
      }
      created = payload;
    } catch (error) {
      if (error instanceof JuiceHttpError && error.status === 402) {
        summary.status = 'insufficient_credits';
        summary.note = 'Juice rejected the batch before creating jobs because the available balance was insufficient. No top-up was attempted.';
        await writeSummary(summary);
        return;
      }
      throw error;
    }

    jobs = jobs || (Array.isArray(created?.data) ? created.data : created?.id ? [created] : []);
    if (jobs.length !== count) throw new Error(`Juice returned ${jobs.length} design jobs; expected ${count}.`);
    console.log(`Juice accepted ${jobs.length} design directions; waiting for completion.`);

    const completed = [];
    for (const initialJob of jobs) {
      let job = initialJob;
      const deadline = Date.now() + 24 * 60 * 1000;
      while (['pending', 'processing'].includes(job.status) && Date.now() < deadline) {
        await sleep(5000);
        const current = await apiRequest(token, 'GET', `/generations/${encodeURIComponent(job.id)}`);
        job = current.data;
        console.log(`Generation ${completed.length + 1}/${jobs.length}: ${job.status}.`);
      }
      if (job.status !== 'completed') {
        summary.status = job.status === 'failed' ? 'generation_failed' : 'generation_incomplete';
        summary.generations.push({ id: job.id, title: job.title || null, model: job.model || selectedModel.id, status: job.status, errorCode: job.error?.code || null });
        summary.note = job.error?.message || 'Juice did not complete the generation before the workflow deadline.';
        await writeSummary(summary);
        process.exitCode = 1;
        return;
      }
      completed.push(job);
    }

    const designs = [];
    for (let index = 0; index < completed.length; index++) {
      const job = completed[index];
      const name = `direction-${String(index + 1).padStart(2, '0')}`;
      const html = await apiRequest(token, 'GET', `/generations/${encodeURIComponent(job.id)}/html`);
      if (typeof html.data !== 'string' || !/<html[\s>]/i.test(html.data) || html.data.length < 500) {
        throw new Error(`Juice HTML for ${job.id} was empty or malformed.`);
      }
      await writeFile(join(output, `${name}.html`), html.data);
      const actualCost = chooseActualCost(job);
      designs.push({
        id: job.id, title: job.title || null, model: job.model || selectedModel.id,
        status: job.status, usage: job.usage || null,
        actualCost: actualCost ? { value: actualCost.value, unit: /usd|dollar/.test(actualCost.key) ? 'USD' : /credit/.test(actualCost.key) ? 'credits' : 'units' } : null
      });
    }
    summary.generations = designs;
    summary.status = 'generated';
    const screenshotResult = await saveScreenshots(browser, completed, screenTargets);
    summary.screenshots = screenshotResult.files;
    if (screenshotResult.missingScreens.length) summary.missingScreenshots = screenshotResult.missingScreens;
    summary.note = `HTML was saved byte-for-byte from GET /v1/generations/{id}/html. Screenshots are from the returned Juice pages.${includeReferenceImage ? '' : ' The API request used the written prompt and synthetic values; no reference image was sent.'}`;
    await writeSummary(summary);
    console.log(`Saved ${designs.length} Juice HTML pages and ${summary.screenshots.length} mobile screenshots.`);
  } catch (error) {
    summary.status = 'failed';
    summary.error = {
      name: error?.name || 'Error',
      message: error instanceof JuiceHttpError ? error.message : (error?.message || 'Unexpected Juice workflow error'),
      status: error instanceof JuiceHttpError ? error.status : null,
      code: error instanceof JuiceHttpError ? error.code : null,
      ...(error instanceof JuiceHttpError && error.status === 402 ? {
        balanceUsd: error.details?.balance_usd ?? null,
        estimatedPerDesignUsd: error.details?.estimated_per_design_usd ?? null
      } : {})
    };
    await writeSummary(summary);
    process.exitCode = 1;
    console.error(summary.error.message);
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch(error => {
  console.error(error?.message || 'Unable to run the Juice design preview.');
  process.exitCode = 1;
});
