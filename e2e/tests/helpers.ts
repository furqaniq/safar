import { APIRequestContext, expect, Page } from '@playwright/test';

export const API = process.env.API_URL ?? 'http://localhost:4000';
export const PASSWORD = 'Demo@1234';
export const DEMO = {
  passenger: 'passenger@demo.com',
  driver: 'driver@demo.com',
  driver2: 'driver2@demo.com',
  pending: 'pending@demo.com',
  admin: 'admin@demo.com',
};

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByTestId('login-submit').click();
  if (password === PASSWORD) await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

export async function apiToken(request: APIRequestContext, email: string) {
  const res = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).token as string;
}

/** Clears rides left over from an earlier failed run so each test starts clean. */
export async function resetDemoRides(request: APIRequestContext) {
  for (const email of [DEMO.passenger, DEMO.driver, DEMO.driver2]) {
    const token = await apiToken(request, email);
    const headers = { authorization: `Bearer ${token}` };
    const active = await (await request.get(`${API}/rides/active`, { headers })).json();
    const ride = active.ride;
    if (ride) {
      if (ride.status === 'IN_PROGRESS') await request.post(`${API}/rides/${ride.id}/complete`, { headers });
      else await request.post(`${API}/rides/${ride.id}/cancel`, { headers, data: { reason: 'e2e reset' } });
    }
    if (active.offer) await request.post(`${API}/rides/${active.offer.id}/reject`, { headers });
    // Clear any pending rating so it doesn't cover the booking form.
    const again = await (await request.get(`${API}/rides/active`, { headers })).json();
    if (again.pendingRating) await request.post(`${API}/rides/${again.pendingRating.id}/rate`, { headers, data: { stars: 5 } });
  }
  // Test-mode drivers would take rides meant for the demo drivers.
  const adminHeaders = { authorization: `Bearer ${await apiToken(request, DEMO.admin)}` };
  await request.post(`${API}/sim/drivers`, { headers: adminHeaders, data: { enabled: false, lat: 31.5104, lng: 74.3416 } });
  // Only the drivers a test explicitly brings online should receive offers.
  for (const email of [DEMO.driver, DEMO.driver2]) {
    const token = await apiToken(request, email);
    await request.post(`${API}/drivers/online`, {
      headers: { authorization: `Bearer ${token}` },
      data: { online: false, lat: 31.5104, lng: 74.3416 },
    });
  }
}

/** Picks pickup and drop-off from the "Popular" lists and waits for the fare estimate. */
export async function chooseRoute(page: Page, pickup: string, dropoff: string) {
  await page.getByTestId('pickup-preset').selectOption({ label: pickup });
  await expect(page.getByTestId('pickup-text')).toHaveText(pickup);
  await page.getByTestId('dropoff-preset').selectOption({ label: dropoff });
  await expect(page.getByTestId('estimate')).toBeVisible();
}

export async function goOnline(page: Page) {
  await expect(page.getByTestId('online-status')).toBeVisible();
  if ((await page.getByTestId('online-status').textContent()) !== 'Online') await page.getByTestId('online-toggle').click();
  await expect(page.getByTestId('online-status')).toHaveText('Online');
}
