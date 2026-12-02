import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
import { test } from 'node:test';
import { chromium, executablePath } from './browser-runtime.mjs';

const root = fileURLToPath(new URL('../web/', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript' };
const initial = {
  schemaVersion: 4, settings: { theme: 'light', premiumCycleStart: '2026-08-21' },
  closures: {}, entries: [
    { id: 'previous', date: '2026-10-02', dailyHours: 10, dailyOrders: 30, reward: 900 },
    { id: 'current', date: '2026-10-16', dailyHours: 10, dailyOrders: 33, reward: 1000, tax: 77, parkCommission: 123, tips: 10, separateBonus: 50 },
  ],
};

test('dated tariffs, appearance, and feedback use durable settings without changing recorded work', async () => {
  const server = createServer(async (req, res) => {
    try {
      const file = resolve(root, '.' + new URL(req.url, 'http://local').pathname.replace(/^\/$/, '/index.html'));
      if (!file.startsWith(root)) throw new Error('Outside fixture root');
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
        if (!localStorage.getItem('tariff-test')) localStorage.setItem('tariff-test', JSON.stringify(input));
        window.allowWrite = true;
        window.feedbackCalls = [];
        window.CourierNative = {
          readState: () => localStorage.getItem('tariff-test'),
          writeState: json => {
            if (!window.allowWrite) return false;
            localStorage.setItem('tariff-test', json);
            return true;
          },
          applyTheme: () => {}, ready: () => {}, feedback: (...args) => window.feedbackCalls.push(args),
        };
      }, initial);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(7500);
      await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z'));
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('tariff-test')));
      const recorded = ({ schemaVersion, settings, entries, closures }) => ({ schemaVersion, settings, entries, closures });
      const gross = async () => (await page.locator('#summaryGross').innerText()).replace(/\s/g, '');
      // 10h × 360 + 10 tips + 50 bonus − 77 tax − 123 commission.
      assert.equal(await gross(), '3460₽');
      assert.deepEqual(await page.evaluate(() => window.feedbackCalls), [], 'no feedback on startup');
      await page.locator('#navSettings').click();
      assert.equal(await page.locator('#paymentPeriod').inputValue(), '2026-10-16');
      await page.getByText('Остальные условия', { exact: true }).click();
      const input = {
        hourlyRate: '420', basePace: '2,1', premiumPace: '3,25',
        minimumHours: '82', criticalPace: '1,8', paceBonusPercent: '7,5', cycleBonusPercent: '8',
      };
      for (const [field, value] of Object.entries(input)) await page.locator('#' + field).fill(value);
      await page.locator('#savePaymentTerms').click();
      assert.equal(await page.locator('#paymentError').isVisible(), false);
      const first = await stored();
      const rule = first.settings.paymentRules.find(rule => rule.effectivePeriodStart === '2026-10-16');
      assert.ok(rule);
      for (const [field, value] of Object.entries(input)) assert.equal(rule[field], Number(value.replace(',', '.')), field);
      assert.equal(first.settings.premiumCycleStart, initial.settings.premiumCycleStart);

      // Invalid tariff and unavailable storage must not replace the record.
      await page.locator('#hourlyRate').fill('0');
      await page.locator('#savePaymentTerms').click();
      assert.match(await page.locator('#paymentError').innerText(), /больше 0/);
      assert.deepEqual(recorded(await stored()), recorded(first));
      await page.locator('#hourlyRate').fill('450');
      await page.evaluate(() => window.allowWrite = false);
      await page.locator('#savePaymentTerms').click();
      assert.match(await page.locator('#paymentError').innerText(), /Не удалось сохранить/);
      assert.equal(await page.locator('#hourlyRate').inputValue(), '450');
      await page.locator('#themeSelect').selectOption('dark');
      assert.equal(await page.locator('#themeSelect').inputValue(), 'light');
      assert.deepEqual(recorded(await stored()), recorded(first));

      await page.evaluate(() => window.allowWrite = true);
      await page.locator('#paymentPeriod').fill('2026-10-30');
      assert.equal(await page.locator('#hourlyRate').inputValue(), '450', 'date selection must not discard the typed rate');
      await page.locator('#savePaymentTerms').click();
      const both = await stored();
      assert.deepEqual(both.settings.paymentRules.filter(x => x.effectivePeriodStart < '2026-10-30'), first.settings.paymentRules);
      assert.equal(both.settings.paymentRules.find(x => x.effectivePeriodStart === '2026-10-30').hourlyRate, 450);
      assert.deepEqual(both.entries, first.entries);
      await page.locator('#themeSelect').selectOption('dark');
      await page.locator('#soundEnabled').uncheck();
      await page.locator('#hapticsEnabled').uncheck();
      await page.locator('#feedbackTest').click();
      assert.deepEqual(await page.evaluate(() => window.feedbackCalls.at(-1)), ['success', false, false]);
      await page.evaluate(() => window.allowWrite = false);
      await page.locator('#soundEnabled').click();
      assert.equal(await page.locator('#soundEnabled').isChecked(), false);
      assert.match(await page.locator('#preferencesError').innerText(), /Не удалось сохранить/);
      assert.equal((await stored()).settings.soundEnabled, false);
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      assert.equal(await gross(), '4060₽', 'current period uses 420 ₽/h, not the future 450 ₽/h tariff');
      await page.locator('#navSettings').click();
      assert.equal(await page.locator('#soundEnabled').isChecked(), false);
      assert.equal(await page.locator('#hapticsEnabled').isChecked(), false);
      const final = await stored();
      for (const entry of initial.entries) {
        const saved = final.entries.find(x => x.id === entry.id);
        for (const [key, value] of Object.entries(entry)) assert.equal(saved[key], value, key);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
