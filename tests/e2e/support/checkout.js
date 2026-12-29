import { ADDRESS, expect } from './fixtures.js';

/** Puts the product in the cart from its page and opens the checkout. */
export async function addToCartAndCheckOut(page, product, { quantity = 1 } = {}) {
  await page.goto(`/products/${product.slug}`);
  for (let i = 1; i < quantity; i += 1) {
    await page.getByRole('button', { name: 'Increase quantity' }).click();
  }
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByRole('heading', { name: 'Cart', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Checkout' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout', exact: true })).toBeVisible();
}

/** Fills in the address form that a customer without saved addresses gets. */
export async function fillAddress(page) {
  await page.getByLabel('Recipient name').fill(ADDRESS.recipientName);
  await page.getByLabel('Mobile number').fill(ADDRESS.phone);
  await page.getByLabel('House no., street').fill(ADDRESS.line1);
  await page.getByLabel('Barangay').fill(ADDRESS.barangay);
  await page.getByLabel('City or municipality').fill(ADDRESS.city);
  await page.getByLabel('Province').fill(ADDRESS.province);
  await page.getByLabel('Region').fill(ADDRESS.region);
  await page.getByLabel('Postal code').fill(ADDRESS.postalCode);
  await page.getByRole('button', { name: 'Use this address' }).click();
  await expect(page.getByRole('radio', { name: ADDRESS.recipientName })).toBeChecked();
}

export const orderSummary = (page) => page.getByRole('complementary', { name: 'Order summary' });

/** The amount next to a label in the order summary, e.g. "Total". */
export const amount = (page, label) =>
  orderSummary(page)
    .locator('dl > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');

export const placeOrderButton = (page) => page.getByRole('button', { name: /^Place order/ });
