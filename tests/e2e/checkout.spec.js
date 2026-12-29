import { expect, placeCodOrder, registerCustomer, test, uniqueTag } from './support/fixtures.js';
import { addToCartAndCheckOut, amount, fillAddress, placeOrderButton } from './support/checkout.js';

const ORDER_PLACED = 'Thank you! Your order has been placed.';

test.beforeEach(async ({ page }) => {
  await registerCustomer(page.request);
});

test('buys with cash on delivery @mobile', async ({ page, store }) => {
  const product = await store.createProduct({ stock: 5 });
  await addToCartAndCheckOut(page, product, { quantity: 2 });
  await fillAddress(page);

  // 2 × ₱250 plus the ₱150 shipping fee.
  await expect(amount(page, 'Subtotal')).toHaveText('₱500.00');
  await expect(amount(page, 'Shipping')).toHaveText('₱150.00');
  await expect(amount(page, 'Total')).toHaveText('₱650.00');
  await placeOrderButton(page).click();

  await expect(page.getByText(ORDER_PLACED)).toBeVisible();
  await expect(page.getByText('Cash on delivery · Pay on delivery')).toBeVisible();
  expect(await store.stockOf(product)).toBe(3);

  await page.goto('/account/orders');
  await expect(page.getByRole('listitem').filter({ hasText: product.name })).toContainText(
    '₱650.00',
  );
  await page.goto('/cart');
  await expect(page.getByText('Your cart is empty')).toBeVisible();
});

test('a double click places one order', async ({ page, store }) => {
  const product = await store.createProduct({ stock: 5 });
  await addToCartAndCheckOut(page, product);
  await fillAddress(page);
  await placeOrderButton(page).dblclick();

  await expect(page.getByText(ORDER_PLACED)).toBeVisible();
  expect(await store.stockOf(product)).toBe(4);
});

test('a voucher lowers the total', async ({ page, store }) => {
  const code = `E2E${uniqueTag()}`;
  await store.createVoucher({ code, type: 'fixed', amountCentavos: 5000 });
  await addToCartAndCheckOut(page, await store.createProduct());
  await fillAddress(page);

  await page.getByLabel('Voucher code').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(amount(page, `Voucher ${code}`)).toHaveText('−₱50.00');
  await expect(amount(page, 'Total')).toHaveText('₱350.00');

  await placeOrderButton(page).click();
  await expect(page.getByText(ORDER_PLACED)).toBeVisible();
  await expect(page.getByText(`Voucher ${code}`)).toBeVisible();
});

test('the last unit sold to someone else stops the order', async ({ page, request, store }) => {
  const product = await store.createProduct({ stock: 1 });
  await addToCartAndCheckOut(page, product);
  await fillAddress(page);
  await expect(placeOrderButton(page)).toBeEnabled();

  await registerCustomer(request);
  await placeCodOrder(request, product);

  await placeOrderButton(page).click();
  await expect(page.getByText('Before you can place this order:')).toBeVisible();
  await expect(placeOrderButton(page)).toBeDisabled();
  expect(await store.stockOf(product)).toBe(0);
});

test('cancelling an order returns its stock', async ({ page, store }) => {
  const product = await store.createProduct({ stock: 5 });
  const order = await placeCodOrder(page.request, product, { quantity: 2 });
  expect(await store.stockOf(product)).toBe(3);

  await page.goto(`/account/orders/${order.orderNumber}`);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Reason (optional)').fill('Ordered by mistake');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();

  await expect(page.getByRole('region', { name: 'Status history' })).toContainText('Cancelled');
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  expect(await store.stockOf(product)).toBe(5);
});

test('pays online after a failed attempt @mobile', async ({ page, store }) => {
  await addToCartAndCheckOut(page, await store.createProduct());
  await fillAddress(page);
  await page.getByRole('radio', { name: /GCash \/ Maya/ }).check();
  await page.getByRole('radio', { name: 'GCash', exact: true }).check();
  await placeOrderButton(page).click();

  // The sandbox stands in for the gateway's page. No real payment provider is called.
  await expect(page.getByRole('heading', { name: 'Pay with GCash' })).toBeVisible();
  await expect(page.getByText('₱400.00')).toBeVisible();
  await page.getByRole('button', { name: 'Simulate failed payment' }).click();
  await expect(page.getByText('The payment did not go through.')).toBeVisible();

  await page.getByRole('button', { name: 'Pay now with GCash' }).click();
  await page.getByRole('button', { name: 'Simulate successful payment' }).click();
  await expect(page.getByText('Payment received. Thank you!')).toBeVisible();
  await expect(page.getByText('GCash · Paid')).toBeVisible();
});
