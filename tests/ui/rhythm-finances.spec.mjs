import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { emptyState, upsertEntry } from '../../web/core.mjs';

function fixture(theme) {
  const state = emptyState();
  state.settings.theme = theme;
  state.settings.paymentRules = [{
    effectivePeriodStart: '2026-11-27', hourlyRate: 440, basePace: 2.1,
    premiumPace: 3, paceBonusPercent: 5, cycleBonusPercent: 5,
    minimumHours: 10, criticalPace: 1.6,
  }];
  return upsertEntry(state, {
    id: 'scenario-fact', date: '2026-12-07', dailyHours: 10, dailyOrders: 25,
    reward: 1800, tips: 80, tax: 72, parkCommission: 90, separateBonus: 100,
  });
}

test.use({ hasTouch: true, isMobile: true });
if (process.env.CHROME_PATH) test.use({ launchOptions: { executablePath: process.env.CHROME_PATH } });

for (const width of [320, 360, 393, 412, 480]) {
  const theme = [360, 412].includes(width) ? 'light' : 'dark';
  test(`constructor finances · ${width}px ${theme} · payout, premium, reset and persisted facts`, async ({ page }, info) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(new Date('2026-12-08T12:00:00Z'));
    await page.addInitScript(state => localStorage.setItem('courier-finance-v1', JSON.stringify(state)), fixture(theme));
    await page.route('https://**', route => route.abort());
    await page.goto('/');
    const saved = () => page.evaluate(() => localStorage.getItem('courier-finance-v1'));
    const original = await saved();
    const gross = await page.locator('#summaryGross').innerText();
    const amount = async (id, value) => {
      const shown = await page.locator('#' + id).innerText();
      expect(shown.replace(/[\s+₽]/g, ''), id).toBe(String(value));
    };
    await page.locator('#rhythmConstructor').tap();
    expect(await page.locator('#constructorReset').evaluate(el => el.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(48);
    const finances = page.locator('#constructorFinances');
    await expect(finances).toBeVisible();
    // Paid rewards reduce the balance. Separate bonuses count only towards income.
    await amount('simFactIncome', 4418);
    await amount('simIncome', 4418);
    await amount('simIncomeDelta', 0);
    await amount('simPayout', 2518);
    await page.locator('#simHours').fill('2:00');
    await page.locator('#simOrders').fill('10');
    await amount('simIncome', 5298);
    await amount('simIncomeDelta', 880);
    await amount('simPacePremium', 0);
    await page.locator('#simOrdersMore').tap();
    await amount('simPacePremium', 264);
    await amount('simPayout', 3662);
    const slider = page.locator('#paceSlotHours');
    for (const [key, income] of [['Home', 5518], ['ArrowRight', 5738], ['End', 15858]]) {
      await slider.press(key);
      await amount('simSlotIncome', income);
      await amount('simSlotDelta', income - 4418);
      await amount('simSlotPayout', income - 100 - 1800);
      await amount('simSlotPacePremium', 0);
      await amount('simPayout', 3662);
    }
    await amount('simBonus', 100);
    await amount('simCyclePremium', 0);
    await page.locator('#constructorSlotFinances').scrollIntoViewIfNeeded();
    await page.screenshot({path: info.outputPath('slot-finances.png')});
    await finances.scrollIntoViewIfNeeded();
    await page.screenshot({path: info.outputPath('finances.png')});
    const overflow = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.sim-finance, .sim-finance *')]
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
      .map(el => el.id || el.className || el.tagName));
    expect(overflow).toEqual([]);
    const axe = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    expect(axe.violations.filter(issue => ['critical','serious'].includes(issue.impact))
      .map(issue => [issue.id, issue.nodes.map(node => node.target)])).toEqual([]);
    await page.locator('#navPeriod').tap();
    await page.locator('#navSummary').tap();
    await amount('simIncome', 5298);
    await page.locator('#rhythmFact').tap();
    await expect(finances).toHaveCount(0);
    expect(await page.locator('#summaryGross').innerText()).toBe(gross);
    await page.locator('#rhythmConstructor').tap();
    await amount('simIncomeDelta', 880);
    await page.locator('#constructorReset').tap();
    await amount('simIncome', 4418);
    await amount('simIncomeDelta', 0);
    await amount('simPayout', 2518);
    expect(await saved()).toBe(original);
    expect(errors).toEqual([]);
  });
}

test('closed period keeps the recorded adjustment separate from a virtual payout', async ({page}) => {
  const state = fixture('dark');
  state.closures['2026-11-27'] = {finalAdjustment: 100, closedAt: '2026-12-10T18:00:00Z', note: ''};
  await page.setViewportSize({width: 320, height: 844});
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00Z'));
  await page.addInitScript(saved => localStorage.setItem('courier-finance-v1', JSON.stringify(saved)), state);
  await page.route('https://**', route => route.abort());
  await page.goto('/');
  await page.locator('#rhythmConstructor').tap();
  await page.locator('#simHoursMore').tap();
  await expect(page.locator('#simFinalAdjustment')).toContainText('100');
  await expect(page.locator('#simSlotFinalAdjustment')).toContainText('100');
  await expect(page.locator('#simPayout')).toHaveCount(0);
  await expect(page.locator('#simSlotPayout')).toHaveCount(0);
});
