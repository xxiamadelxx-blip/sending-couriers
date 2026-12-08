import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { emptyState, upsertEntry } from '../../web/core.mjs';
import { addDays, emptyForecast, parseWindows, saveDay, saveProfile } from '../../web/forecast.mjs';

const TODAY = '2026-12-08';
const A11Y_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function populatedFixture() {
  let state = emptyState();
  state.settings.theme = 'dark';
  state.settings.soundEnabled = true;
  state.settings.hapticsEnabled = true;
  state.settings.premiumCycleStart = '2026-08-21';
  state.settings.paymentRules = [{
    effectivePeriodStart: '2026-11-27', hourlyRate: 440, basePace: 2.1,
    premiumPace: 3, paceBonusPercent: 5, cycleBonusPercent: 5,
    minimumHours: 80, criticalPace: 1.6,
  }];
  state = upsertEntry(state, { id: 'qa-slot-1', date: '2026-12-07', dailyHours: 6, dailyOrders: 14, reward: 1800, tips: 80, tax: 72, parkCommission: 90, separateBonus: 100 });
  state = upsertEntry(state, { id: 'qa-slot-2', date: '2026-12-08', dailyHours: 4, dailyOrders: 9, reward: 1200, tips: 40, tax: 48, parkCommission: 60, separateBonus: 0 });

  let forecast = saveProfile(emptyForecast(), {
    effectiveFrom: addDays(TODAY, -60), timezone: 'Europe/Moscow', zone: 'Изолированный QA',
    outsidePayment: 'UNKNOWN',
    week: Array.from({ length: 7 }, () => ({ intervals: parseWindows('09:00–14:00;17:00–21:00'), accountedMin: 840 })),
  });
  for (let i = 1; i <= 35; i += 1) {
    forecast = saveDay(forecast, {
      date: addDays(TODAY, -i), orders: 25 + i % 5, ordersConfirmed: true,
      workingMin: 540, workConfirmed: true, precision: 'total', completed: true,
    });
  }
  state.forecast = forecast;
  return state;
}

async function openApp(page, state = populatedFixture()) {
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00Z'));
  await page.addInitScript(value => {
    localStorage.setItem('courier-finance-v1', JSON.stringify(value));
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
  }, state);
  await page.route('https://**', route => route.abort());
  await page.goto('/');
  await expect(page.locator('#navSummary')).toBeVisible();
  await expect(page.locator('#summaryGross')).toBeVisible();
}

async function assertNoSeriousAxe(page, name) {
  const result = await new AxeBuilder({ page }).withTags(A11Y_TAGS).analyze();
  expect(result.violations.filter(issue => ['critical', 'serious'].includes(issue.impact)).map(issue => `${name}:${issue.id}`)).toEqual([]);
}

async function assertNoHorizontalOverflow(page) {
  const layout = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, app: document.querySelector('#app')?.scrollWidth ?? 0 }));
  expect(layout.document).toBeLessThanOrEqual(layout.viewport);
  expect(layout.app).toBeLessThanOrEqual(layout.viewport);
}

