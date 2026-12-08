import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WIDTHS = [320, 360, 393, 412, 480];
const A11Y_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function assertLayout(page, width, testInfo, name) {
  const sizes = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    app: document.querySelector('#app')?.scrollWidth ?? 0,
  }));
  expect(sizes.document, `${name}: horizontal document overflow at ${width}px`).toBeLessThanOrEqual(sizes.viewport);
  expect(sizes.app, `${name}: app overflow at ${width}px`).toBeLessThanOrEqual(sizes.viewport);
  if (width === 360) await page.screenshot({ path: testInfo.outputPath(`${name}-360.png`) });
}

async function assertAccessible(page, name) {
  const result = await new AxeBuilder({ page }).withTags(A11Y_TAGS).analyze();
  const serious = result.violations.filter(item => ['critical', 'serious'].includes(item.impact));
  expect(serious, `${name}: Axe serious/critical violations`).toEqual([]);
}

test('primary screens fit the supported mobile width matrix', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await assertLayout(page, width, testInfo, 'home-empty');
    if (width === 360) await assertAccessible(page, 'Home empty');
    const emptyAdd = page.locator('#homeEmptyAdd');
    if (await emptyAdd.count()) {
      await emptyAdd.click();
      await expect(page.getByRole('heading', { name: 'Добавить слот', exact: true })).toBeVisible();
      await page.locator('#goBack').click();
      await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
      await page.locator('#navSummary').click();
    }

    await page.getByRole('button', { name: 'Период', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Период', exact: true })).toBeVisible();
    await assertLayout(page, width, testInfo, 'period');
    if (width === 360) await assertAccessible(page, 'Period');

    await page.goto('/');
    await page.getByRole('button', { name: 'Прогноз', exact: true }).click();
    await expect(page.locator('#todayWorkHours')).toBeVisible();
    await assertLayout(page, width, testInfo, 'forecast');
    if (width === 360) await assertAccessible(page, 'Forecast');

    await page.goto('/');
    await page.getByRole('button', { name: 'Настройки', exact: true }).click();
    await expect(page.locator('#app.settings-page')).toBeVisible();
    await assertLayout(page, width, testInfo, 'settings');
    const disclosure = page.locator('#app.settings-page .payment-more > summary');
    expect((await disclosure.boundingBox()).height, `Settings hit target at ${width}px`).toBeGreaterThanOrEqual(48);
    await disclosure.click();
    await expect(disclosure.locator('xpath=..')).toHaveAttribute('open', '');
    await assertLayout(page, width, testInfo, 'settings-details');
    if (width === 360) await assertAccessible(page, 'Settings expanded');

    await page.goto('/');
    const add = page.getByRole('button', { name: 'Добавить слот', exact: true });
    const addBox = await add.boundingBox();
    expect(addBox.width, `Add button width at ${width}px`).toBeGreaterThanOrEqual(48);
    expect(addBox.height, `Add button height at ${width}px`).toBeGreaterThanOrEqual(48);
    expect(Math.abs(addBox.x + addBox.width / 2 - width / 2), `Add button center at ${width}px`).toBeLessThanOrEqual(2);
    await add.click();
    await expect(page.getByRole('heading', { name: 'Добавить слот', exact: true })).toBeVisible();
    await assertLayout(page, width, testInfo, 'add-slot');
    if (width === 360) await assertAccessible(page, 'Add slot');
  }
});

test('nested forecast, history, and dialog routes open and close through visible controls', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto('/');

  await test.step('Period help and history', async () => {
    await page.getByRole('button', { name: 'Период', exact: true }).click();
    await page.locator('#cycleHelpButton').click();
    await expect(page.locator('#cycleHelpDialog')).toBeVisible();
    await assertAccessible(page, 'Period help dialog');
    await page.screenshot({ path: testInfo.outputPath('period-cycle-help-360.png') });
    await page.locator('#closeCycleHelp').click();
    await page.locator('#periodHistory').click();
    await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
    await assertAccessible(page, 'History empty');
    await page.locator('#closePeriod').click();
    await expect(page.getByRole('heading', { name: 'Закрытие периода', exact: true })).toBeVisible();
    await assertAccessible(page, 'Period closure');
    await page.locator('#goBack').click();
    await expect(page.getByRole('heading', { name: 'История', exact: true })).toBeVisible();
  });

  await test.step('Forecast nested routes', async () => {
    await page.getByRole('button', { name: 'Прогноз', exact: true }).click();
    await page.locator('[data-tab="todayPlan"]').click();
    await expect(page.locator('#todayPlan')).toBeVisible();
    await assertAccessible(page, 'Forecast work windows');
    await page.locator('#goBack').click();
    await page.locator('[data-tab="accuracy"]').last().click();
    await expect(page.getByRole('heading', { name: 'Точность прогноза', exact: true })).toBeVisible();
    await assertAccessible(page, 'Forecast accuracy');
    await page.locator('[data-tab="week"]').click();
    await expect(page.getByRole('heading', { name: 'План на 7 дней', exact: true })).toBeVisible();
    await assertAccessible(page, 'Forecast week');
    await page.locator('[data-tab="accuracy"]').last().click();
    await expect(page.getByRole('heading', { name: 'Точность прогноза', exact: true })).toBeVisible();
    await page.locator('[data-tab="data"]').last().click();
    await expect(page.getByRole('heading', { name: 'История прогноза', exact: true })).toBeVisible();
    await assertAccessible(page, 'Forecast history and import');
    await page.locator('.import-quality-details > summary').click();
    await expect(page.locator('.import-quality-details')).toHaveAttribute('open', '');
  });

  await test.step('Settings and home dialogs', async () => {
    await page.getByRole('button', { name: 'Настройки', exact: true }).click();
    await page.locator('#showChangelog').click();
    await expect(page.locator('#changelogDialog')).toBeVisible();
    await assertAccessible(page, 'Changelog dialog');
    await page.screenshot({ path: testInfo.outputPath('settings-changelog-360.png') });
    await page.keyboard.press('Escape');
    await expect(page.locator('#changelogDialog')).not.toBeVisible();

    await page.getByRole('button', { name: 'Главная', exact: true }).click();
    await page.locator('#export').click();
    await expect(page.locator('#exportDialog')).toBeVisible();
    await assertAccessible(page, 'Export dialog');
    await page.screenshot({ path: testInfo.outputPath('home-export-dialog-360.png') });
    await page.locator('#closeExport').click();
    await expect(page.locator('#exportDialog')).not.toBeVisible();
  });
});

test('keyboard can skip the shared header and move focus to main content', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto('/');
  await expect(page.locator('#navSummary')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.screenshot({ path: testInfo.outputPath('keyboard-skip-link-focused.png') });
  await expect(page.locator('#skipToContent')).toBeFocused();
  await expect(page.locator('#skipToContent')).toBeVisible();
  expect((await page.locator('#skipToContent').boundingBox()).y).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toBeFocused();
});

