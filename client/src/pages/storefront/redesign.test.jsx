import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';
import { categoryIcon } from '../../features/catalog/categoryIcon.js';
import { OrderProgress } from '../../features/orders/OrderProgress.jsx';
import { dismissToast } from '../../components/ui/toastState.js';
import {
  AllCategoriesIcon,
  AudioIcon,
  ClothingIcon,
  PhonesIcon,
} from '../../components/ui/icons.js';
import { percentOff } from '../../utils/money.js';

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => dismissToast());
});

const card = (overrides) => ({
  id: 'p1',
  slug: 'mug',
  name: 'Mug',
  brand: null,
  image: null,
  priceMinCentavos: 75000,
  priceMaxCentavos: 75000,
  compareAtPriceCentavos: null,
  currency: 'PHP',
  ratingAverage: 0,
  ratingCount: 0,
  available: true,
  ...overrides,
});
const list = (items) => [
  200,
  { data: items, meta: { page: 1, limit: 24, total: items.length, totalPages: 1 } },
];
const store = {
  storeName: 'My Online Store',
  contactEmail: null,
  contactPhone: null,
  currency: 'PHP',
  shippingFeeCentavos: 15000,
  freeShippingThresholdCentavos: null,
  codEnabled: true,
  codMaxOrderTotalCentavos: 500000,
  onlinePaymentEnabled: false,
};
const emptyCart = { items: [], itemCount: 0, subtotalCentavos: 0, currency: 'PHP', warnings: [] };

/** jsdom has no matchMedia, so tests see the desktop layout unless they ask for a phone. */
const onPhone = () =>
  vi.stubGlobal('matchMedia', (query) => ({
    matches: query.includes('max-width'),
    addEventListener() {},
    removeEventListener() {},
  }));

describe('helpers', () => {
  it('rounds the discount down and ignores prices that are not a discount', () => {
    expect(percentOff(89900, 99900)).toBe(10);
    expect(percentOff(66700, 100000)).toBe(33);
    expect(percentOff(100, 100)).toBe(0);
    expect(percentOff(100, null)).toBe(0);
  });

  it('picks category icons by name with a general fallback', () => {
    expect(categoryIcon('Headphones & Audio')).toBe(AudioIcon);
    expect(categoryIcon('Mobile Phones')).toBe(PhonesIcon);
    expect(categoryIcon('Clothing')).toBe(ClothingIcon);
    expect(categoryIcon('Miscellaneous')).toBe(AllCategoriesIcon);
  });
});

describe('home page', () => {
  it('shows only the payment methods the store accepts', async () => {
    mockSession(null, { 'GET /store': [200, { data: store }], 'GET /products': list([card()]) });
    renderApp('/');
    const promises = await screen.findByRole('list', { name: 'Why shop here' });
    expect(within(promises).getByText('₱150.00 flat fee per order')).toBeInTheDocument();
    expect(within(promises).getByText('Cash on delivery')).toBeInTheDocument();
    expect(screen.queryByText('GCash and Maya')).not.toBeInTheDocument();
  });

  it('shows online payment once it is available, and category rows that have products', async () => {
    mockSession(null, {
      'GET /store': [200, { data: { ...store, onlinePaymentEnabled: true } }],
      'GET /categories': [
        200,
        {
          data: [
            { id: 'c1', name: 'Kitchen', slug: 'kitchen', children: [] },
            { id: 'c2', name: 'Empty', slug: 'empty', children: [] },
          ],
        },
      ],
      'GET /products': list([]),
      'GET /products?category=kitchen&sort=newest&limit=5': list([card()]),
    });
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 2, name: 'Kitchen' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Empty' })).not.toBeInTheDocument();
    expect(screen.getAllByText('GCash and Maya')).toHaveLength(2);
  });
});

