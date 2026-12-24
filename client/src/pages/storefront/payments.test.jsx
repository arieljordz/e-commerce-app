import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';
import { goToCheckout } from '../../services/ordersApi.js';

// Leaving the SPA for the gateway can't happen in jsdom; record it instead.
vi.mock('../../services/ordersApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  goToCheckout: vi.fn(),
}));

afterEach(() => {
  vi.mocked(goToCheckout).mockClear();
  vi.unstubAllGlobals();
});

const ORDER_NO = 'ORD-261201-ABC123';
const CHECKOUT_URL = 'https://checkout.example.test/cs_1';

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

const quote = (body) => ({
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
  discountCentavos: 0,
  shippingFeeCentavos: 15000,
  totalCentavos: 65000,
  currency: 'PHP',
  freeShippingThresholdCentavos: null,
  availablePaymentMethods: [
    { method: 'cod', available: true, reason: null },
    { method: 'online', available: true, reason: null, channels: ['gcash', 'maya'] },
  ],
  problems:
    body?.paymentMethod === 'online' && !body.paymentChannel
      ? [{ code: 'PAYMENT_CHANNEL_REQUIRED', message: 'Choose GCash or Maya.' }]
      : [],
});

const order = (overrides) => ({
  orderNumber: ORDER_NO,
  status: 'pending_payment',
  paymentStatus: 'pending',
  paymentMethod: 'online',
  paymentChannel: 'gcash',
  paymentDueAt: '2026-12-01T02:30:00.000Z',
  items: [],
  currency: 'PHP',
  subtotalCentavos: 50000,
  discountCentavos: 0,
  shippingFeeCentavos: 15000,
  totalCentavos: 65000,
  shippingAddress: address,
  customerNote: null,
  shipment: null,
  cancellation: null,
  timeline: [
    {
      status: 'pending_payment',
      paymentStatus: 'pending',
      at: '2026-12-01T02:00:00.000Z',
      by: 'customer',
      note: null,
    },
  ],
  canCancel: true,
  placedAt: '2026-12-01T02:00:00.000Z',
  payment: { status: 'pending', channel: 'gcash', amountCentavos: 65000 },
  ...overrides,
});

describe('paying online at checkout', () => {
  it('asks for a wallet, places the order and continues to the gateway', async () => {
    const calls = mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [address] }],
      'POST /checkout/preview': (body) => [200, { data: quote(body) }],
      'POST /orders': [
        201,
        { data: { order: order(), payment: { status: 'pending', checkoutUrl: CHECKOUT_URL } } },
      ],
    });
    renderApp('/checkout');

    const online = await screen.findByRole('radio', { name: /GCash \/ Maya/ });
    expect(online.closest('label')).toHaveTextContent(
      'You’ll go to a secure payment page to pay with GCash or Maya. We ship after payment is confirmed.',
    );
    fireEvent.click(online);
    expect(await screen.findByText('Choose GCash or Maya.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Place order and pay/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: 'Maya' }));
    const placeButton = await screen.findByRole('button', {
      name: 'Place order and pay · ₱650.00',
    });
    await waitFor(() => expect(placeButton).toBeEnabled());
    expect(screen.getByText(/with Maya on the payment page/)).toBeInTheDocument();
    fireEvent.click(placeButton);

    await waitFor(() => expect(goToCheckout).toHaveBeenCalledWith(CHECKOUT_URL));
    expect(calls.find((c) => c.key === 'POST /orders').body).toEqual({
      addressId: 'a1',
      paymentMethod: 'online',
      paymentChannel: 'maya',
      customerNote: null,
      expectedTotalCentavos: 65000,
    });
  });
});

