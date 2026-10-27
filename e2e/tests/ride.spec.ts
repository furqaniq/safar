import { Browser, expect, Page, test } from '@playwright/test';
import { chooseRoute, DEMO, goOnline, login, resetDemoRides } from './helpers';

async function openAs(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept()); // SOS asks for confirmation
  await login(page, email);
  return page;
}

test.describe('Ride flow', () => {
  test.beforeEach(async ({ request }) => {
    await resetDemoRides(request);
  });

  test('full ride: request with counter-offer, accept, trip, payment, ratings, history', async ({ browser }) => {
    const driver = await openAs(browser, DEMO.driver);
    await goOnline(driver);

    const passenger = await openAs(browser, DEMO.passenger);
    await chooseRoute(passenger, 'Liberty Market, Gulberg', 'Emporium Mall, Johar Town');
    await passenger.getByTestId('vehicle-CAR').click();

    // Counter-offer: raise the fare by 10%.
    const base = Number((await passenger.getByTestId('offered-fare').textContent())!.replace(/\D/g, ''));
    await passenger.getByTestId('fare-up').click();
    await passenger.getByTestId('fare-up').click();
    const offered = Math.round(base * 1.1);
    await expect(passenger.getByTestId('offered-fare')).toHaveText(`PKR ${offered.toLocaleString('en-PK')}`);
    await passenger.getByTestId('pay-cash').click();
    await passenger.getByTestId('request-ride').click();
    await expect(passenger.getByTestId('ride-status')).toHaveText('Finding a driver…');

    // Driver sees the offer, including the destination, and accepts.
    await expect(driver.getByTestId('ride-offer')).toBeVisible({ timeout: 30_000 });
    await expect(driver.getByTestId('offer-destination')).toHaveText('Emporium Mall, Johar Town');
    await expect(driver.getByTestId('offer-fare')).toHaveText(`PKR ${offered.toLocaleString('en-PK')}`);
    await driver.getByTestId('accept-offer').click();

    await expect(passenger.getByTestId('ride-status')).toHaveText('Driver is on the way');
    await expect(passenger.getByTestId('driver-name')).toHaveText('Ali Raza');

    // Share-trip link works without logging in.
    await passenger.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await passenger.getByTestId('share-trip').click();
    await expect(passenger.getByTestId('message')).toContainText('Trip link copied');

    await driver.getByTestId('arrived').click();
    await expect(passenger.getByTestId('ride-status')).toHaveText('Your driver has arrived');
    await driver.getByTestId('start-trip').click();
    await expect(passenger.getByTestId('ride-status')).toHaveText('On trip');
    await expect(passenger.getByTestId('cancel-ride')).toHaveCount(0);
    await driver.getByTestId('complete-trip').click();

    // Both sides rate each other.
    await expect(passenger.getByTestId('rate-panel')).toBeVisible();
    await expect(passenger.getByTestId('final-fare')).toHaveText(`PKR ${offered.toLocaleString('en-PK')}`);
    await passenger.getByTestId('star-5').click();
    await passenger.getByTestId('submit-rating').click();
    await expect(passenger.getByTestId('message')).toHaveText('Thanks for rating your trip!');

    await expect(driver.getByTestId('rate-panel')).toBeVisible();
    await driver.getByTestId('star-4').click();
    await driver.getByTestId('submit-rating').click();
    await expect(driver.getByTestId('message')).toHaveText('Thanks for rating the passenger!');

    // Trip appears in history for both.
    await passenger.goto('/history');
    await expect(passenger.getByTestId('trip').first()).toContainText('Emporium Mall, Johar Town');
    await expect(passenger.getByTestId('trip').first()).toContainText('Trip completed');
    await driver.goto('/history');
    await expect(driver.getByTestId('trip').first()).toContainText('You earned');
  });

  test('passenger can cancel while searching', async ({ browser }) => {
    const passenger = await openAs(browser, DEMO.passenger);
    await chooseRoute(passenger, 'Gaddafi Stadium', 'Packages Mall');
    await passenger.getByTestId('request-ride').click();
    await expect(passenger.getByTestId('ride-status')).toHaveText('Finding a driver…');
    await passenger.getByTestId('cancel-ride').click();
    await expect(passenger.getByTestId('booking')).toBeVisible();
    await expect(passenger.getByTestId('message')).toHaveText('Your ride was cancelled.');
  });

  test('driver cancels after accepting; passenger is told', async ({ browser }) => {
    const driver = await openAs(browser, DEMO.driver);
    await goOnline(driver);
    const passenger = await openAs(browser, DEMO.passenger);
    await chooseRoute(passenger, 'Liberty Market, Gulberg', 'Gaddafi Stadium');
    await passenger.getByTestId('request-ride').click();
    await driver.getByTestId('accept-offer').click({ timeout: 30_000 });
    await expect(passenger.getByTestId('ride-status')).toHaveText('Driver is on the way');
    await driver.getByTestId('driver-cancel').click();
    await expect(passenger.getByTestId('message')).toHaveText('The driver cancelled. You can request again.');
    await expect(passenger.getByTestId('booking')).toBeVisible();
  });

  test('wallet payment deducts the fare and SOS reaches admin', async ({ browser }) => {
    const driver = await openAs(browser, DEMO.driver);
    await goOnline(driver);
    const passenger = await openAs(browser, DEMO.passenger);

    await passenger.goto('/passenger/wallet');
    // Each run spends wallet money, so top up first to keep the test repeatable.
    await expect(passenger.getByTestId('wallet-balance')).toBeVisible();
    const start = await passenger.getByTestId('wallet-balance').textContent();
    await passenger.getByTestId('topup-2000').click();
    await expect(passenger.getByTestId('wallet-balance')).not.toHaveText(start!);
    const before = Number((await passenger.getByTestId('wallet-balance').textContent())!.replace(/\D/g, ''));
    await passenger.goto('/passenger');
    await chooseRoute(passenger, 'Liberty Market, Gulberg', 'Gaddafi Stadium');
    const fare = Number((await passenger.getByTestId('offered-fare').textContent())!.replace(/\D/g, ''));
    await passenger.getByTestId('pay-wallet').click();
    await passenger.getByTestId('request-ride').click();
    await driver.getByTestId('accept-offer').click({ timeout: 30_000 });

    await passenger.getByTestId('sos').click();
    await expect(passenger.getByTestId('message')).toContainText('SOS sent');

    const admin = await openAs(browser, DEMO.admin);
    await admin.getByTestId('tab-sos').click();
    await expect(admin.getByTestId('sos-list')).toContainText('Raised by passenger Ayesha Khan');

    await driver.getByTestId('arrived').click();
    await driver.getByTestId('start-trip').click();
    await driver.getByTestId('complete-trip').click();
    await expect(passenger.getByTestId('rate-panel')).toBeVisible();
    await passenger.goto('/passenger/wallet');
    await expect(passenger.getByTestId('wallet-balance')).toHaveText(`PKR ${(before - fare).toLocaleString('en-PK')}`);
  });

  test('women rider request goes to a female driver, not a male one', async ({ browser }) => {
    const ali = await openAs(browser, DEMO.driver);
    await goOnline(ali);
    const sara = await openAs(browser, DEMO.driver2);
    await goOnline(sara);

    const passenger = await openAs(browser, DEMO.passenger);
    await chooseRoute(passenger, 'Liberty Market, Gulberg', 'Gaddafi Stadium');
    await passenger.getByTestId('women-only').check();
    await passenger.getByTestId('request-ride').click();

    await expect(sara.getByTestId('ride-offer')).toBeVisible({ timeout: 30_000 });
    await expect(ali.getByTestId('ride-offer')).toHaveCount(0);
    await sara.getByTestId('accept-offer').click();
    await expect(passenger.getByTestId('driver-name')).toHaveText('Sara Ahmed');
    await sara.getByTestId('driver-cancel').click();
  });
});
