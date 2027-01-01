import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { ADMIN, PASSWORD } from './support/constants.js';
import { expect, registerCustomer, test } from './support/fixtures.js';

// A restore replaces the data of every other test, so this file runs in its own project after
// them (see playwright.config.js).
test('the admin downloads a backup and restores it', async ({ adminPage, page, store }) => {
  test.setTimeout(120_000);
  const product = await store.createProduct({ stock: 7 });
  const customer = await registerCustomer(page.request);
  await page.goto('/account');
  await expect(page.getByRole('link', { name: 'Addresses' }).first()).toBeVisible();

  await adminPage.goto('/admin');
  await adminPage.getByRole('link', { name: 'Backup', exact: true }).click();
  await adminPage.getByRole('textbox', { name: 'Your password' }).fill('wrong password');
  await adminPage.getByRole('button', { name: 'Download a backup' }).click();
  await expect(adminPage.getByText('Your password is incorrect')).toBeVisible();

  await adminPage.getByRole('textbox', { name: 'Your password' }).fill(PASSWORD);
  const downloading = adminPage.waitForEvent('download');
  await adminPage.getByRole('button', { name: 'Download a backup' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(
    /^ecommerce-store-\d{4}-\d\d-\d\d-\d{4}\.jsonl\.gz$/,
  );
  const backup = await download.path();
  const text = gunzipSync(await readFile(backup)).toString('utf8');
  expect(text).toContain(customer.email);
  // The audit log names admins, but no admin account is in the file.
  const accounts = text.split('\n').filter((line) => line.startsWith('["users"'));
  expect(accounts.join()).not.toContain(ADMIN.email);

  // Something changes after the backup.
  const late = await store.createProduct();
  expect(await store.stockOf(product)).toBe(7);

  await adminPage.getByLabel(/^Backup file/).setInputFiles({
    name: 'backup.jsonl.gz',
    mimeType: 'application/gzip',
    buffer: await readFile(backup),
  });
  await expect(adminPage.getByRole('rowheader', { name: 'Products', exact: true })).toBeVisible();
  const restoreButton = adminPage.getByRole('button', { name: 'Restore…' });
  await expect(restoreButton).toBeDisabled();

  await adminPage.getByRole('textbox', { name: 'Your password' }).last().fill(PASSWORD);
  const wayBack = adminPage.waitForEvent('download');
  await adminPage.getByRole('button', { name: 'Download the way back' }).click();
  await wayBack;
  await restoreButton.click();

  const dialog = adminPage.getByRole('dialog');
  await dialog.getByLabel('Type RESTORE to confirm').fill('RESTORE');
  await dialog.getByRole('textbox', { name: 'Your password' }).fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Restore the backup' }).click();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await adminPage.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(adminPage.getByRole('heading', { name: 'Restore completed' })).toBeVisible({
    timeout: 60_000,
  });

  // The admin is still signed in; the later product is gone and the earlier one is back.
  await adminPage.getByRole('button', { name: 'Reload the store' }).click();
  await expect(adminPage.getByText('Last restore')).toBeVisible();
  expect(await store.stockOf(product)).toBe(7);
  await expect(store.stockOf(late)).rejects.toThrow('404');

  // The customer's open page reloads by itself at the next request, signed out.
  await page.getByRole('link', { name: 'Addresses' }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email').fill(customer.email);
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(customer.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
});
