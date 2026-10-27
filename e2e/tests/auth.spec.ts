import { expect, test } from '@playwright/test';
import { DEMO, login } from './helpers';

test.describe('Sign up and log in', () => {
  test('each demo account lands on its own home screen', async ({ page }) => {
    await login(page, DEMO.passenger);
    await expect(page).toHaveURL(/\/passenger$/);
    await expect(page.getByText('Where to, Ayesha?')).toBeVisible();
    await page.getByTestId('logout').click();

    await login(page, DEMO.driver);
    await expect(page).toHaveURL(/\/driver$/);
    await expect(page.getByTestId('online-status')).toBeVisible();
    await page.getByTestId('logout').click();

    await login(page, DEMO.admin);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  });

  test('wrong password shows an error', async ({ page }) => {
    await login(page, DEMO.passenger, 'wrong-password');
    await expect(page.getByTestId('login-error')).toHaveText('Wrong email or password');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a new passenger can sign up', async ({ page }) => {
    const email = `rider${Date.now()}@test.com`;
    await page.goto('/signup');
    await page.getByLabel('Full name').fill('Test Rider');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password (min 6 characters)').fill('secret123');
    await page.getByTestId('signup-submit').click();
    await expect(page).toHaveURL(/\/passenger$/);
    await expect(page.getByText('Where to, Test?')).toBeVisible();
  });

  test('a new driver signs up and must wait for approval', async ({ page }) => {
    await page.goto('/signup');
    await page.getByRole('button', { name: 'I want to drive' }).click();
    await page.getByLabel('Full name').fill('New Driver');
    await page.getByLabel('Email').fill(`driver${Date.now()}@test.com`);
    await page.getByLabel('Password (min 6 characters)').fill('secret123');
    await page.getByLabel('Make').fill('Honda');
    await page.getByLabel('Model').fill('City');
    await page.getByLabel('Plate number').fill('LEX-0001');
    await page.getByLabel('Driving license no.').fill('LHR-000');
    await page.getByLabel('CNIC').fill('35202-0000000-0');
    await page.getByTestId('signup-submit').click();
    await expect(page).toHaveURL(/\/driver$/);
    await expect(page.getByTestId('pending-approval')).toBeVisible();
    await expect(page.getByTestId('online-toggle')).toBeDisabled();
  });
});
