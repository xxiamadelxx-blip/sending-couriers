import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, executablePath } from './browser-runtime.mjs';

const key = 'courier-finance-v1';
const fixture = {
  schemaVersion: 6, settings: { theme: 'dark', premiumCycleStart: '2026-08-21' }, closures: {},
  entries: [
    { id: 'existing', date: '2026-10-24', dailyHours: 4, dailyOrders: 8, reward: 1200, note: 'Тест, не рабочие данные' },
  ],
};

test('JSON import is staged and repeated backup restores do not duplicate saved facts', async () => {
  const root = resolve(fileURLToPath(new URL('../web/', import.meta.url)));
  const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript' };
  const server = createServer(async (req, res) => {
    try {
      const file = resolve(root, '.' + new URL(req.url, 'http://local').pathname.replace(/^\/$/, '/index.html'));
      if (!file.startsWith(root + sep)) throw new Error('Outside fixture root');
      res.setHeader('content-type', types[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const date = new Date('2026-10-24T11:00:00Z');
    const pageFor = async width => {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: 'Europe/Moscow', locale: 'ru-RU' });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(date);
      page.setDefaultTimeout(7500);
      return page;
    };
    const source = await pageFor(390);
    await source.addInitScript(({ key, fixture }) => localStorage.setItem(key, JSON.stringify(fixture)), { key, fixture });
    await source.goto(url);
    await source.locator('#navPeriod').click();
    await source.locator('#periodHistory').click();
    await source.locator('#historyExport').click();
    const [backup] = await Promise.all([source.waitForEvent('download'), source.locator('#backupReport').click()]);
    assert.match(backup.suggestedFilename(), /^courier-backup-.*\.json$/);
    const original = JSON.parse(await readFile(await backup.path(), 'utf8'));
    assert.equal(original.entries.length, 1);
    assert.equal(original.entries[0].id, 'existing');
    assert.equal(original.settings.theme, 'dark');
    await source.context().close();
    const target = await pageFor(360);
    const errors = [];
    target.on('pageerror', err => errors.push(err.message));
    await target.goto(url);
    await target.locator('#navPeriod').click();
    await target.locator('#periodHistory').click();
    const saved = () => target.evaluate(key => localStorage.getItem(key), key);
    const load = data => target.locator('#importInput').setInputFiles({
      name: 'recovery.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
    const dialog = target.locator('#importDialog');
    await load(original);
    await dialog.waitFor();
    assert.equal(await target.locator('#importEntriesCount').innerText(), '1');
    assert.equal(await saved(), null);
    await target.locator('#cancelImport').click();
    assert.equal(await saved(), null);
    await load(original);
    await dialog.waitFor();
    await target.locator('#confirmImport').click();
    await dialog.waitFor({ state: 'hidden' });
    const restored = JSON.parse(await saved());
    assert.deepEqual(restored.entries, original.entries);
    assert.equal(restored.settings.premiumCycleStart, original.settings.premiumCycleStart);
    await load(original);
    await dialog.waitFor();
    await target.locator('#confirmImport').click();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(JSON.parse(await saved()).entries, original.entries);

    const previous = await saved();
    await load({ ...original, schemaVersion: 999 });
    await target.locator("#toast").filter({ hasText: /Не удалось импортировать/ }).waitFor();
    assert.match(await target.locator('#toast').innerText(), /Не удалось импортировать/);
    assert.equal(await dialog.isVisible(), false);
    assert.equal(await saved(), previous);
    await target.reload();
    assert.deepEqual(JSON.parse(await saved()).entries, original.entries);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
