import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const line = (overrides) => ({
  variantId: 'v1',
  productId: 'p1',
  productName: 'Linen Shirt',
  productSlug: 'linen-shirt',
  image: null,
  sku: 'W-S',
  optionValues: [{ name: 'Size', value: 'S' }],
  unitPriceCentavos: 89900,
  compareAtPriceCentavos: null,
  quantity: 2,
  maxQuantity: 5,
  lowStock: false,
  lineTotalCentavos: 179800,
  status: 'ok',
  ...overrides,
});

const cart = (items, warnings = []) => ({
  items,
  itemCount: items.filter((i) => i.status === 'ok').reduce((n, i) => n + i.quantity, 0),
  subtotalCentavos: items
    .filter((i) => i.status === 'ok')
    .reduce((n, i) => n + i.lineTotalCentavos, 0),
  currency: 'PHP',
  warnings,
});

const product = {
  id: 'p1',
  slug: 'linen-shirt',
  name: 'Linen Shirt',
  brand: null,
  description: '',
  tags: [],
  images: [],
  options: [],
  categories: [],
  priceMinCentavos: 89900,
  priceMaxCentavos: 89900,
  currency: 'PHP',
  variants: [
    {
      id: 'v1',
      sku: 'W-S',
      optionValues: [],
      priceCentavos: 89900,
      compareAtPriceCentavos: null,
      currency: 'PHP',
      available: true,
      lowStock: false,
    },
  ],
};

describe('cart page', () => {
  it('shows server-priced lines, refresh warnings and blocked lines', async () => {
    mockSession(customerUser, {
      'GET /cart': [
        200,
        {
          data: cart(
            [
              line(),
              line({
                variantId: 'v2',
                productName: 'Mug',
                productSlug: null,
                sku: 'MUG',
                optionValues: [],
                status: 'unavailable',
                lineTotalCentavos: 0,
              }),
            ],
            [
              {
                code: 'PRICE_CHANGED',
                variantId: 'v1',
                message: 'The price of Linen Shirt changed.',
                previousPriceCentavos: 79900,
                priceCentavos: 89900,
              },
            ],
          ),
        },
      ],
    });
    renderApp('/cart');

    expect(await screen.findByRole('link', { name: 'Linen Shirt' })).toBeInTheDocument();
    expect(
      screen.getByText(/The price of Linen Shirt changed\. \(was ₱799\.00, now ₱899\.00\)/),
    ).toBeInTheDocument();
    expect(screen.getByText('No longer available — remove it to continue')).toBeInTheDocument();
    const summary = screen.getByRole('complementary', { name: 'Order summary' });
    expect(within(summary).getByText('Subtotal (2 items)')).toBeInTheDocument();
    expect(within(summary).getAllByText('₱1,798.00')).toHaveLength(1);
    expect(within(summary).getByRole('button', { name: 'Checkout' })).toBeDisabled();
  });

  it('changes quantity and removes lines through the API', async () => {
    const calls = mockSession(customerUser, {
      'GET /cart': [200, { data: cart([line()]) }],
      'PATCH /cart/items/v1': (body) => [
        200,
        {
          data: cart([line({ quantity: body.quantity, lineTotalCentavos: 89900 * body.quantity })]),
        },
      ],
      'DELETE /cart/items/v1': [200, { data: cart([]) }],
    });
    renderApp('/cart');

    fireEvent.click(await screen.findByRole('button', { name: 'Increase quantity' }));
    expect(await screen.findByText('Subtotal (3 items)')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'PATCH /cart/items/v1').body).toEqual({ quantity: 3 });

    fireEvent.click(screen.getByRole('button', { name: /^Remove\s*Linen Shirt$/ }));
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  });

  it('sends guests to sign in and tells admins to use a customer account', async () => {
    mockSession(null);
    const router = renderApp('/cart');
    await screen.findByRole('heading', { level: 1, name: /sign in/i });
    expect(router.state.location.pathname).toBe('/login');

    vi.unstubAllGlobals();
    mockSession(adminUser);
    renderApp('/cart');
    expect(await screen.findByText(/signed in as an admin/)).toBeInTheDocument();
  });
});

describe('add to cart and wishlist on the product page', () => {
  it('adds the selected variant and toggles the wishlist', async () => {
    let saved = false;
    const calls = mockSession(customerUser, {
      'GET /products/linen-shirt': [200, { data: product }],
      'GET /cart': [200, { data: cart([]) }],
      'POST /cart/items': [
        200,
        {
          data: {
            ...cart([line({ quantity: 2 })]),
            warnings: [],
          },
        },
      ],
      'GET /wishlist': () => [200, { data: saved ? [{ ...product, id: 'p1' }] : [] }],
      'PUT /wishlist/p1': () => {
        saved = true;
        return [204];
      },
    });
    renderApp('/products/linen-shirt');

    fireEvent.click(await screen.findByRole('button', { name: 'Increase quantity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));
    expect(await screen.findByText('Added to your cart.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /cart/items').body).toEqual({
      variantId: 'v1',
      quantity: 2,
    });
    expect(screen.getByRole('link', { name: /Cart.*2/ })).toBeInTheDocument();

    const wish = await screen.findByRole('button', { name: /Save to wishlist/ });
    expect(wish).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(wish);
    expect(await screen.findByRole('button', { name: /Saved to wishlist/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows the API error when stock ran out', async () => {
    mockSession(customerUser, {
      'GET /products/linen-shirt': [200, { data: product }],
      'GET /cart': [200, { data: cart([]) }],
      'GET /wishlist': [200, { data: [] }],
      'POST /cart/items': [
        409,
        { error: { code: 'OUT_OF_STOCK', message: 'This item is out of stock.' } },
      ],
    });
    renderApp('/products/linen-shirt');
    fireEvent.click(await screen.findByRole('button', { name: 'Add to cart' }));
    expect(await screen.findByText('This item is out of stock.')).toBeInTheDocument();
  });
});
