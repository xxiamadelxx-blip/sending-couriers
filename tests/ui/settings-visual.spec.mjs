import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { expect, test } from '@playwright/test';

const baseline = fileURLToPath(new URL('../visual/baselines/settings-disclosure-360.png', import.meta.url));

test('Settings disclosure preserves the approved 360px appearance and opens by touch', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await page.getByText('Настройки', { exact: true }).last().click();

  const disclosure = page.locator('#app.settings-page .payment-more > summary');
  const actualImage = await disclosure.screenshot();
  const expected = PNG.sync.read(await readFile(baseline));
  const actual = PNG.sync.read(actualImage);
  expect(actual.width).toBe(expected.width);
  expect(actual.height).toBe(expected.height);
  const diff = new PNG({ width: expected.width, height: expected.height });
  const changedPixels = pixelmatch(expected.data, actual.data, diff.data, expected.width, expected.height, {
    threshold: 0.1,
    includeAA: false,
  });
  // CI and local Chromium rasterize the same text and chevron slightly differently.
  // The reviewed CI capture changed 1.48% of glyph pixels; target geometry is asserted separately.
  expect(changedPixels / (expected.width * expected.height)).toBeLessThanOrEqual(0.02);

  await disclosure.click();
  await expect(page.locator('#app.settings-page .payment-more')).toHaveAttribute('open', '');
  await expect(page.getByText('Цель темпа для выплаты', { exact: true })).toBeVisible();
});

