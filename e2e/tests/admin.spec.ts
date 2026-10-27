import { expect, test } from '@playwright/test';
import { API, apiToken, DEMO, login } from './helpers';

test.describe('Admin dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, DEMO.admin);
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('overview, drivers, live map and trips load', async ({ page }) => {
    await expect(page.getByTestId('stats')).toContainText('Passengers');
    await page.getByTestId('tab-drivers').click();
    await expect(page.getByTestId('driver-row-driver@demo.com')).toContainText('APPROVED');
    await expect(page.getByTestId('driver-row-pending@demo.com')).toBeVisible();
    await page.getByTestId('tab-live').click();
    await expect(page.getByTestId('map')).toBeVisible();
    await page.getByTestId('tab-trips').click();
    await expect(page.getByTestId('trips-table')).toBeVisible();
  });

  test('pricing change updates the passenger fare estimate', async ({ page, browser }) => {
    await page.getByTestId('tab-pricing').click();
    const perKm = page.getByTestId('pricing-BIKE-perKm');
    await expect(perKm).toBeVisible();
    const original = await perKm.inputValue();

    const passenger = await (await browser.newContext()).newPage();
    await login(passenger, DEMO.passenger);
    await passenger.getByTestId('pickup-preset').selectOption({ label: 'Liberty Market, Gulberg' });
    await passenger.getByTestId('dropoff-preset').selectOption({ label: 'Emporium Mall, Johar Town' });
    const before = await passenger.getByTestId('vehicle-BIKE').textContent();

    await perKm.fill(String(Number(original) + 20));
    await page.getByTestId('save-pricing-BIKE').click();
    await expect(page.getByText('BIKE pricing saved.')).toBeVisible();

    await passenger.reload();
    await passenger.getByTestId('pickup-preset').selectOption({ label: 'Liberty Market, Gulberg' });
    await passenger.getByTestId('dropoff-preset').selectOption({ label: 'Emporium Mall, Johar Town' });
    await expect(passenger.getByTestId('vehicle-BIKE')).not.toHaveText(before!);

    // Restore the original price.
    await perKm.fill(original);
    await page.getByTestId('save-pricing-BIKE').click();
  });

  test('pending driver can be approved and is then allowed online', async ({ page, browser }) => {
    await page.getByTestId('tab-drivers').click();
    const row = page.getByTestId('driver-row-pending@demo.com');
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(row).toContainText('APPROVED');

    const driver = await (await browser.newContext()).newPage();
    await login(driver, DEMO.pending);
    await expect(driver.getByTestId('online-toggle')).toBeEnabled();

  });

  test.afterAll(async ({ request }) => {
    // Put the demo account back to pending for the next run.
    const headers = { authorization: `Bearer ${await apiToken(request, DEMO.admin)}` };
    const drivers = await (await request.get(`${API}/admin/drivers`, { headers })).json();
    const pending = drivers.find((d: { user: { email: string } }) => d.user.email === DEMO.pending);
    await request.post(`${API}/admin/drivers/${pending.userId}/status`, { headers, data: { status: 'PENDING' } });
  });
});