test('populated Home and Period controls, dialogs, disclosures and back paths respond to touch', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await openApp(page);
  await assertNoSeriousAxe(page, 'Home populated');
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('home-populated-reviewed.png') });

  // Both rhythm modes, all steppers, manual values, reset, and slot slider limits.
  await page.getByRole('button', { name: 'Конструктор' }).click();
  await expect(page.locator('.simulation-banner')).toBeVisible();
  await page.locator('#simHoursMore').click();
  await page.locator('#simOrdersMore').click();
  await page.locator('#simHours').fill('1:30');
  await page.locator('#simOrders').fill('2');
  await page.locator('#paceSlotLess').click();
  await page.locator('#paceSlotMore').click();
  const slotSlider = page.locator('#paceSlotHours');
  await slotSlider.focus();
  await slotSlider.press('Home');
  await expect(slotSlider).toHaveValue('0.5');
  await slotSlider.press('End');
  await expect(slotSlider).toHaveValue('24');
  await page.locator('#constructorReset').click();
  await page.getByRole('button', { name: 'Факт' }).click();
  await expect(page.locator('.simulation-banner')).toHaveCount(0);
  for (const disclosure of await page.locator('#homeDeck details > summary').all()) {
    await disclosure.click();
    await expect(disclosure.locator('xpath=..')).toHaveAttribute('open', '');
    await disclosure.click();
  }

  // Theme control and its inverse, plus the weather-city dialog and cancel path.
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const weather = page.locator('#refreshWeather');
  if (await weather.isVisible()) {
    await weather.click();
    const city = page.locator('dialog #weatherCity');
    if (await city.isVisible()) {
      await city.fill('Казань');
      await page.locator('#cancelWeatherCity').click();
      await expect(city).toHaveCount(0);
    }
  }

  // Each export action is activated in the isolated browser context.
  await page.locator('#export').click();
  await expect(page.locator('#exportDialog')).toBeVisible();
  for (const id of ['#shareReport', '#saveReport', '#backupReport']) {
    const download = page.waitForEvent('download');
    await page.locator(id).click();
    expect((await download).suggestedFilename()).toMatch(/\.(json|md)$/);
  }
  await page.locator('#closeExport').click();
  await expect(page.locator('#exportDialog')).not.toBeVisible();
  await page.locator('#choosePeriod').click();
  await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
  await page.locator('#goBack').click();
  await expect(page.locator('#homeFocus')).toBeVisible();

  // Period arrows, picker, populated day disclosure, cycle help/config and export/history routes.
  await page.locator('#navPeriod').click();
  await assertNoSeriousAxe(page, 'Period populated');
  const initialPeriod = await page.locator('#periodPicker').inputValue();
  await page.locator('#previousPeriod').click();
  await page.locator('#nextPeriod').click();
  await expect(page.locator('#periodPicker')).toHaveValue(initialPeriod);
  const options = await page.locator('#periodPicker option').evaluateAll(nodes => nodes.map(node => node.value));
  if (options.length > 1) {
    await page.locator('#periodPicker').selectOption(options.at(-1));
    await page.locator('#periodPicker').selectOption(initialPeriod);
  }
  const dayDisclosures = await page.locator('.period-day').all();
  for (const dayDisclosure of dayDisclosures) {
    await dayDisclosure.locator('summary').click();
    await expect(dayDisclosure).toHaveAttribute('open', '');
    await dayDisclosure.locator('summary').click();
  }
  const day = page.locator('.period-day').first();
  await day.locator('summary').click();
  await assertNoSeriousAxe(page, 'Period populated day expanded');
  await page.locator('#cycleHelpButton').click();
  await expect(page.locator('#cycleHelpDialog')).toBeVisible();
  await page.locator('#closeCycleHelp').click();
  await page.locator('#configureCycle').click();
  await expect(page.locator('#cycleConfig')).toHaveAttribute('open', '');
  await page.locator('#premiumCycleStart').fill('2026-09-01');
  await page.locator('#cycleOpeningGross').fill('100000');
  await page.locator('#cycleOpeningThrough').fill('2026-09-30');
  await expect(page.locator('#cyclePreview')).not.toBeEmpty();
  const beforeCycleImport = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  const cycleChooserPromise = page.waitForEvent('filechooser');
  await page.locator('#importCycleReport').click();
  const cycleChooser = await cycleChooserPromise;
  await cycleChooser.setFiles({ name: 'cycle-report.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ type: 'courier-12week-income-v1', cycleStart: '2026-08-21', through: '2026-10-15', grossIncome: '100 000,50' })) });
  await expect(page.locator('#cycleOpeningGross')).toHaveValue('100000.5');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')).settings.cycleOpening)).toEqual(beforeCycleImport.settings.cycleOpening);
  await page.locator('#cycleConfig').locator('summary').click();
  await page.locator('#periodExport').click();
  await expect(page.locator('#exportDialog')).toBeVisible();
  await page.locator('#closeExport').click();
  await page.locator('#periodHistory').click();
  await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('history-populated-reviewed.png') });
  await page.locator('#historyExport').click();
  await expect(page.locator('#exportDialog')).toBeVisible();
  await page.locator('#closeExport').click();
  const backupBefore = await page.evaluate(() => localStorage.getItem('courier-finance-v1'));
  const importChooserPromise = page.waitForEvent('filechooser');
  await page.locator('#importData').click();
  const importChooser = await importChooserPromise;
  await importChooser.setFiles({ name: 'same-state-backup.json', mimeType: 'application/json', buffer: Buffer.from(backupBefore) });
  await expect(page.locator('#importDialog')).toBeVisible();
  await page.locator('#cancelImport').click();
  await expect(page.locator('#importDialog')).not.toBeVisible();
  const beforeConfirm = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  const confirmChooserPromise = page.waitForEvent('filechooser');
  await page.locator('#importData').click();
  const confirmChooser = await confirmChooserPromise;
  await confirmChooser.setFiles({ name: 'same-state-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(beforeConfirm)) });
  await expect(page.locator('#importDialog')).toBeVisible();
  await page.locator('#confirmImport').click();
  await expect(page.locator('#importDialog')).not.toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')).entries.length)).toBe(beforeConfirm.entries.length);
  await page.locator('#importVideo').click();
  await expect(page.locator('#toast')).toContainText('Импорт видео доступен');
  await page.locator('#closePeriod').click();
  await expect(page.getByRole('heading', { name: 'Закрытие периода', exact: true })).toBeVisible();
  await page.locator('#finalAdjustment').fill('0');
  await page.locator('#closureNote').fill('QA fixture only');
  await page.locator('#closureForm button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(saved.closures).toHaveProperty(initialPeriod);
  await page.locator('#closePeriod').click();
  await expect(page.locator('#reopenPeriod')).toBeVisible();
  await page.locator('#reopenPeriod').click();
  await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
});

test('12-week bonus can be paused and restarted from a new start date without changing saved facts',async({page},testInfo)=>{
  await page.setViewportSize({width:360,height:844});
  const state=populatedFixture();
  state.settings.cycleOpening={cycleStart:'2026-08-21',through:'2026-10-15',grossIncome:80000,source:'manual'};
  await openApp(page,state);
  const factsBefore=await page.evaluate(()=>{
    const saved=JSON.parse(localStorage.getItem('courier-finance-v1'));
    return {entries:saved.entries,closures:saved.closures};
  });
  await page.locator('#navPeriod').click();
  await page.locator('#configureCycle').click();
  await expect(page.locator('#cycleBonusEnabled')).toBeChecked();
  await page.locator('#cycleBonusEnabled').uncheck();
  await expect(page.locator('#cyclePreview')).toContainText('Подсчёт отключён');
  await page.locator('#premiumCycleStart').scrollIntoViewIfNeeded();
  const switchRowHeight=await page.locator('.cycle-bonus-switch').evaluate(el=>el.getBoundingClientRect().height);
  expect(switchRowHeight).toBeGreaterThanOrEqual(48);
  await assertNoSeriousAxe(page,'12-week settings expanded');
  await page.screenshot({path:testInfo.outputPath('period-cycle-settings-360.png')});
  await page.locator('#saveSettings').click();
  await expect(page.locator('.cycle-state-disabled')).toContainText('Подсчёт выключен');
  await expect(page.locator('#cyclePremium')).toHaveText('—');
  await expect(page.locator('#toast')).toBeHidden({timeout:5000});
  await assertNoSeriousAxe(page,'12-week bonus disabled');
  await page.screenshot({path:testInfo.outputPath('period-cycle-disabled-360.png')});
  let saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(saved.settings.cycleBonusEnabled).toBe(false);
  expect(saved.entries).toEqual(factsBefore.entries);
  expect(saved.closures).toEqual(factsBefore.closures);

  await page.locator('#navSummary').click();
  await expect(page.locator('#summaryCyclePremium')).toHaveText('Отключена');
  await page.locator('#navPeriod').click();
  await page.locator('#configureCycle').click();
  await page.locator('#premiumCycleStart').fill('2026-12-01');
  await expect(page.locator('#cycleOpeningGross')).toHaveValue('');
  await expect(page.locator('#cycleOpeningThrough')).toHaveValue('');
  await expect(page.locator('#cyclePreview')).toContainText('Старый накопленный доход сброшен');
  await page.locator('#cycleBonusEnabled').check();
  await expect(page.locator('#cyclePreview')).toContainText('1 дек');
  await page.locator('#saveSettings').click();
  await expect(page.locator('.cycle-bonus-dates')).toContainText('1 дек');
  await expect(page.locator('#cycleTotalIncome')).not.toHaveText('—');
  await expect(page.locator('#toast')).toBeHidden({timeout:5000});
  await assertNoSeriousAxe(page,'12-week counter restarted');
  await page.screenshot({path:testInfo.outputPath('period-cycle-restarted-360.png')});
  saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(saved.settings.cycleBonusEnabled).toBe(true);
  expect(saved.settings.premiumCycleStart).toBe('2026-12-01');
  expect(saved.settings.cycleOpening).toBeUndefined();
  expect(saved.entries).toEqual(factsBefore.entries);
  expect(saved.closures).toEqual(factsBefore.closures);
  await page.locator('#configureCycle').click();
  for(const width of [320,360,393,412,480]){
    await page.setViewportSize({width,height:844});
    await page.locator('#premiumCycleStart').scrollIntoViewIfNeeded();
    await assertNoHorizontalOverflow(page);
    const bounds=await page.locator('.cycle-bonus-switch').evaluate(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height,viewport:document.documentElement.clientWidth};
    });
    expect(bounds.height).toBeGreaterThanOrEqual(48);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x+bounds.width).toBeLessThanOrEqual(bounds.viewport);
  }
});

