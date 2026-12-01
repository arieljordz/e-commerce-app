import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const N = 'ORD-261201-ABC123';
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

const quote = (body) => {
  const valid = body?.voucherCode === 'TENOFF';
  const discount = valid ? 5000 : 0;
  return {
    lines: [
      {
        variantId: 'v1',
        productId: 'p1',
        productName: 'Mug',
        sku: 'MUG-W',
        variantLabel: null,
        selectedOptions: [],
        imageUrl: null,
        unitPriceCentavos: 25000,
        quantity: 2,
        lineTotalCentavos: 50000,
      },
    ],
    subtotalCentavos: 50000,
    discountCentavos: discount,
    voucher: valid ? { code: 'TENOFF', description: null, discountCentavos: 5000 } : null,
    shippingFeeCentavos: 15000,
    totalCentavos: 65000 - discount,
    currency: 'PHP',
    freeShippingThresholdCentavos: null,
    availablePaymentMethods: [
      { method: 'cod', available: true, reason: null },
      { method: 'online', available: false, reason: 'Online payment is not available yet' },
    ],
    problems:
      body?.voucherCode && !valid
        ? [{ code: 'VOUCHER_INVALID', message: "This voucher code isn't valid" }]
        : [],
  };
};

describe('vouchers at checkout', () => {
  it('applies a code, shows the discount and places the order with it', async () => {
    const calls = mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [address] }],
      'POST /checkout/preview': (body) => [200, { data: quote(body) }],
      'POST /orders': [201, { data: { order: { orderNumber: N }, payment: null } }],
    });
    renderApp('/checkout');

    fireEvent.change(await screen.findByLabelText('Voucher code'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText("This voucher code isn't valid")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove voucher' }));

    fireEvent.change(await screen.findByLabelText('Voucher code'), { target: { value: 'tenoff' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Voucher TENOFF')).toBeInTheDocument();
    const place = await screen.findByRole('button', { name: 'Place order · ₱600.00' });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'POST /orders')?.body).toMatchObject({
        voucherCode: 'TENOFF',
        expectedTotalCentavos: 60000,
      }),
    );
  });
});

describe('notifications', () => {
  it('shows the unread count and marks everything read', async () => {
    let unread = true;
    const calls = mockSession(customerUser, {
      'GET /me/notifications/unread-count': () => [200, { data: { unreadCount: unread ? 1 : 0 } }],
      'GET /me/notifications': () => [
        200,
        {
          data: [
            {
              id: 'n1',
              type: 'order_status',
              title: `Order shipped · ${N}`,
              body: 'Your order is on its way.',
              link: `/account/orders/${N}`,
              readAt: unread ? null : '2026-12-01T03:00:00.000Z',
              createdAt: '2026-12-01T02:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1, unreadCount: unread ? 1 : 0 },
        },
      ],
      'POST /me/notifications/read-all': () => {
        unread = false;
        return [200, { data: { updated: 1 } }];
      },
    });
    renderApp('/account/notifications');
    expect(await screen.findByRole('link', { name: `Order shipped · ${N}` })).toHaveAttribute(
      'href',
      `/account/orders/${N}`,
    );
    expect(
      await screen.findByRole('link', { name: /Notifications\s*1\s*unread/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Mark all as read' })).not.toBeInTheDocument(),
    );
    expect(calls.some((c) => c.key === 'POST /me/notifications/read-all')).toBe(true);
  });
});

describe('reviews', () => {
  const deliveredOrder = (reviews) => ({
    orderNumber: N,
    status: 'delivered',
    paymentStatus: 'collected',
    paymentMethod: 'cod',
    paymentChannel: null,
    items: [
      {
        productId: 'p1',
        variantId: 'v1',
        sku: 'MUG-W',
        productName: 'Mug',
        variantLabel: null,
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
    voucher: null,
    shippingAddress: address,
    customerNote: null,
    shipment: null,
    cancellation: null,
    timeline: [],
    canCancel: false,
    canReview: true,
    reviews,
    paymentDueAt: null,
    placedAt: '2026-12-01T02:00:00.000Z',
    payment: null,
  });

  it('lets the customer review a delivered item', async () => {
    let reviews = [];
    const calls = mockSession(customerUser, {
      [`GET /orders/${N}`]: () => [200, { data: deliveredOrder(reviews) }],
      'POST /products/p1/reviews': () => {
        reviews = [{ productId: 'p1', rating: 4, status: 'pending' }];
        return [201, { data: reviews[0] }];
      },
    });
    renderApp(`/account/orders/${N}`);
    fireEvent.click(await screen.findByRole('button', { name: /Write a review/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(screen.getByText('Choose a rating')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/4 stars/));
    fireEvent.change(screen.getByLabelText('Your review (optional)'), {
      target: { value: 'Keeps coffee hot' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(await screen.findByText(/waiting for approval/)).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /products/p1/reviews').body).toEqual({
      orderNumber: N,
      rating: 4,
      title: null,
      body: 'Keeps coffee hot',
    });
  });
});
