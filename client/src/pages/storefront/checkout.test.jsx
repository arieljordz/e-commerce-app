import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const address = (overrides) => ({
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
  ...overrides,
});

const quote = (overrides) => ({
  lines: [
    {
      variantId: 'v1',
      productId: 'p1',
      productName: 'Mug',
      sku: 'MUG-W',
      variantLabel: 'White',
      selectedOptions: [],
      imageUrl: null,
      unitPriceCentavos: 25000,
      quantity: 2,
      lineTotalCentavos: 50000,
    },
  ],
  subtotalCentavos: 50000,
  discountCentavos: 0,
  shippingFeeCentavos: 15000,
  totalCentavos: 65000,
  currency: 'PHP',
  freeShippingThresholdCentavos: null,
  availablePaymentMethods: [
    { method: 'cod', available: true, reason: null },
    { method: 'online', available: false, reason: 'Online payment is not available yet' },
  ],
  problems: [],
  ...overrides,
});

const order = (overrides) => ({
  orderNumber: 'ORD-261201-ABC123',
  status: 'placed',
  paymentStatus: 'unpaid',
  paymentMethod: 'cod',
  paymentChannel: null,
  items: [
    {
      productId: 'p1',
      variantId: 'v1',
      sku: 'MUG-W',
      productName: 'Mug',
      variantLabel: 'White',
      selectedOptions: [],
      imageUrl: null,
      unitPriceCentavos: 25000,
      compareAtPriceCentavos: null,
      quantity: 2,
      lineTotalCentavos: 50000,
    },
  ],
  currency: 'PHP',
  subtotalCentavos: 50000,
  discountCentavos: 0,
  shippingFeeCentavos: 15000,
  totalCentavos: 65000,
  shippingAddress: address(),
  customerNote: null,
  shipment: null,
  cancellation: null,
  timeline: [
    {
      status: 'placed',
      paymentStatus: 'unpaid',
      at: '2026-12-01T02:00:00.000Z',
      by: 'customer',
      note: null,
    },
  ],
  canCancel: true,
  placedAt: '2026-12-01T02:00:00.000Z',
  ...overrides,
});