test('Add Slot and populated slot editor expose every work-time mode and confirm safely', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await openApp(page);
  await page.locator('#navAddSlot').click();
  await expect(page.getByRole('heading', { name: 'Добавить слот', exact: true })).toBeVisible();
  await page.locator('#date').fill('2026-12-08');
  await page.locator('#dailyHours').fill('4');
  await page.locator('#dailyOrders').fill('8');
  await page.locator('#reward').fill('1200');
  await page.locator('.slot-working > summary').click();
  await page.locator('#slotWorkModeButton').click();
  await expect(page.locator('#slotModeOptions')).toBeVisible();
  await page.locator('[data-slot-mode="intervals"]').click();
  await expect(page.locator('#slotIntervals')).toBeVisible();
  await page.locator('[data-start]').first().fill('09:00');
  await page.locator('[data-end]').first().fill('13:00');
  await page.locator('[data-add]').click();
  await page.locator('[data-start]').nth(1).fill('17:00');
  await page.locator('[data-end]').nth(1).fill('19:00');
  await page.locator('[data-remove]').last().click();
  for (const [mode, visible] of [['total', '#slotTotal'], ['rest', null], ['unknown', null]]) {
    await page.locator('#slotWorkModeButton').click();
    await page.locator(`[data-slot-mode="${mode}"]`).click();
    if (visible) await expect(page.locator(visible)).toBeVisible();
    else await expect(page.locator('#slotIntervals')).toBeHidden();
  }
  await page.locator('#slotWorkModeButton').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#slotModeOptions')).toBeHidden();
  await page.locator('#slotWorkModeButton').click();
  await page.locator('[data-slot-mode="total"]').click();
  await page.locator('#slotWorkTotal').fill('4');
  await page.screenshot({ path: testInfo.outputPath('add-slot-working-time-expanded.png') });
  await assertNoSeriousAxe(page, 'Add Slot working-time expanded');
  await page.locator('#saveDay').click();
  await expect(page.locator('#homeFocus')).toBeVisible();
  let state = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(state.entries.some(entry => entry.date === '2026-12-08' && entry.dailyHours === 4 && entry.dailyOrders === 8)).toBeTruthy();

  await page.locator('#navPeriod').click();
  const day = page.locator('.period-day[data-date="2026-12-08"]');
  await day.locator('summary').click();
  await day.locator('.period-slot-edit[data-entry="qa-slot-2"]').click();
  await expect(page.getByRole('heading', { name: 'Изменить запись', exact: true })).toBeVisible();
  await page.locator('.slot-working > summary').click();
  await page.locator('#slotWorkModeButton').click();
  await page.locator('[data-slot-mode="intervals"]').click();
  await page.locator('[data-start]').first().fill('10:00');
  await page.locator('[data-end]').first().fill('14:00');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#deleteDay').click();
  await expect(page.getByRole('heading', { name: 'Изменить запись', exact: true })).toBeVisible();
  state = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(state.entries.some(entry => entry.id === 'qa-slot-2')).toBeTruthy();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#deleteDay').click();
  await expect(page.getByRole('heading', { name: 'Период', exact: true })).toBeVisible();
  state = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(state.entries.some(entry => entry.id === 'qa-slot-2')).toBeFalsy();
});

