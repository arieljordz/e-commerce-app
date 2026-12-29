import { expect, registerCustomer, test, uniqueTag } from './support/fixtures.js';

test('a guest searches, opens a product and must sign in to buy @mobile', async ({
  page,
  store,
}) => {
  const product = await store.createProduct();
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Search products' });
  await search.fill(product.name);
  await search.press('Enter');

  await expect(page.getByRole('heading', { name: `Results for “${product.name}”` })).toBeVisible();
  await page.getByRole('link', { name: product.name, exact: true }).click();

  await expect(page.getByRole('heading', { name: product.name, level: 1 })).toBeVisible();
  await expect(page.getByText('₱250.00').first()).toBeVisible();
  await expect(page.getByText('In stock')).toBeVisible();

  await page.getByRole('link', { name: /^Sign in to (buy|add to cart)$/ }).click();
  await expect(page).toHaveURL(
    `/login?redirect=${encodeURIComponent(`/products/${product.slug}`)}`,
  );
});

test('products can be filtered by category and price, and sorted', async ({ page, store }) => {
  const category = await store.createCategory();
  const tag = uniqueTag();
  for (const [name, priceCentavos] of [
    ['Plate', 30000],
    ['Spoon', 10000],
    ['Kettle', 90000],
  ]) {
    await store.createProduct({ name: `${name} ${tag}`, categoryId: category.id, priceCentavos });
  }

  await page.goto('/products');
  await page.getByRole('button', { name: category.name }).click();
  await expect(page.getByText('3 products')).toBeVisible();

  const names = page.getByRole('region', { name: 'Products' }).getByRole('heading', { level: 3 });
  await page.getByLabel('Sort by').selectOption('Price: low to high');
  await expect(names).toHaveText([`Spoon ${tag}`, `Plate ${tag}`, `Kettle ${tag}`]);

  await page.getByLabel('Maximum price in pesos').fill('500');
  await page.getByRole('button', { name: 'Apply price' }).click();
  await expect(names).toHaveText([`Spoon ${tag}`, `Plate ${tag}`]);

  // Filters live in the address, so a reload keeps them.
  await page.reload();
  await expect(names).toHaveText([`Spoon ${tag}`, `Plate ${tag}`]);
});

test('a sold-out variant cannot be added to the cart', async ({ page, store }) => {
  const product = await store.createProduct({
    name: `Shirt ${uniqueTag()}`,
    options: [{ name: 'Size', values: ['S', 'M'] }],
    variants: [
      {
        optionValues: [{ name: 'Size', value: 'S' }],
        priceCentavos: 49900,
        initialStock: 10,
      },
      { optionValues: [{ name: 'Size', value: 'M' }], priceCentavos: 59900, initialStock: 0 },
    ],
  });

  await registerCustomer(page.request);
  await page.goto(`/products/${product.slug}`);
  await page.getByRole('button', { name: 'S', exact: true }).click();
  await expect(page.getByText('₱499.00').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeEnabled();

  await page.getByRole('button', { name: 'M (sold out)' }).click();
  await expect(page.getByText('₱599.00').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sold out', exact: true })).toBeDisabled();
});

test('drafts and unknown addresses show "Page not found"', async ({ page, store }) => {
  const draft = await store.createProduct({ publish: false });
  for (const path of [`/products/${draft.slug}`, '/no-such-page']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  }
});
