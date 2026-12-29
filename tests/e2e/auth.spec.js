import { expect, placeCodOrder, registerCustomer, test, uniqueEmail } from './support/fixtures.js';
import { API, PASSWORD } from './support/constants.js';

async function signIn(page, email, password) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('a customer registers, signs out and signs in again', async ({ page }) => {
  const email = uniqueEmail();
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Maria Santos');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /Privacy Policy/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL('/account');

  await page.getByRole('button', { name: 'Sign out' }).click();
  // Not checked: the page it lands on. From an account page the sign-in redirect can win
  // over SignOutButton's own move to the home page.
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Sign in' })).toBeVisible();
  expect((await page.request.get(`${API}/auth/me`)).status()).toBe(401);

  // A protected page asks for a sign-in, then opens.
  await page.goto('/account/orders');
  await expect(page).toHaveURL('/login?redirect=%2Faccount%2Forders');
  await signIn(page, email, PASSWORD);
  await expect(page).toHaveURL('/account/orders');
  await expect(page.getByText('No orders yet')).toBeVisible();
});

test('a wrong password is refused', async ({ page, request }) => {
  const { email } = await registerCustomer(request);
  await page.goto('/login');
  await signIn(page, email, 'not the right password');
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password');
  await expect(page).toHaveURL('/login');
});

test('the admin area is closed to guests and customers', async ({ page }) => {
  await page.goto('/admin/orders');
  await expect(page).toHaveURL('/login?redirect=%2Fadmin%2Forders');

  await registerCustomer(page.request);
  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  // The page only hides it; the API is what refuses.
  expect((await page.request.get(`${API}/admin/orders`)).status()).toBe(403);
});

test('a customer cannot open the order of another customer', async ({ page, request, store }) => {
  await registerCustomer(request);
  const order = await placeCodOrder(request, await store.createProduct());

  await registerCustomer(page.request);
  await page.goto(`/account/orders/${order.orderNumber}`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