test('Settings tariff, disclosure, history, theme and feedback controls operate on isolated state', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await openApp(page);
  await page.locator('#navSettings').click();
  await assertNoSeriousAxe(page, 'Settings populated');
  await page.screenshot({ path: testInfo.outputPath('settings-populated-reviewed.png') });
  await page.locator('.payment-history > summary').click();
  await expect(page.locator('.payment-history')).toHaveAttribute('open', '');
  await expect(page.locator('.payment-rule')).toHaveCount(1);
  await page.locator('.payment-more > summary').click();
  await expect(page.locator('.payment-more')).toHaveAttribute('open', '');
  for (const theme of ['light', 'system', 'dark']) {
    await page.locator('#themeSelect').selectOption(theme);
    await expect(page.locator('#themeSelect')).toHaveValue(theme);
    if (theme !== 'system') await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  await page.locator('#soundEnabled').uncheck();
  await page.locator('#soundEnabled').check();
  await page.locator('#hapticsEnabled').uncheck();
  await page.locator('#hapticsEnabled').check();
  await page.locator('#feedbackTest').click();
  await page.locator('#paymentPeriod').fill('2026-11-27');
  await page.locator('#hourlyRate').fill('450');
  await page.locator('#basePace').fill('2.2');
  await page.locator('#premiumPace').fill('3.1');
  await page.locator('#minimumHours').fill('90');
  await page.locator('#criticalPace').fill('1.7');
  await page.locator('#paceBonusPercent').fill('6');
  await page.locator('#cycleBonusPercent').fill('7');
  await page.locator('#savePaymentTerms').click();
  await expect(page.locator('.payment-rule')).toHaveCount(1);
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')));
  expect(state.settings.soundEnabled).toBe(true);
  expect(state.settings.hapticsEnabled).toBe(true);
  expect(state.settings.paymentRules.at(-1).hourlyRate).toBe(450);
  await page.locator('#showChangelog').click();
  await expect(page.locator('#changelogDialog')).toBeVisible();
  await page.locator('#changelogDialog button[type="submit"]').click();
  await expect(page.locator('#changelogDialog')).not.toBeVisible();
});

