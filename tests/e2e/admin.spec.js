import {
  expect,
  placeCodOrder,
  PNG,
  registerCustomer,
  test,
  uniqueTag,
} from './support/fixtures.js';

test('the admin creates and publishes a product', async ({ adminPage, page, store }) => {
  const category = await store.createCategory();
  const name = `Lamp ${uniqueTag()}`;

  await adminPage.goto('/admin/products/new');
  await adminPage.getByLabel('Name', { exact: true }).fill(name);
  await adminPage.getByRole('checkbox', { name: category.name }).check();
  await adminPage.getByRole('button', { name: 'Create draft' }).click();
  await expect(adminPage.getByRole('heading', { name, level: 1 })).toBeVisible();

  // Not ready yet: publishing explains what is missing.
  await adminPage.getByRole('button', { name: 'Publish' }).click();
  await expect(adminPage.getByText('Before publishing:')).toBeVisible();

  await adminPage.getByLabel('Price for new Default (₱)').fill('1,250.50');
  await adminPage.getByLabel('Opening stock for new Default').fill('7');
  await adminPage.getByRole('button', { name: 'Create variants' }).click();
  await expect(adminPage.getByText('Variants created.')).toBeVisible();

  await adminPage
    .getByLabel('Image file')
    .setInputFiles({ name: 'lamp.png', mimeType: 'image/png', buffer: PNG });
  await adminPage.getByRole('button', { name: 'Upload image' }).click();
  await expect(adminPage.getByText('Image uploaded.')).toBeVisible();

  await adminPage.getByRole('button', { name: 'Publish' }).click();
  await expect(adminPage.getByText('Product is now in the store.')).toBeVisible();

  // A guest can find it.
  await page.goto(`/products?q=${encodeURIComponent(name)}`);
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByText('₱1,250.50').first()).toBeVisible();
  await expect(page.getByText('In stock')).toBeVisible();
});

test('the admin fulfils a cash order and the customer sees it', async ({
  adminPage,
  page,
  store,
}) => {
  await registerCustomer(page.request);
  const order = await placeCodOrder(page.request, await store.createProduct());

  await adminPage.goto(`/admin/orders/${order.orderNumber}`);
  await adminPage.getByRole('button', { name: 'Start processing' }).click();
  await adminPage.getByRole('button', { name: 'Mark packed' }).click();
  await adminPage.getByLabel('Courier (optional)').fill('LBC');
  await adminPage.getByLabel('Tracking number (optional)').fill('LBC-123456');
  await adminPage.getByRole('button', { name: 'Mark shipped' }).click();

  // The cash must match the total (₱250 + ₱150 shipping) exactly.
  await adminPage.getByLabel('Cash collected (₱)').fill('399');
  await adminPage.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(adminPage.getByRole('alert')).toContainText('is due on this order');
  await adminPage.getByLabel('Cash collected (₱)').fill('400');
  await adminPage.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(adminPage.getByText('Order updated: Delivered.')).toBeVisible();

  await page.goto(`/account/orders/${order.orderNumber}`);
  await expect(page.getByText('Cash on delivery · Paid (cash collected)')).toBeVisible();
  await expect(page.getByText('Tracking: LBC · LBC-123456')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Review your items' })).toBeVisible();
});

test('the admin cancels an order with a reason the customer can read', async ({
  adminPage,
  page,
  store,
}) => {
  await registerCustomer(page.request);
  const product = await store.createProduct({ stock: 3 });
  const order = await placeCodOrder(page.request, product);

  await adminPage.goto(`/admin/orders/${order.orderNumber}`);
  await adminPage.getByLabel('Reason (shown to the customer)').fill('Damaged in storage');
  await adminPage.getByRole('button', { name: 'Cancel order' }).click();
  await adminPage.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
  await expect(adminPage.getByText('Order cancelled.')).toBeVisible();
  expect(await store.stockOf(product)).toBe(3);

  await page.goto(`/account/orders/${order.orderNumber}`);
  await expect(page.getByText('Damaged in storage')).toBeVisible();
});
