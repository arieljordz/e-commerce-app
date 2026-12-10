import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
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

describe('address book', () => {
  it('shows server validation errors next to the fields', async () => {
    mockSession(customerUser, {
      'GET /me/addresses': [200, { data: [] }],
      'POST /me/addresses': [
        400,
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: [{ path: 'postalCode', message: 'Enter a 4-digit postal code' }],
          },
        },
      ],
    });
    renderApp('/account/addresses');
    expect(await screen.findByText('No saved addresses')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
    expect(await screen.findByText('Enter a 4-digit postal code')).toBeInTheDocument();
  });

  it('edits an address and makes another one the default', async () => {
    const calls = mockSession(customerUser, {
      'GET /me/addresses': [
        200,
        { data: [address(), address({ id: 'a2', label: 'Office', isDefault: false })] },
      ],
      'PATCH /me/addresses/a1': (body) => [200, { data: address(body) }],
      'POST /me/addresses/a2/default': [200, { data: [] }],
    });
    renderApp('/account/addresses');

    fireEvent.click(await screen.findByRole('button', { name: /^Make default\s*Office$/ }));
    await waitFor(() =>
      expect(calls.some((c) => c.key === 'POST /me/addresses/a2/default')).toBe(true),
    );

    fireEvent.click(screen.getByRole('button', { name: /^Edit\s*Home$/ }));
    expect(screen.getByLabelText('City or municipality')).toHaveValue('Makati');
    fireEvent.change(screen.getByLabelText('City or municipality'), {
      target: { value: 'Taguig' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
    expect(await screen.findByRole('heading', { name: 'Addresses' })).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'PATCH /me/addresses/a1').body).toMatchObject({
      city: 'Taguig',
      label: 'Home',
      line2: '',
    });
  });
});

describe('admin store settings', () => {
  const settings = {
    storeName: 'My Online Store',
    contactEmail: null,
    contactPhone: null,
    currency: 'PHP',
    shippingFeeCentavos: 0,
    freeShippingThresholdCentavos: null,
    codEnabled: true,
    codMaxOrderTotalCentavos: 500000,
    onlinePaymentEnabled: false,
    onlinePaymentHoldMinutes: 30,
    version: 2,
    updatedAt: null,
  };

  it('sends peso amounts as centavos with the version it read', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/store-settings': [200, { data: settings }],
      'PATCH /admin/store-settings': (body) => [
        200,
        { data: { ...settings, ...body, version: 3 } },
      ],
    });
    renderApp('/admin/settings');
    fireEvent.change(await screen.findByLabelText('Shipping fee (₱)'), {
      target: { value: '150.50' },
    });
    fireEvent.change(screen.getByLabelText('Free shipping from (₱)'), {
      target: { value: '2,000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'PATCH /admin/store-settings').body).toMatchObject({
      version: 2,
      shippingFeeCentavos: 15050,
      freeShippingThresholdCentavos: 200000,
      codMaxOrderTotalCentavos: 500000,
      codEnabled: true,
    });
  });

  it('shows a renamed store immediately, without waiting for the public cache', async () => {
    mockSession(adminUser, {
      'GET /store': [200, { data: { storeName: settings.storeName, contactEmail: null } }],
      'GET /admin/store-settings': [200, { data: settings }],
      'PATCH /admin/store-settings': (body) => [
        200,
        { data: { ...settings, ...body, version: 3 } },
      ],
    });
    renderApp('/admin/settings');
    await waitFor(() => expect(document.title).toMatch(/· My Online Store$/));
    expect(screen.getByRole('link', { name: 'My Online Store Admin' })).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText('Store name'), {
      target: { value: 'Pine & Volt' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/· Pine & Volt$/));
    expect(screen.getByRole('link', { name: 'Pine & Volt Admin' })).toHaveAttribute(
      'href',
      '/admin',
    );
  });

  it('rejects an invalid amount before sending', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/store-settings': [200, { data: settings }],
    });
    renderApp('/admin/settings');
    fireEvent.change(await screen.findByLabelText('Shipping fee (₱)'), {
      target: { value: 'abc' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText(/Enter an amount in pesos/)).toBeInTheDocument();
    expect(calls.some((c) => c.key === 'PATCH /admin/store-settings')).toBe(false);
  });
});
