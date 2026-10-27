import { expect, test } from '@playwright/test';
import { API, apiToken, chooseRoute, DEMO, goOnline, login, resetDemoRides } from './helpers';

test.describe('Test mode', () => {
  test.beforeEach(async ({ request }) => {
    await resetDemoRides(request);
  });

  test.afterEach(async ({ request }) => {
    const headers = { authorization: `Bearer ${await apiToken(request, DEMO.admin)}` };
    await request.post(`${API}/sim/drivers`, { headers, data: { enabled: false, lat: 31.5104, lng: 74.3416 } });
  });

  test('passenger: a test driver accepts, drives and completes the ride', async ({ page }) => {
    test.setTimeout(150_000);
    await login(page, DEMO.passenger);
    await chooseRoute(page, 'Liberty Market, Gulberg', 'Gaddafi Stadium');
    await page.getByTestId('sim-drivers-toggle').click();
    await expect(page.getByTestId('sim-drivers-toggle')).toHaveText('Remove test drivers');
    await page.getByTestId('request-ride').click();

    await expect(page.getByTestId('ride-status')).toHaveText('Driver is on the way', { timeout: 20_000 });
    await expect(page.getByTestId('driver-name')).toContainText('(test driver)');
    await expect(page.getByTestId('ride-status')).toHaveText('Your driver has arrived', { timeout: 40_000 });
    await expect(page.getByTestId('ride-status')).toHaveText('On trip', { timeout: 20_000 });
    await expect(page.getByTestId('rate-panel')).toBeVisible({ timeout: 60_000 });
  });

  test('driver: a test passenger requests a ride near the driver', async ({ page }) => {
    await login(page, DEMO.driver);
    await goOnline(page);
    await page.getByTestId('sim-request-ride').click();
    await expect(page.getByTestId('ride-offer')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('ride-offer')).toContainText('Sana (test passenger)');
    await page.getByTestId('accept-offer').click();
    await page.getByTestId('arrived').click();
    await page.getByTestId('start-trip').click();
    await page.getByTestId('complete-trip').click();
    await expect(page.getByTestId('rate-panel')).toBeVisible();
    await page.getByTestId('submit-rating').click();
    await expect(page.getByTestId('message')).toHaveText('Thanks for rating the passenger!');
  });

  test('admin: a fully simulated ride appears on the live map', async ({ page }) => {
    await login(page, DEMO.admin);
    await page.getByTestId('sim-full-ride').click();
    await expect(page.getByText('Test ride started')).toBeVisible();
    await page.getByTestId('tab-live').click();
    await expect(page.getByText('Sana (test passenger)').first()).toBeVisible({ timeout: 20_000 });
  });
});
