import { test, expect } from '@playwright/test';

// These run against a seeded, offline e2e stack (fake AI, no SimpleFIN network).
// Seed data lives in server/scripts/seed-e2e.ts.

test('Dashboard shows net worth and synced accounts', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Net Worth').first()).toBeVisible();
  await expect(page.getByText('Everyday Checking')).toBeVisible();
  await expect(page.getByText('Brokerage 401k')).toBeVisible();
});

test('Transactions search filters the list', async ({ page }) => {
  await page.goto('/transactions');
  // Seeded descriptions are visible before searching.
  await expect(page.getByText('NETFLIX SUBSCRIPTION')).toBeVisible();
  await expect(page.getByText('WHOLE FOODS MARKET')).toBeVisible();

  await page.getByPlaceholder('Search description, account, amount...').fill('NETFLIX');

  await expect(page.getByText('NETFLIX SUBSCRIPTION')).toBeVisible();
  await expect(page.getByText('WHOLE FOODS MARKET')).toHaveCount(0);
});

test('Property ledger shows rows and cash summary', async ({ page }) => {
  await page.goto('/property');
  await expect(page.getByText('Cash In').first()).toBeVisible();
  await expect(page.getByText('Cash Out').first()).toBeVisible();
  await expect(page.getByText('Tenant Smith')).toBeVisible();
  await expect(page.getByText('Ace Plumbing')).toBeVisible();
});

test('Earnings shows the recurring income breakdown', async ({ page }) => {
  await page.goto('/earnings');
  await expect(page.getByText('ACME CORP PAYROLL').first()).toBeVisible();
});

test('Labels page lists labels and the unlabeled account', async ({ page }) => {
  await page.goto('/labels');
  await expect(page.getByText('Banking').first()).toBeVisible();
  await expect(page.getByText('Retirement').first()).toBeVisible();
  await expect(page.getByText('New Savings')).toBeVisible();
});

test('Assigning the unlabeled account to a label removes it from Unlabeled', async ({
  page,
}) => {
  await page.goto('/labels');
  await expect(page.getByText('Unlabeled Accounts')).toBeVisible();
  // New Savings is the only unlabeled account → one assign dropdown.
  await page.locator('select').first().selectOption({ label: 'Banking' });
  // Once assigned, the Unlabeled Accounts section disappears.
  await expect(page.getByText('Unlabeled Accounts')).toHaveCount(0);
});

test('Analysis page loads its category analysis', async ({ page }) => {
  await page.goto('/analysis');
  // The three analysis tabs render regardless of AI availability.
  await expect(page.getByText(/Categories/i).first()).toBeVisible();
});

test('Balance Sheet shows net worth incl. holdings and can add one', async ({ page }) => {
  await page.goto('/balance-sheet');
  // Net worth = synced 105,000 + house 650,000 − mortgage 420,000 = 335,000.
  await expect(page.getByText('$335,000')).toBeVisible();
  await expect(page.getByText('Family Home')).toBeVisible();
  await expect(page.getByText('Home Mortgage')).toBeVisible();

  // Add a new asset via the form; it should appear.
  await page.getByPlaceholder('Name (e.g. Home)').fill('Emergency Cash');
  await page.getByPlaceholder('Value').fill('15000');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText('Emergency Cash')).toBeVisible();
});
