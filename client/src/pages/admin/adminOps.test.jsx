import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { adminUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const N = 'ORD-261201-ABC123';

const adminOrder = (overrides) => ({
  id: 'o1',
  orderNumber: N,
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
  shippingAddress: {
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
  },
  customerNote: null,
  shipment: null,
  cancellation: null,
  customer: { id: 'c1', name: 'Juan Dela Cruz', email: 'juan@example.com', phone: null },
  paymentDueAt: null,
  adminNote: null,
  codCollection: null,
  shippingFeeAdjustments: [],
  refunds: [],
  timeline: [
    {
      status: 'placed',
      paymentStatus: 'unpaid',
      at: '2026-12-01T02:00:00.000Z',
      by: 'customer',
      note: null,
      actorId: 'c1',
    },
  ],
  customerCanCancel: true,
  placedAt: '2026-12-01T02:00:00.000Z',
  createdAt: '2026-12-01T02:00:00.000Z',
  payments: [],
  audit: [],
  ...overrides,
});

describe('admin orders', () => {
  it('lists orders and filters by status through the URL', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/orders': [
        200,
        {
          data: [
            {
              orderNumber: N,
              status: 'placed',
              paymentStatus: 'unpaid',
              paymentMethod: 'cod',
              paymentChannel: null,
              totalCentavos: 65000,
              currency: 'PHP',
              itemCount: 2,
              lineCount: 1,
              firstItem: { productName: 'Mug', imageUrl: null },
              placedAt: '2026-12-01T02:00:00.000Z',
              customer: { name: 'Juan Dela Cruz', email: 'juan@example.com' },
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      ],
    });
    const router = renderApp('/admin/orders');
    expect(await screen.findByRole('link', { name: N })).toHaveAttribute(
      'href',
      `/admin/orders/${N}`,
    );
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'shipped' } });
    expect(router.state.location.search).toBe('?status=shipped');
    await waitFor(() =>
      expect(calls.some((c) => c.key === 'GET /admin/orders?status=shipped&page=1&limit=20')).toBe(
        true,
      ),
    );
  });

  it('folds the order filters behind a button that counts and clears them', async () => {
    mockSession(adminUser, {
      'GET /admin/orders?status=shipped&paymentMethod=cod&page=1&limit=20': [
        200,
        { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } },
      ],
      'GET /admin/orders?page=1&limit=20': [
        200,
        { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } },
      ],
    });
    const router = renderApp('/admin/orders?status=shipped&paymentMethod=cod');
    const toggle = await screen.findByRole('button', { name: 'Filters, 2 active' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(toggle.getAttribute('aria-controls'))).toHaveClass('hidden');

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide filters, 2 active' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(document.getElementById(toggle.getAttribute('aria-controls'))).not.toHaveClass('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('button', { name: 'Hide filters' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('moves an order forward and confirms the cash collected on delivery', async () => {
    let current = adminOrder();
    const calls = mockSession(adminUser, {
      [`GET /admin/orders/${N}`]: () => [200, { data: current }],
      [`POST /admin/orders/${N}/transitions`]: (body) => {
        current = adminOrder({ status: body.to === 'processing' ? 'processing' : 'delivered' });
        return [200, { data: current }];
      },
    });
    renderApp(`/admin/orders/${N}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Start processing' }));
    expect(await screen.findByRole('button', { name: 'Mark packed' })).toBeInTheDocument();
    expect(calls.find((c) => c.key.endsWith('/transitions')).body).toEqual({ to: 'processing' });
    expect(screen.getByText('Order updated: Processing.')).toBeInTheDocument();
  });

  it('names payment attempts in plain words and offers a retry when loading fails', async () => {
    let fail = true;
    const payments = [
      {
        id: 'pay1',
        status: 'pending',
        channel: 'gcash',
        amountCentavos: 65000,
        createdAt: '2026-12-01T02:00:00.000Z',
      },
    ];
    mockSession(adminUser, {
      [`GET /admin/orders/${N}`]: () =>
        fail
          ? [500, { error: { code: 'INTERNAL', message: 'Something went wrong.' } }]
          : [200, { data: adminOrder({ payments }) }],
    });
    renderApp(`/admin/orders/${N}`);
    expect(await screen.findByText('Something went wrong.')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Waiting for payment')).toBeInTheDocument();
  });

  it('sends the collected cash in centavos', async () => {
    const calls = mockSession(adminUser, {
      [`GET /admin/orders/${N}`]: [200, { data: adminOrder({ status: 'shipped' }) }],
      [`POST /admin/orders/${N}/transitions`]: [
        200,
        { data: adminOrder({ status: 'delivered', paymentStatus: 'collected' }) },
      ],
    });
    renderApp(`/admin/orders/${N}`);
    fireEvent.change(await screen.findByLabelText('Cash collected (₱)'), {
      target: { value: '650' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark delivered' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/transitions'))?.body).toEqual({
        to: 'delivered',
        collectedAmountCentavos: 65000,
      }),
    );
  });

  it('asks for confirmation before cancelling an order', async () => {
    const calls = mockSession(adminUser, {
      [`GET /admin/orders/${N}`]: [200, { data: adminOrder() }],
      [`POST /admin/orders/${N}/cancel`]: [
        200,
        { data: adminOrder({ status: 'cancelled', customerCanCancel: false }) },
      ],
    });
    renderApp(`/admin/orders/${N}`);
    const panel = (await screen.findByRole('heading', { name: 'Cancel order' })).closest('section');
    fireEvent.change(within(panel).getByLabelText('Reason (shown to the customer)'), {
      target: { value: 'Out of stock at the supplier' },
    });

    // Keep order: nothing is sent.
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel order' }));
    let dialog = screen.getByRole('dialog', { name: `Cancel order ${N}?` });
    expect(dialog).toHaveTextContent('Out of stock at the supplier');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep order' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls.some((c) => c.key.endsWith('/cancel'))).toBe(false);

    // Confirm: the cancel request carries the reason, and the modal closes on success.
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel order' }));
    dialog = screen.getByRole('dialog', { name: `Cancel order ${N}?` });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/cancel'))?.body).toEqual({
        reason: 'Out of stock at the supplier',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('cancels with a reason and records refunds for paid orders', async () => {
    const calls = mockSession(adminUser, {
      [`GET /admin/orders/${N}`]: [
        200,
        {
          data: adminOrder({
            status: 'cancelled',
            paymentMethod: 'online',
            paymentChannel: 'gcash',
            paymentStatus: 'refund_pending',
          }),
        },
      ],
      [`POST /admin/orders/${N}/refunds`]: [
        200,
        { data: adminOrder({ status: 'cancelled', paymentStatus: 'refunded' }) },
      ],
    });
    renderApp(`/admin/orders/${N}`);
    const panel = (await screen.findByRole('heading', { name: 'Record refund' })).closest(
      'section',
    );
    expect(screen.queryByRole('heading', { name: 'Cancel order' })).not.toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText('Gateway refund reference'), {
      target: { value: 'rf_123' },
    });
    fireEvent.change(within(panel).getByLabelText('Reason'), {
      target: { value: 'Paid after cancellation' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Record refund' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/refunds'))?.body).toEqual({
        amountCentavos: 65000,
        providerReference: 'rf_123',
        reason: 'Paid after cancellation',
      }),
    );
  });
});

describe('admin vouchers', () => {
  it('creates a percentage voucher in basis points', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/vouchers': [
        200,
        { data: [], meta: { page: 1, limit: 50, total: 0, totalPages: 1 } },
      ],
      'POST /admin/vouchers': (body) => [201, { data: { id: 'v1', ...body, usageCount: 0 } }],
    });
    renderApp('/admin/vouchers');
    fireEvent.click(await screen.findByRole('button', { name: 'New voucher' }));
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'holiday' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'percentage' } });
    fireEvent.change(screen.getByLabelText('Discount (%)'), { target: { value: '12.5' } });
    fireEvent.change(screen.getByLabelText('Maximum discount (₱, optional)'), {
      target: { value: '200' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create voucher' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'POST /admin/vouchers')?.body).toMatchObject({
        code: 'HOLIDAY',
        type: 'percentage',
        percentBasisPoints: 1250,
        maxDiscountCentavos: 20000,
        amountCentavos: null,
        perUserLimit: 1,
        isActive: true,
      }),
    );
    // The form closes, so the page confirms the save.
    expect(await screen.findByText('Voucher HOLIDAY created.')).toBeInTheDocument();
  });

  it('moves focus to the first field that needs fixing', async () => {
    mockSession(adminUser, {
      'GET /admin/vouchers': [
        200,
        { data: [], meta: { page: 1, limit: 50, total: 0, totalPages: 1 } },
      ],
    });
    renderApp('/admin/vouchers');
    fireEvent.click(await screen.findByRole('button', { name: 'New voucher' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create voucher' }));
    await waitFor(() => expect(screen.getByLabelText('Discount (₱)')).toHaveFocus());
    expect(screen.getByLabelText('Discount (₱)')).toHaveAccessibleDescription('Required');
  });
});

describe('admin reviews and dashboard', () => {
  it('publishes a waiting review', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/reviews': [
        200,
        {
          data: [
            {
              id: 'r1',
              rating: 4,
              title: 'Nice',
              body: '<b>Good</b>',
              status: 'pending',
              product: { id: 'p1', name: 'Mug', slug: 'mug' },
              customer: { id: 'c1', name: 'Juan', email: 'juan@example.com' },
              orderNumber: N,
              moderation: null,
              createdAt: '2026-12-01T02:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      ],
      'POST /admin/reviews/r1/moderate': [200, { data: { id: 'r1', status: 'published' } }],
    });
    renderApp('/admin/reviews');
    // Rendered as text, not HTML.
    expect(await screen.findByText('<b>Good</b>')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/moderate'))?.body).toEqual({
        status: 'published',
      }),
    );
    expect(await screen.findByText('Review of Mug published.')).toBeInTheDocument();
  });

  it('shows the store summary', async () => {
    mockSession(adminUser, {
      'GET /admin/dashboard': [
        200,
        {
          data: {
            currency: 'PHP',
            today: { orders: 2, salesCentavos: 130000 },
            last7Days: { orders: 5, salesCentavos: 300000 },
            ordersByStatus: { placed: 3, cancelled: 1 },
            toProcess: 3,
            refundsPending: 1,
            unpaidCod: { count: 2, totalCentavos: 90000 },
            pendingReviews: 4,
            lowStock: { total: 0, items: [] },
          },
        },
      ],
    });
    renderApp('/admin');
    expect(await screen.findByText('₱1,300.00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'To process: 3' })).toHaveAttribute(
      'href',
      '/admin/orders?status=placed',
    );
    expect(screen.getByRole('link', { name: 'Reviews to approve: 4' })).toHaveAccessibleDescription(
      'Waiting before they go public',
    );
  });
});

describe('admin customers', () => {
  it('deactivates a customer account', async () => {
    const customer = {
      id: 'c1',
      name: 'Juan Dela Cruz',
      email: 'juan@example.com',
      phone: null,
      isActive: true,
      createdAt: '2026-11-01T00:00:00.000Z',
      lastLoginAt: null,
      orderCount: 1,
      totalSpentCentavos: 65000,
      addresses: [],
      recentOrders: [],
    };
    const calls = mockSession(adminUser, {
      'GET /admin/customers/c1': [200, { data: customer }],
      'POST /admin/customers/c1/status': [200, { data: { ...customer, isActive: false } }],
    });
    renderApp('/admin/customers/c1');
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate account' }));
    expect(await screen.findByRole('button', { name: 'Reactivate account' })).toBeInTheDocument();
    expect(calls.find((c) => c.key.endsWith('/status')).body).toEqual({ isActive: false });
    expect(screen.getByText('Account deactivated.')).toBeInTheDocument();
  });
});
