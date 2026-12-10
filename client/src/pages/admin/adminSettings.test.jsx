import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { adminUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const settings = {
  version: 3,
  storeName: 'ShopSmart',
  contactEmail: 'hello@example.com',
  contactPhone: null,
  shippingFeeCentavos: 15000,
  freeShippingThresholdCentavos: null,
  codEnabled: true,
  codMaxOrderTotalCentavos: 500000,
  onlinePaymentEnabled: false,
  onlinePaymentConfigured: false,
  onlinePaymentHoldMinutes: 30,
};

describe('admin store settings', () => {
  it('tracks unsaved changes in the save bar and saves them', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/store-settings': [200, { data: settings }],
      'PATCH /admin/store-settings': (body) => [
        200,
        { data: { ...settings, version: 4, shippingFeeCentavos: body.shippingFeeCentavos } },
      ],
    });
    renderApp('/admin/settings');

    const save = await screen.findByRole('button', { name: 'Save settings' });
    expect(screen.getByText('All changes saved.')).toBeInTheDocument();
    expect(save).toBeDisabled();

    // The gateway warning is a notice, and fields for switched-off options are disabled.
    expect(screen.getByText(/No payment gateway is configured/)).toBeInTheDocument();
    expect(screen.getByLabelText('Hold unpaid orders for (minutes)')).toBeDisabled();
    expect(screen.getByLabelText('Maximum COD order total (₱)')).toBeEnabled();

    fireEvent.change(screen.getByLabelText('Shipping fee (₱)'), { target: { value: '99.50' } });
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();

    // Discard puts the saved value back.
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(screen.getByLabelText('Shipping fee (₱)')).toHaveValue('150.00');
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Shipping fee (₱)'), { target: { value: '99.50' } });
    fireEvent.click(save);
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'PATCH /admin/store-settings')?.body).toMatchObject({
        version: 3,
        shippingFeeCentavos: 9950,
      }),
    );
    expect(save).toBeDisabled();
  });

  it('disables the COD limit while cash on delivery is off', async () => {
    mockSession(adminUser, {
      'GET /admin/store-settings': [200, { data: settings }],
    });
    renderApp('/admin/settings');
    fireEvent.click(await screen.findByLabelText('Offer cash on delivery'));
    expect(screen.getByLabelText('Maximum COD order total (₱)')).toBeDisabled();
  });
});
