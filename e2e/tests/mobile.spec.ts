import { expect, test } from '@playwright/test';
import { DEMO, login } from './helpers';

test('passenger booking screen fits a phone without sideways scrolling', async ({ page }) => {
  await login(page, DEMO.passenger);
  await expect(page.getByTestId('booking')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