describe('checkout', () => {
  it('previews with the default address and places a COD order once', async () => {
    const calls = mockSession(customerUser, {
      'GET /me/addresses': [
        200,
        { data: [address({ id: 'a0', isDefault: false, label: 'Office' }), address()] },
      ],
      'POST /checkout/preview': [200, { data: quote() }],
      'POST /orders': [201, { data: { order: order() } }],
      'GET /orders/ORD-261201-ABC123': [200, { data: order() }],
    });
    const router = renderApp('/checkout');

    const summary = await screen.findByRole('complementary', { name: 'Order summary' });
    expect(await within(summary).findByText('₱650.00')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Home/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /GCash/ })).toBeDisabled();
    expect(calls.find((c) => c.key === 'POST /checkout/preview').body).toEqual({
      addressId: 'a1',
      paymentMethod: 'cod',
    });

    fireEvent.change(screen.getByLabelText('Note for the store (optional)'), {
      target: { value: 'Gate code 42' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Place order · ₱650.00' }));

    expect(await screen.findByText(/Your order has been placed/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account/orders/ORD-261201-ABC123');
    const placed = calls.filter((c) => c.key === 'POST /orders');
    expect(placed).toHaveLength(1);
    expect(placed[0].body).toEqual({
      addressId: 'a1',
      paymentMethod: 'cod',
      customerNote: 'Gate code 42',
      expectedTotalCentavos: 65000,
    });
    expect(placed[0].headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('blocks the order while there are problems and explains the COD limit', async () => {
    mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [address()] }],
      'POST /checkout/preview': [
        200,
        {
          data: quote({
            availablePaymentMethods: [
              {
                method: 'cod',
                available: false,
                code: 'COD_LIMIT_EXCEEDED',
                reason: 'x',
                limitCentavos: 500000,
              },
              { method: 'online', available: false, reason: 'Online payment is not available yet' },
            ],
            problems: [
              { code: 'OUT_OF_STOCK', variantId: 'v1', message: 'Only 1 of Mug (MUG-W) left' },
            ],
          }),
        },
      ],
    });
    renderApp('/checkout');
    expect(await screen.findByText('Only 1 of Mug (MUG-W) left')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review your cart' })).toHaveAttribute('href', '/cart');
    expect(screen.getByText('Not available for orders above ₱5,000.00.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Place order/ })).toBeDisabled();
  });

  it('asks for an address first when none is saved', async () => {
    let saved = [];
    const calls = mockSession(customerUser, {
      'GET /me/addresses': () => [200, { data: saved }],
      'POST /me/addresses': (body) => {
        saved = [address({ ...body, id: 'a9', label: null, line2: null })];
        return [201, { data: saved[0] }];
      },
      'POST /checkout/preview': [200, { data: quote() }],
    });
    renderApp('/checkout');

    const fill = (label, value) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await screen.findByLabelText('Recipient name');
    fill('Recipient name', 'Ana Santos');
    fill('Mobile number', '09181234567');
    fill('House no., street', '9 Mabini St.');
    fill('Barangay', 'San Roque');
    fill('City or municipality', 'Quezon City');
    fill('Province', 'Metro Manila');
    fill('Region', 'NCR');
    fill('Postal code', '1100');
    fireEvent.click(screen.getByRole('button', { name: 'Use this address' }));

    expect(await screen.findByRole('radio', { name: /Ana Santos/ })).toBeChecked();
    expect(calls.find((c) => c.key === 'POST /me/addresses').body).toMatchObject({
      recipientName: 'Ana Santos',
      postalCode: '1100',
      line2: '',
    });
    const lastPreview = calls.filter((c) => c.key === 'POST /checkout/preview').at(-1);
    expect(lastPreview.body.addressId).toBe('a9');
  });

  it('shows a fresh total when the server refuses a changed price', async () => {
    let total = 65000;
    mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [address()] }],
      'POST /checkout/preview': () => [200, { data: quote({ totalCentavos: total }) }],
      'POST /orders': () => {
        total = 70000;
        return [
          409,
          {
            error: {
              code: 'PRICE_CHANGED',
              message:
                'Your order total changed. Review the updated total and place the order again.',
            },
          },
        ];
      },
    });
    renderApp('/checkout');
    fireEvent.click(await screen.findByRole('button', { name: 'Place order · ₱650.00' }));
    expect(await screen.findByText(/Your order total changed/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Place order · ₱700.00' })).toBeEnabled();
  });

  it('is not offered to admins', async () => {
    mockSession(adminUser);
    renderApp('/checkout');
    expect(await screen.findByText('Use a customer account to place orders.')).toBeInTheDocument();
  });
});

describe('cart to checkout', () => {
  it('links to checkout only when every line can be bought', async () => {
    const line = {
      variantId: 'v1',
      productId: 'p1',
      productName: 'Mug',
      productSlug: 'mug',
      image: null,
      sku: 'MUG-W',
      optionValues: [],
      unitPriceCentavos: 25000,
      compareAtPriceCentavos: null,
      quantity: 1,
      maxQuantity: 5,
      lowStock: false,
      lineTotalCentavos: 25000,
      status: 'ok',
    };
    mockSession(customerUser, {
      'GET /cart': [
        200,
        {
          data: {
            items: [line],
            itemCount: 1,
            subtotalCentavos: 25000,
            currency: 'PHP',
            warnings: [],
          },
        },
      ],
    });
    renderApp('/cart');
    expect(await screen.findByRole('link', { name: 'Checkout' })).toHaveAttribute(
      'href',
      '/checkout',
    );
  });
});

describe('orders', () => {
  it('lists orders and shows the detail with its timeline', async () => {
    mockSession(customerUser, {
      'GET /orders': [
        200,
        {
          data: [
            {
              orderNumber: 'ORD-261201-ABC123',
              status: 'placed',
              paymentStatus: 'unpaid',
              paymentMethod: 'cod',
              totalCentavos: 65000,
              currency: 'PHP',
              itemCount: 2,
              firstItem: { productName: 'Mug', imageUrl: null },
              lineCount: 2,
              placedAt: '2026-12-01T02:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        },
      ],
      'GET /orders/ORD-261201-ABC123': [200, { data: order() }],
    });
    const router = renderApp('/account/orders');
    expect(await screen.findByText('Mug and 1 more')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'ORD-261201-ABC123' }));
    expect(router.state.location.pathname).toBe('/account/orders/ORD-261201-ABC123');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order ORD-261201-ABC123' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Cash on delivery · Pay on delivery')).toBeInTheDocument();
    const history = screen.getByRole('heading', { name: 'Status history' }).closest('section');
    expect(within(history).getByText('Order placed')).toBeInTheDocument();
    expect(within(history).getByText(/You$/)).toBeInTheDocument();
  });

  it('cancels an order with an optional reason', async () => {
    const calls = mockSession(customerUser, {
      'GET /orders/ORD-261201-ABC123': [200, { data: order() }],
      'POST /orders/ORD-261201-ABC123/cancel': [
        200,
        {
          data: order({
            status: 'cancelled',
            canCancel: false,
            timeline: [
              ...order().timeline,
              {
                status: 'cancelled',
                paymentStatus: 'unpaid',
                at: '2026-12-01T03:00:00.000Z',
                by: 'customer',
                note: 'Wrong size',
              },
            ],
          }),
        },
      ],
    });
    renderApp('/account/orders/ORD-261201-ABC123');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel order' }));
    fireEvent.change(screen.getByLabelText('Reason (optional)'), {
      target: { value: 'Wrong size' },
    });
    const dialog = screen.getByRole('dialog', { name: 'Cancel order ORD-261201-ABC123?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(await screen.findByText('Wrong size')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
    expect(calls.find((c) => c.key.endsWith('/cancel')).body).toEqual({ reason: 'Wrong size' });
  });

  it('offers a retry when an order cannot be loaded', async () => {
    let fail = true;
    mockSession(customerUser, {
      'GET /orders/ORD-261201-ABC123': () =>
        fail
          ? [500, { error: { code: 'INTERNAL', message: 'Something went wrong.' } }]
          : [200, { data: order() }],
    });
    renderApp('/account/orders/ORD-261201-ABC123');
    expect(await screen.findByText('Something went wrong.')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order ORD-261201-ABC123' }),
    ).toBeInTheDocument();
  });

  it('shows the not-found page for an unknown order', async () => {
    mockSession(customerUser);
    renderApp('/account/orders/ORD-261201-ZZZZZZ');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });
});
