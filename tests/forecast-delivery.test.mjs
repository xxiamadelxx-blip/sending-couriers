import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, executablePath, waitForBrowserValue } from './browser-runtime.mjs';
import { emptyState } from '../web/core.mjs';
import { addDays, forecastClock, saveDay } from '../web/forecast.mjs';

const web = new URL('../web/', import.meta.url);

test('weather opt-in and forecast plan edits do not rewrite recorded work', async t => {
  const state = emptyState();
  const date = forecastClock(state.forecast, new Date('2026-11-18T10:00:00Z')).date;
  for (let i = 1; i <= 28; i++) {
    state.forecast = saveDay(state.forecast, {
      date: addDays(date, -i), timezone: 'Europe/Moscow',
      orders: 24 + i % 7, ordersConfirmed: true, workingMin: 540,
      workConfirmed: true, precision: 'total'
    });
  }

  const server = createServer(async (req, res) => {
    try {
      const file = new URL(req.url === '/' ? 'index.html' : '.' + req.url, web);
      if (file.protocol !== 'file:' || !file.href.startsWith(web.href)) {
        res.writeHead(404).end();
        return;
      }
      const body = await readFile(file);
      const extension = file.pathname.split('.').at(-1);
      const type = { mjs:'application/javascript', js:'application/javascript',
        html:'text/html', css:'text/css', jpg:'image/jpeg', svg:'image/svg+xml' }[extension];
      res.writeHead(200, { 'Content-Type': type ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width:390, height:844 },
    locale:'ru-RU', timezoneId:'Europe/Moscow', isMobile:true, hasTouch:true });
  page.setDefaultTimeout(7500);
  await page.clock.setFixedTime(new Date('2026-11-18T10:00:00Z'));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ state, date }) => {
    let raw = JSON.stringify(state);
    window.qaCalls = [];
    window.qaRead = () => JSON.parse(raw);
    window.CourierNative = {
      readState: () => raw, writeState: next => (raw = next, true),
      ready() {}, applyTheme() {}, feedback() {},
      fetchWeather(city, timezone) {
        window.qaCalls.push([city, timezone]);
        setTimeout(() => window.receiveWeather(JSON.stringify({
          provider:'Open-Meteo', city, requestedCity:city,
          requestedTimezone:timezone, timezone:'Europe/Moscow',
          hourly:{
            time:['09:00','14:00','20:00'].map(hour => date + 'T' + hour),
            temperature_2m:[5, 8, 4], weather_code:[0, 3, 61]
          }
        })), 0);
      }
    };
  }, { state, date });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const weather = page.locator('#refreshWeather');
  await weather.waitFor();
  assert.deepEqual(await page.evaluate(() => window.qaCalls), []);
  await weather.click();
  await page.getByLabel('Город', { exact:true }).fill('Кудрово');
  await page.locator('#weatherLocationForm').getByRole('button', { name:'Сохранить' }).click();
  await page.locator('#refreshWeather[title="Open-Meteo"]').waitFor();
  assert.deepEqual(await weather.locator('.weather-mini strong').allTextContents(), ['5°','8°','4°']);
  assert.deepEqual(await page.evaluate(() => window.qaCalls), [['Кудрово','Europe/Moscow']]);

  const before = await page.evaluate(() => window.qaRead());
  await page.getByRole('button', { name:'Прогноз', exact:true }).click();
  await page.locator('#forecastPlanTitle').waitFor();
  assert.equal(await page.locator('#refreshWeather').count(), 0);
  const fields = page.locator('.forecast-simple-plan');
  await fields.getByRole('textbox', { name:'Активные часы', exact:true }).fill('6,5');
  await fields.getByRole('textbox', { name:'Полный слот', exact:true }).fill('14');
  await waitForBrowserValue(page, date => {
    const plan = window.qaRead().forecast.plans[date];
    return plan?.workingMin === 390 && plan?.slotMin === 840;
  }, date, { timeout:8000 });
  const after = await page.evaluate(() => window.qaRead());
  // Legacy weekly UI used a different layout, but the live plan must still
  // reject active time longer than the full slot without touching saved facts.
  const active = fields.getByRole('textbox', { name:'Активные часы', exact:true });
  await active.fill('15');
  const error = page.locator('#forecastError').filter({ hasText: /не может превышать/ });
  await error.waitFor();
  await page.getByRole('button', { name:'Главная', exact:true }).click();
  assert.equal(await page.locator('#forecastPlanTitle').isVisible(), true);
  const rejected = await page.evaluate(() => window.qaRead());
  assert.deepEqual(rejected.forecast.plans, after.forecast.plans);
  assert.deepEqual(rejected.forecast.weekConfig, after.forecast.weekConfig);
  assert.deepEqual(rejected.forecast.days, after.forecast.days);
  await active.fill('8');
  await page.getByRole('button', { name:'Главная', exact:true }).click();
  await page.locator('#homeDeck').waitFor();
  const recovered = await page.evaluate(() => window.qaRead());
  assert.equal(recovered.forecast.plans[date].workingMin, 480);
  assert.equal(recovered.forecast.plans[date].slotMin, 840);
  assert.deepEqual(recovered.entries, before.entries);
  assert.deepEqual(recovered.forecast.days, before.forecast.days);
  assert.deepEqual(after.entries, before.entries);
  assert.deepEqual(after.forecast.days, before.forecast.days);
  assert.deepEqual(after.forecast.snapshots.filter(s => s.kind === 'MORNING'),
    before.forecast.snapshots.filter(s => s.kind === 'MORNING'));
  assert.deepEqual(errors, []);
});
