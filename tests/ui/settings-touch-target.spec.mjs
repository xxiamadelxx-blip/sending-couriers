import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SETTINGS_TARGET_WIDTHS = [320, 360, 393, 412, 480];

test('Settings disclosures retain a 48px action area on supported mobile widths', async ({ page }, testInfo) => {
  for (const width of SETTINGS_TARGET_WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.getByText('Настройки', { exact: true }).last().click();

    const disclosure = page.locator('#app.settings-page .payment-more > summary');
    await expect(disclosure).toBeVisible();
    const bounds = await disclosure.boundingBox();
    expect(bounds, `Остальные условия missing at ${width}px`).not.toBeNull();
    expect(bounds.height, `touch target at ${width}px`).toBeGreaterThanOrEqual(48);
    if (width === 320 || width === 360) {
      const settingsNavLabel = await page.locator('#bottomNav .nav-item').last().locator('span').boundingBox();
      expect(settingsNavLabel.height, `Settings label wraps at ${width}px`).toBeLessThan(14);
      await page.screenshot({ path: testInfo.outputPath(`settings-hit-target-${width}.png`) });
    }

    const pageBounds = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(pageBounds.content, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(pageBounds.viewport);

    if (width === 360) {
      const accessibility = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(accessibility.violations.filter(item => ['critical', 'serious'].includes(item.impact)))
        .toEqual([]);
    }
  }
});