describe('order awaiting payment', () => {
  it('shows the deadline and reopens the gateway with Pay now', async () => {
    const calls = mockSession(customerUser, {
      [`GET /orders/${ORDER_NO}`]: [200, { data: order() }],
      [`POST /orders/${ORDER_NO}/payment-attempts`]: [
        201,
        { data: { payment: { status: 'pending', checkoutUrl: CHECKOUT_URL } } },
      ],
    });
    renderApp(`/account/orders/${ORDER_NO}?payment=cancelled`);

    expect(await screen.findByText(/The payment was not completed/)).toBeInTheDocument();
    expect(screen.getByText(/Pay ₱650.00 by Dec 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText('GCash · Payment pending')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pay now with GCash' }));
    await waitFor(() => expect(goToCheckout).toHaveBeenCalledWith(CHECKOUT_URL));
    expect(calls.some((c) => c.key === `POST /orders/${ORDER_NO}/payment-attempts`)).toBe(true);
  });

  it('waits for a checkout another request is already opening, then uses it', async () => {
    let posts = 0;
    const calls = mockSession(customerUser, {
      [`GET /orders/${ORDER_NO}`]: [200, { data: order() }],
      [`POST /orders/${ORDER_NO}/payment-attempts`]: () => {
        posts += 1;
        return posts === 1
          ? [
              409,
              {
                error: {
                  code: 'PAYMENT_ATTEMPT_IN_PROGRESS',
                  message: 'The payment page is already being opened. Please wait a moment.',
                },
              },
            ]
          : [201, { data: { payment: { status: 'pending', checkoutUrl: CHECKOUT_URL } } }];
      },
    });
    renderApp(`/account/orders/${ORDER_NO}`);

    fireEvent.click(await screen.findByRole('button', { name: 'Pay now with GCash' }));
    await waitFor(() => expect(goToCheckout).toHaveBeenCalledWith(CHECKOUT_URL), {
      timeout: 4000,
    });
    expect(goToCheckout).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.key === `POST /orders/${ORDER_NO}/payment-attempts`)).toHaveLength(
      2,
    );
    expect(screen.queryByText(/already being opened/)).not.toBeInTheDocument();
  }, 10_000);

  it('confirms the payment when the customer comes back from the gateway', async () => {
    let current = order();
    mockSession(customerUser, {
      [`GET /orders/${ORDER_NO}`]: () => [200, { data: current }],
    });
    renderApp(`/account/orders/${ORDER_NO}?payment=return`);
    expect(await screen.findByText(/We're confirming your payment/)).toBeInTheDocument();

    // The webhook lands; the next poll picks it up.
    current = order({
      status: 'placed',
      paymentStatus: 'paid',
      paymentDueAt: null,
      payment: { status: 'paid', channel: 'gcash', amountCentavos: 65000 },
    });
    expect(await screen.findByText(/Payment received/, {}, { timeout: 7000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay now/ })).not.toBeInTheDocument();
  }, 10_000);

  it('keeps the order on screen when a payment check fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let fail = false;
      const calls = mockSession(customerUser, {
        [`GET /orders/${ORDER_NO}`]: () =>
          fail
            ? [500, { error: { code: 'INTERNAL', message: 'Something went wrong.' } }]
            : [200, { data: order() }],
      });
      const checks = () => calls.filter((c) => c.key === `GET /orders/${ORDER_NO}`).length;
      renderApp(`/account/orders/${ORDER_NO}?payment=return`);
      expect(await screen.findByText(/confirming your payment/)).toBeInTheDocument();

      fail = true;
      const before = checks();
      await vi.advanceTimersByTimeAsync(5500);
      expect(checks()).toBeGreaterThan(before);
      expect(screen.getByText(/confirming your payment/)).toBeInTheDocument();
      expect(screen.queryByText('Something went wrong.')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('explains a refund for a payment that arrived too late', async () => {
    mockSession(customerUser, {
      [`GET /orders/${ORDER_NO}`]: [
        200,
        { data: order({ status: 'cancelled', paymentStatus: 'refund_pending', canCancel: false }) },
      ],
    });
    renderApp(`/account/orders/${ORDER_NO}`);
    expect(await screen.findByText(/The store will refund it/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay now/ })).not.toBeInTheDocument();
  });
});

describe('sandbox payment page', () => {
  it('simulates the gateway and returns to the order', async () => {
    const session = 'sbx_0123456789abcdef01234567';
    const calls = mockSession(customerUser, {
      [`GET /payments/sandbox/${session}`]: [
        200,
        {
          data: {
            orderNumber: ORDER_NO,
            amountCentavos: 65000,
            currency: 'PHP',
            channel: 'maya',
            status: 'pending',
          },
        },
      ],
      [`POST /payments/sandbox/${session}/complete`]: [200, { data: { orderNumber: ORDER_NO } }],
      [`GET /orders/${ORDER_NO}`]: [200, { data: order() }],
    });
    const router = renderApp(`/checkout/sandbox?session=${session}`);
    expect(await screen.findByRole('heading', { name: 'Pay with Maya' })).toBeInTheDocument();
    expect(screen.getByText(/No real money moves/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simulate successful payment' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/account/orders/${ORDER_NO}`));
    expect(router.state.location.search).toBe('?payment=return');
    expect(calls.find((c) => c.key.endsWith('/complete')).body).toEqual({ outcome: 'paid' });
  });
});

describe('admin online payment settings', () => {
  const settings = (overrides) => ({
    storeName: 'Shop',
    contactEmail: null,
    contactPhone: null,
    shippingFeeCentavos: 15000,
    freeShippingThresholdCentavos: null,
    codEnabled: true,
    codMaxOrderTotalCentavos: 500000,
    onlinePaymentEnabled: false,
    onlinePaymentHoldMinutes: 30,
    onlinePaymentConfigured: true,
    version: 3,
    ...overrides,
  });

  it('turns on GCash and Maya with a hold time', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/store-settings': [200, { data: settings() }],
      'PATCH /admin/store-settings': (body) => [200, { data: settings({ ...body, version: 4 }) }],
    });
    renderApp('/admin/settings');
    fireEvent.click(await screen.findByLabelText('Offer GCash and Maya'));
    fireEvent.change(screen.getByLabelText('Hold unpaid orders for (minutes)'), {
      target: { value: '45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'PATCH /admin/store-settings').body).toMatchObject({
      version: 3,
      onlinePaymentEnabled: true,
      onlinePaymentHoldMinutes: 45,
    });
  });

  it('cannot be switched on without a gateway on the server', async () => {
    mockSession(adminUser, {
      'GET /admin/store-settings': [200, { data: settings({ onlinePaymentConfigured: false }) }],
    });
    renderApp('/admin/settings');
    expect(await screen.findByLabelText('Offer GCash and Maya')).toBeDisabled();
    expect(screen.getByText(/No payment gateway is configured/)).toBeInTheDocument();
  });
});
