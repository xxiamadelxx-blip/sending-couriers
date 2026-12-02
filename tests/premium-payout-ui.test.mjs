import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium, executablePath } from './browser-runtime.mjs';

const root = fileURLToPath(new URL('../web/', import.meta.url)).replace(/\/$/, '');
const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript' };
const fixture = {
  schemaVersion: 6, settings: { premiumCycleStart: '2026-08-21', theme: 'dark', paymentRules: [] },
  closures: {}, entries: [
    { id: 'cycle-opening', date: '2026-08-21', dailyHours: 10, dailyOrders: 28, reward: 0 },
    { id: 'payday-slot', date: '2026-11-01', dailyHours: 8, dailyOrders: 28, reward: 500 },
  ],
};
const compact = text => text.replace(/\s/g, '');

test('ended payday shows each documented premium, but an open period does not', async () => {
  const server = createServer(async (req, res) => {
    try {
      const file = resolve(root, '.' + new URL(req.url, 'http://local').pathname.replace(/^\/$/, '/index.html'));
      if (!file.startsWith(root + sep)) throw new Error('Outside fixture root');
      res.setHeader('content-type', types[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const width of [360, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
      await context.addInitScript(input => {
        if (!localStorage.getItem('courier-finance-v1')) localStorage.setItem('courier-finance-v1', JSON.stringify(input));
      }, fixture);
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        page.setDefaultTimeout(7500);
        const url = `http://127.0.0.1:${server.address().port}`;
        await page.clock.setFixedTime(new Date('2026-11-12T12:00:00+03:00'));
        await page.goto(url);
        const amount = async id => compact(await page.locator(id).innerText());
        // Before the cut-off, 8 × 360 ₽ − 500 ₽ paid, with no premiums included.
        assert.equal(await amount('#summaryOwed'), '2380₽');
        assert.equal(await page.locator('#summaryOwedPremium').count(), 0);

        await page.clock.setFixedTime(new Date('2026-11-13T12:00:00+03:00'));
        await page.reload();
        await page.locator('#choosePeriod').click();
        await page.locator('#periodPicker').selectOption('2026-10-30');
        await page.locator('#goBack').click();
        assert.equal(await amount('#summaryOwed'), '2848₽');
        const breakdown = await amount('#summaryOwedPremium');
        assert.match(breakdown, /468₽/);
        assert.match(breakdown, /Затемп:144₽/);
        assert.match(breakdown, /За12недель:324₽/);
        assert.match(await amount('#summaryPaid'), /500₽/);

        await page.locator('#navPeriod').click();
        await page.locator('#cycleHelpButton').click();
        const dialog = page.getByRole('dialog', { name: 'Как выплачивается премия за 12 недель' });
        assert.match(await dialog.innerText(), /конец 84-дневного цикла/);
        await dialog.getByRole('button', { name: 'Понятно' }).click();
        assert.equal(await dialog.isVisible(), false);
        const state = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
        const facts = entries => entries.map(({ id, dailyHours, dailyOrders, reward }) => ({ id, dailyHours, dailyOrders, reward }));
        assert.deepEqual(facts(state.entries), facts(fixture.entries));
        assert.deepEqual(state.closures, fixture.closures);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