test('Forecast tabs, plans, week editor, accuracy diagnostics, import and day-fact editor respond', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await openApp(page);
  await page.locator('#navForecast').click();
  await expect(page.locator('#todayWorkHours')).toBeVisible();
  await expect(page.locator('#simpleCount')).toBeVisible();
  await assertNoSeriousAxe(page, 'Forecast populated');
  await page.screenshot({ path: testInfo.outputPath('forecast-populated-reviewed.png') });

  const rangeHelp = page.locator('.forecast-range-help');
  await rangeHelp.locator('summary').click();
  await expect(rangeHelp).toHaveAttribute('open', '');
  await rangeHelp.locator('summary').click();
  await page.locator('#todayWorkHours').fill('8.5');
  await page.locator('#todaySlotHours').fill('14');
  await page.locator('[data-duration="todayWorkHours"] [data-duration-step="1"]').click();
  await expect(page.locator('#todayWorkHours')).toHaveValue('9');
  await page.locator('[data-duration="todayWorkHours"] [data-duration-step="-1"]').click();
  await expect(page.locator('#todayWorkHours')).toHaveValue('8,5');
  await page.locator('#importForecastVideo').click();
  await expect(page.locator('#toast')).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('#importForecast').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'invalid-history.json', mimeType: 'application/json', buffer: Buffer.from('{ invalid JSON') });
  await expect(page.locator('#forecastError')).toBeVisible();

  await page.locator('[data-tab="todayPlan"]').click();
  await expect(page.locator('#todayPlan')).toBeVisible();
  await assertNoSeriousAxe(page, 'Forecast today plan');
  await page.locator('#todaySlotHours').fill('14');
  await page.locator('#todayPlan [data-start]').first().fill('08:00');
  await page.locator('#todayPlan [data-end]').first().fill('13:00');
  await page.locator('#saveTodayPlan').click();
  await expect(page.locator('#todayPlan')).toBeVisible();
  await page.locator('.calculation > summary').click();
  await expect(page.locator('.calculation')).toHaveAttribute('open', '');
  await page.locator('#goBack').click();
  await expect(page.locator('#todayWorkHours')).toBeVisible();

  await page.locator('.forecast-tools [data-tab="accuracy"]').click();
  await expect(page.getByRole('heading', { name: 'Точность прогноза', exact: true })).toBeVisible();
  await page.locator('[data-tab="week"]').click();
  await expect(page.getByRole('heading', { name: 'План на 7 дней', exact: true })).toBeVisible();
  await assertNoSeriousAxe(page, 'Forecast week');
  await page.locator('[data-slot-preset="9"]').click();
  await page.locator('[data-slot-preset="14"]').click();
  for (const dayDisclosure of await page.locator('.week-day > summary').all()) {
    await dayDisclosure.click();
    await expect(dayDisclosure.locator('xpath=..')).toHaveAttribute('open', '');
    await dayDisclosure.click();
  }
  await page.locator('#compareWeek').click();
  await expect(page.locator('#scenarioComparison')).not.toBeEmpty();
  await page.locator('#saveWeek').click();
  await expect(page.locator('.calculation summary')).toContainText('Сохранённые сценарии');
  await page.locator('.calculation summary').click();
  await page.locator('[data-load-scenario]').first().click();
  await page.locator('#resetWeek').click();
  await page.locator('#weekStart').fill('2026-12-07');
  await page.locator('#weekStart').press('Enter');
  await expect(page.locator('#weekStart')).toHaveValue('2026-12-07');

  await page.locator('[data-tab="accuracy"]').last().click();
  await expect(page.getByRole('heading', { name: 'Точность прогноза', exact: true })).toBeVisible();
  await assertNoSeriousAxe(page, 'Forecast accuracy');
  for (const details of await page.locator('.forecast-page details').all()) {
    await details.locator('summary').click();
    await expect(details).toHaveAttribute('open', '');
  }
  const journalDownload = page.waitForEvent('download');
  await page.locator('#exportForecastJournal').click();
  expect((await journalDownload).suggestedFilename()).toMatch(/\.json$/);
  await page.locator('[data-tab="today"]').click();
  await expect(page.locator('#todayWorkHours')).toBeVisible();
  await page.locator('.forecast-tools [data-tab="accuracy"]').click();

  await page.locator('[data-tab="data"]').last().click();
  await expect(page.getByRole('heading', { name: 'История прогноза', exact: true })).toBeVisible();
  await assertNoSeriousAxe(page, 'Forecast history');
  await page.locator('.import-quality-details > summary').click();
  await expect(page.locator('.import-quality-details')).toHaveAttribute('open', '');
  await page.locator('[data-edit-fact]').first().click();
  await expect(page.getByRole('heading', { name: 'Факт дня', exact: true })).toBeVisible();
  await assertNoSeriousAxe(page, 'Forecast day fact');
  await page.locator('#workPrecision').selectOption('total');
  await expect(page.locator('#totalFields')).toBeVisible();
  await page.locator('#factTotal').fill('8');
  await page.locator('#workPrecision').selectOption('rest');
  await expect(page.locator('#workingPreview')).toContainText('0 ч');
  await page.locator('#workPrecision').selectOption('unknown');
  await page.locator('#workPrecision').selectOption('intervals');
  await page.locator('#usePlannedWork').click();
  await page.locator('.calculation > summary').first().click();
  await page.locator('#restUnavailable').check();
  await page.locator('#dayCompleted').uncheck();
  await page.locator('#goBack').click();
  await expect(page.locator('#app.forecast-page')).toBeVisible();
  await page.locator('.forecast-tools [data-tab="accuracy"]').click();
  await page.locator('[data-tab="data"]').last().click();
  await page.locator('#newWorkFact').click();
  await expect(page.getByRole('heading', { name: 'Факт дня', exact: true })).toBeVisible();
  await page.locator('#goBack').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('courier-finance-v1')).entries.length)).toBe(2);
});
