import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const categories = [
  {
    id: 'c1',
    name: 'Clothing',
    slug: 'clothing',
    children: [{ id: 'c2', name: 'Shirts', slug: 'shirts', children: [] }],
  },
];

const card = (overrides) => ({
  id: 'p1',
  slug: 'linen-shirt',
  name: 'Linen Shirt',
  brand: 'Acme',
  image: { id: 'i1', url: '/uploads/a.png', alt: '' },
  priceMinCentavos: 89900,
  priceMaxCentavos: 95000,
  compareAtPriceCentavos: 99900,
  currency: 'PHP',
  ratingAverage: 0,
  ratingCount: 0,
  available: true,
  ...overrides,
});

const list = (items, meta = {}) => [
  200,
  { data: items, meta: { page: 1, limit: 24, total: items.length, totalPages: 1, ...meta } },
];

describe('product listing', () => {
  it('shows product cards with prices, sale and sold-out states', async () => {
    mockSession(null, {
      'GET /categories': [200, { data: categories }],
      'GET /products': list([
        card(),
        card({
          id: 'p2',
          slug: 'mug',
          name: 'Mug',
          brand: null,
          available: false,
          compareAtPriceCentavos: null,
          priceMaxCentavos: 89900,
        }),
      ]),
    });
    renderApp('/products');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'All products' }),
    ).toBeInTheDocument();
    const shirt = (await screen.findByRole('link', { name: 'Linen Shirt' })).closest('article');
    expect(within(shirt).getByText('₱899.00 – ₱950.00')).toBeInTheDocument();
    expect(within(shirt).getByText('₱999.00')).toBeInTheDocument();
    const mug = screen.getByRole('link', { name: 'Mug' }).closest('article');
    expect(within(mug).getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByText('2 products')).toBeInTheDocument();
  });

  it('sends filters from the URL to the API and updates the URL from the controls', async () => {
    const calls = mockSession(null, {
      'GET /categories': [200, { data: categories }],
      'GET /products': list([], { total: 0 }),
    });
    const router = renderApp(
      '/products?q=linen&category=shirts&minPrice=100&sort=price_asc&page=2',
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Results for “linen”' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('No products found')).toBeInTheDocument();
    const apiCall = calls.find((c) => c.key.startsWith('GET /products?'));
    const params = new URLSearchParams(apiCall.key.split('?')[1]);
    expect(Object.fromEntries(params)).toEqual({
      q: 'linen',
      category: 'shirts',
      minPrice: '100',
      sort: 'price_asc',
      page: '2',
      limit: '24',
    });

    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'newest' } });
    expect(router.state.location.search).toBe('?q=linen&category=shirts&minPrice=100&sort=newest');

    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
    expect(router.state.location.search).toBe('?sort=newest');
  });

  it('searches from the header', async () => {
    mockSession(null, { 'GET /categories': [200, { data: [] }], 'GET /products': list([]) });
    const router = renderApp('/');
    const box = screen.getByRole('searchbox', { name: 'Search products' });
    fireEvent.change(box, { target: { value: ' mug ' } });
    fireEvent.submit(box.closest('form'));
    expect(router.state.location.pathname).toBe('/products');
    expect(router.state.location.search).toBe('?q=mug');
  });
});

const product = {
  ...card(),
  description: 'Breathable.\nMachine washable.',
  tags: [],
  images: [
    { id: 'i1', url: '/uploads/a.png', alt: 'Front' },
    { id: 'i2', url: '/uploads/b.png', alt: 'Back' },
  ],
  options: [
    { name: 'Color', values: ['White', 'Black'] },
    { name: 'Size', values: ['S', 'M'] },
  ],
  categories: [{ id: 'c2', name: 'Shirts', slug: 'shirts' }],
  variants: [
    {
      id: 'v1',
      sku: 'W-S',
      optionValues: [
        { name: 'Color', value: 'White' },
        { name: 'Size', value: 'S' },
      ],
      priceCentavos: 89900,
      compareAtPriceCentavos: 99900,
      currency: 'PHP',
      available: true,
      lowStock: true,
    },
    {
      id: 'v2',
      sku: 'W-M',
      optionValues: [
        { name: 'Color', value: 'White' },
        { name: 'Size', value: 'M' },
      ],
      priceCentavos: 95000,
      compareAtPriceCentavos: null,
      currency: 'PHP',
      available: false,
      lowStock: false,
    },
    {
      id: 'v3',
      sku: 'B-S',
      optionValues: [
        { name: 'Color', value: 'Black' },
        { name: 'Size', value: 'S' },
      ],
      priceCentavos: 89900,
      compareAtPriceCentavos: null,
      currency: 'PHP',
      available: true,
      lowStock: false,
    },
  ],
};

describe('product detail', () => {
  it('shows the selected variant price and availability and disables missing combinations', async () => {
    mockSession(null, { 'GET /products/linen-shirt': [200, { data: product }] });
    renderApp('/products/linen-shirt');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Linen Shirt' }),
    ).toBeInTheDocument();
    expect(screen.getByText('₱899.00')).toBeInTheDocument();
    expect(screen.getByText('Only a few left')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'S' })).toHaveAttribute('aria-pressed', 'true');

    // M exists in White but is sold out.
    fireEvent.click(screen.getByRole('button', { name: /^M.*sold out/ }));
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByText('₱950.00')).toBeInTheDocument();

    // Black has no M, so choosing Black moves to Black / S.
    expect(screen.getByRole('button', { name: /^Black.*not available/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'S' }));
    fireEvent.click(screen.getByRole('button', { name: 'Black' }));
    expect(screen.getByRole('button', { name: /^M.*not available/ })).toBeDisabled();
    expect(screen.getByText('In stock')).toBeInTheDocument();

    // Guests are sent to sign in and brought back here.
    expect(screen.getByRole('link', { name: 'Sign in to add to cart' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fproducts%2Flinen-shirt',
    );
    expect(screen.getByRole('link', { name: 'Shirts' })).toHaveAttribute(
      'href',
      '/products?category=shirts',
    );
  });

  it('offers a retry when the product cannot be loaded', async () => {
    let fail = true;
    mockSession(null, {
      'GET /products/linen-shirt': () =>
        fail
          ? [500, { error: { code: 'INTERNAL', message: 'Something went wrong.' } }]
          : [200, { data: product }],
    });
    renderApp('/products/linen-shirt');
    expect(screen.getByText('Loading product…')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Linen Shirt' }),
    ).toBeInTheDocument();
  });

  it('shows the not-found page for unknown products', async () => {
    mockSession(null);
    renderApp('/products/nope');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });
});
