import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium, executablePath } from './browser-runtime.mjs';

const root = fileURLToPath(new URL('../web/', import.meta.url)).replace(/\/$/, '');
const contentTypes = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.js': 'text/javascript', '.ttf': 'font/ttf' };
const richSample = [
  { id: 'a', date: '2026-10-24', dailyHours: 4, dailyOrders: 8, reward: 1200, tips: 10 },
  { id: 'b', date: '2026-10-24', dailyHours: 2, dailyOrders: 7, reward: 500, tax: 20 },
];

test('Home keeps one accessible dashboard with identical empty and filled presentation', async () => {
  const roots = { current: root };
  if (process.env.HOME_REFERENCE_WEB) roots.reference = resolve(process.env.HOME_REFERENCE_WEB);
  const server = createServer(async (req, res) => {
    try {
      const [, side, ...segments] = new URL(req.url, 'http://local').pathname.split('/');
      const base = roots[side];
      if (!base) throw new Error('Unknown fixture');
      const file = resolve(base, segments.join('/') || 'index.html');
      if (!file.startsWith(base + sep)) throw new Error('Outside fixture root');
      res.setHeader('content-type', contentTypes[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  let browser;
  try {
    browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const width of [360, 390]) for (const theme of ['dark', 'light']) {
      for (const entries of [[], richSample]) {
        const captures = [];
        for (const side of Object.keys(roots)) {
          const context = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: 'Europe/Moscow', locale: 'ru-RU', hasTouch: true });
          try {
            const origin = `http://127.0.0.1:${server.address().port}/${side}/`;
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', err => errors.push(err.message));
            await page.clock.setFixedTime(new Date('2026-10-24T11:00:00Z'));
            await page.addInitScript(input => localStorage.setItem('courier-finance-v1', JSON.stringify(input)),
              { schemaVersion: 6, settings: { theme }, closures: {}, entries });
            await page.goto(origin);
            await page.evaluate(() => document.fonts.ready);
            const deck = page.locator('#homeDeck');
            assert.equal(await deck.count(), 1);
            assert.equal(await page.locator('#bottomNav button').count(), 5);
            if (entries.length) {
              assert.deepEqual(await deck.locator(':scope > *').evaluateAll(nodes =>
                nodes.map(n => n.className.split(' ')[0])), ['home-focus', 'payment-status', 'income-hero', 'home-premiums', 'calculation']);
              for (const selector of ['#paceTitle', '#summaryPace', '#summaryPacePremium', '#summaryCyclePremium']) {
                assert.equal(await deck.locator(selector).count(), 1);
                assert.equal(await deck.locator(selector).getAttribute('tabindex'), '-1');
              }
              assert.equal(await deck.getByRole('heading', { name: 'Расчётные премии' }).count(), 1);
              assert.equal(await deck.locator('.income-hero .premiums-card').count(), 0);
              assert.equal((await deck.locator('#summaryGross').innerText()).replace(/\s/g, ''), '2150₽');
              assert.match((await deck.locator('#summaryPaid').innerText()).replace(/\s/g, ''), /1700₽/);
            } else {
              assert.equal(await deck.getByRole('button', { name: 'Добавить первый слот' }).count(), 1);
              assert.equal(await deck.locator('#summaryGross,#paceGauge,#summaryPacePremium').count(), 0);
            }
            assert.deepEqual(errors, []);
            if (roots.reference) captures.push(await page.screenshot({ fullPage: true }));
            if (side === 'current' && entries.length && width === 360 && theme === 'dark') {
              const slider = deck.getByRole('slider', { name: 'Длительность слота' });
              const result = deck.locator('#paceSlotResult');
              assert.equal(await slider.inputValue(), '4');
              const box = await slider.boundingBox();
              assert.ok(box.height >= 44);
              const x = Math.round(box.x + box.width / 2);
              const y = Math.round(box.y + box.height / 2);
              const client = await context.newCDPSession(page);
              const touch = (type, position) => client.send('Input.dispatchTouchEvent', {
                type, touchPoints: position == null ? [] : [{ x: position, y, radiusX: 15, radiusY: 15 }],
              });

              await touch('touchStart', x);
              await touch('touchEnd', null);
              assert.equal(await slider.inputValue(), '4', 'tapping off the thumb must not jump');
              await touch('touchStart', x);
              await touch('touchMove', x + 7);
              assert.equal(await slider.inputValue(), '4', 'small movement must stay on the same step');
              await touch('touchMove', x + 13);
              await touch('touchEnd', null);
              assert.equal(await slider.inputValue(), '4.5');
              assert.equal(await result.innerText(), '10 заказов');
              assert.equal(await slider.evaluate(input => getComputedStyle(input).outlineStyle), 'none');
              await slider.press('ArrowRight');
              assert.equal(await slider.inputValue(), '5');
              await deck.getByRole('button', { name: 'Уменьшить на 30 минут' }).tap();
              assert.equal(await slider.inputValue(), '4.5');
              await page.reload();
              assert.equal(await slider.inputValue(), '4.5', 'the user-selected duration must survive reload');
              assert.equal(await result.innerText(), '10 заказов');
              await page.evaluate(() => localStorage.setItem('shift-control:slot-target-hours', '7.3'));
              await page.reload();
              assert.equal(await slider.inputValue(), '4', 'invalid persisted input falls back to the default');
            }
            if (!entries.length) {
              await deck.getByRole('button', { name: 'Добавить первый слот' }).click();
              assert.equal(await page.getByRole('heading', { name: 'Добавить слот' }).count(), 1);
            }
          } finally { await context.close(); }
        }
        if (roots.reference) assert.deepEqual(captures[0], captures[1], `Home pixels at ${width}px / ${theme} / ${entries.length} slots`);
      }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