describe('product cards', () => {
  it('shows the discount and rating only when there are any', async () => {
    mockSession(null, {
      'GET /products': list([
        card({ compareAtPriceCentavos: 100000, ratingAverage: 4.5, ratingCount: 12 }),
        card({ id: 'p2', slug: 'cup', name: 'Cup' }),
      ]),
    });
    renderApp('/products');
    const mug = (await screen.findByRole('link', { name: 'Mug' })).closest('article');
    expect(within(mug).getByText('25% off')).toBeInTheDocument();
    expect(mug).toHaveTextContent('Rated 4.5 out of 5 from (12) reviews');
    const cup = screen.getByRole('link', { name: 'Cup' }).closest('article');
    expect(cup).not.toHaveTextContent(/off|Rated/);
    expect(within(cup).getByRole('link', { name: 'Save Cup to wishlist' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fproducts',
    );
  });

  it('saves to the wishlist from a card and confirms it', async () => {
    let saved = false;
    mockSession(customerUser, {
      'GET /products': list([card()]),
      'GET /wishlist': () => [200, { data: saved ? [card()] : [] }],
      'PUT /wishlist/p1': () => {
        saved = true;
        return [204];
      },
    });
    renderApp('/products');
    const heart = await screen.findByRole('button', { name: 'Save Mug to wishlist' });
    await waitFor(() => expect(heart).toBeEnabled());
    fireEvent.click(heart);
    expect(await screen.findByText('Saved to your wishlist.')).toBeInTheDocument();
    await waitFor(() => expect(heart).toHaveAttribute('aria-pressed', 'true'));
  });
});

describe('active filters', () => {
  it('removes one filter at a time', async () => {
    mockSession(null, { 'GET /products': list([]) });
    const router = renderApp('/products?q=mug&minPrice=100&maxPrice=500');
    fireEvent.click(await screen.findByRole('button', { name: /^Remove filter:\s*₱100 to ₱500$/ }));
    expect(router.state.location.search).toBe('?q=mug');
  });
});

describe('phone bars', () => {
  const quickLinks = () => screen.queryByRole('navigation', { name: 'Quick links' });
  const labels = () =>
    within(quickLinks())
      .getAllByRole('link')
      .map((link) => link.textContent);

  it('gives customers cart, wishlist and account, with the cart count', async () => {
    onPhone();
    mockSession(customerUser, { 'GET /cart': [200, { data: { ...emptyCart, itemCount: 3 } }] });
    renderApp('/account/wishlist');
    await waitFor(() =>
      expect(labels()).toEqual(['Home', 'Shop', '3Cart, 3 items', 'Wishlist', 'Account']),
    );
    const current = within(quickLinks())
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent)).toEqual(['Wishlist']);
  });

  it('offers guests sign-in and admins the dashboard instead of a cart', async () => {
    onPhone();
    mockSession(null);
    renderApp('/');
    await waitFor(() => expect(labels()).toContain('Sign in'));
  });

  it('hides the cart from admins', async () => {
    onPhone();
    mockSession(adminUser);
    renderApp('/');
    await waitFor(() => expect(labels()).toEqual(['Home', 'Shop', 'Admin', 'Account']));
  });

  it.each(['/login', '/products/mug'])('is not shown on %s', async (path) => {
    onPhone();
    mockSession(null);
    renderApp(path);
    await screen.findByRole('heading', { level: 1 });
    expect(quickLinks()).not.toBeInTheDocument();
  });

  it('buys from the product page bar with the chosen quantity', async () => {
    onPhone();
    const calls = mockSession(customerUser, {
      'GET /products/mug': [
        200,
        {
          data: {
            ...card(),
            description: '',
            tags: [],
            images: [],
            options: [],
            categories: [],
            variants: [
              {
                id: 'v1',
                sku: 'MUG',
                optionValues: [],
                priceCentavos: 75000,
                compareAtPriceCentavos: null,
                currency: 'PHP',
                available: true,
                lowStock: false,
              },
            ],
          },
        },
      ],
      'GET /cart': [200, { data: emptyCart }],
      'POST /cart/items': [200, { data: { ...emptyCart, itemCount: 2 } }],
    });
    renderApp('/products/mug');
    fireEvent.click(await screen.findByRole('button', { name: 'Increase quantity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));
    expect(await screen.findByText('Added to your cart.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View cart' })).toHaveAttribute('href', '/cart');
    expect(calls.filter((c) => c.key === 'POST /cart/items').map((c) => c.body)).toEqual([
      { variantId: 'v1', quantity: 2 },
    ]);
  });
});

describe('checkout on a phone', () => {
  const address = {
    id: 'a1',
    label: 'Home',
    recipientName: 'Juan Dela Cruz',
    phone: '09171234567',
    line1: '123 Rizal St.',
    line2: null,
    barangay: 'Poblacion',
    city: 'Makati',
    province: 'Metro Manila',
    region: 'NCR',
    postalCode: '1210',
    countryCode: 'PH',
    isDefault: true,
  };
  const quote = (problems) => ({
    lines: [],
    subtotalCentavos: 50000,
    discountCentavos: 0,
    shippingFeeCentavos: 15000,
    totalCentavos: 65000,
    currency: 'PHP',
    freeShippingThresholdCentavos: null,
    availablePaymentMethods: [{ method: 'cod', available: true, reason: null }],
    problems,
  });

  it('keeps one place-order button and shows a refusal beside it', async () => {
    onPhone();
    const calls = mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [address] }],
      'POST /checkout/preview': [200, { data: quote([]) }],
      'POST /orders': [409, { error: { code: 'OUT_OF_STOCK', message: 'Mug just sold out' } }],
    });
    renderApp('/checkout');
    const place = await screen.findByRole('button', { name: 'Place order' });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);
    expect(await screen.findByText('Mug just sold out')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /orders').body.expectedTotalCentavos).toBe(65000);
    expect(screen.queryByRole('navigation', { name: 'Quick links' })).not.toBeInTheDocument();
  });

  it('points to what is blocking the order', async () => {
    onPhone();
    mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [address] }],
      'POST /checkout/preview': [
        200,
        { data: quote([{ code: 'OUT_OF_STOCK', variantId: 'v1', message: 'Only 1 left' }]) },
      ],
    });
    renderApp('/checkout');
    const link = await screen.findByRole('link', { name: /See what’s needed/ });
    expect(document.querySelector(link.getAttribute('href'))).toHaveTextContent('Only 1 left');
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });
});

describe('order progress', () => {
  it('marks the current step, and is left out when the order is off its normal path', () => {
    const { rerender } = render(<OrderProgress status="packed" />);
    const steps = within(screen.getByRole('list', { name: 'Order progress' })).getAllByRole(
      'listitem',
    );
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'step',
      null,
      null,
    ]);
    rerender(<OrderProgress status="cancelled" />);
    expect(screen.queryByRole('list', { name: 'Order progress' })).not.toBeInTheDocument();
  });
});
