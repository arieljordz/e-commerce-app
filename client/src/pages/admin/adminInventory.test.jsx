import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { adminUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const VARIANT_ID = '64b7f0c2a1b2c3d4e5f60718';

const product = (stockOnHand) => ({
  id: 'p1',
  name: 'Coffee Mug',
  slug: 'coffee-mug',
  slugEditable: false,
  description: '',
  categoryIds: [],
  brand: null,
  tags: [],
  images: [],
  status: 'active',
  options: [{ name: 'Size', values: ['S'] }],
  priceMinCentavos: 25000,
  priceMaxCentavos: 25000,
  currency: 'PHP',
  publishedAt: null,
  version: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  variants: [
    {
      id: VARIANT_ID,
      sku: 'MUG-S',
      optionValues: [{ name: 'Size', value: 'S' }],
      optionKey: 'size=s',
      priceCentavos: 25000,
      compareAtPriceCentavos: null,
      currency: 'PHP',
      stockOnHand,
      lowStockThreshold: 5,
      isActive: true,
      hasBeenOrdered: false,
    },
  ],
});

const page = (data) => [
  200,
  { data, meta: { page: 1, limit: 50, total: data.length, totalPages: 1 } },
];

describe('admin stock adjustment', () => {
  it('validates locally, then sends a signed delta with a reason', async () => {
    let stock = 4;
    const calls = mockSession(adminUser, {
      'GET /admin/categories': [200, { data: [] }],
      'GET /admin/products/p1': () => [200, { data: product(stock) }],
      'POST /admin/inventory/adjustments': (body) => {
        stock += body.quantityDelta;
        return [201, { data: { variant: { id: VARIANT_ID, sku: 'MUG-S', stockOnHand: stock } } }];
      },
    });
    renderApp('/admin/products/p1');

    fireEvent.click(await screen.findByRole('button', { name: /^Adjust\s*stock for S$/ }));
    const form = screen.getByRole('form', { name: 'Adjust stock for S' });
    fireEvent.change(within(form).getByLabelText('Type'), { target: { value: 'adjustment' } });
    fireEvent.change(within(form).getByLabelText('Quantity'), { target: { value: '9' } });
    fireEvent.change(within(form).getByLabelText('Reason'), { target: { value: 'Broken' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save stock change' }));
    expect(await within(form).findByText('Only 4 in stock.')).toBeInTheDocument();
    expect(calls.some((c) => c.key.startsWith('POST /admin/inventory'))).toBe(false);

    fireEvent.change(within(form).getByLabelText('Quantity'), { target: { value: '3' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save stock change' }));
    expect(await screen.findByText('1')).toBeInTheDocument();
    const sent = calls.find((c) => c.key === 'POST /admin/inventory/adjustments');
    expect(sent.body).toEqual({
      variantId: VARIANT_ID,
      type: 'adjustment',
      quantityDelta: -3,
      reason: 'Broken',
    });
    // Retries of one adjustment are applied once by the API.
    expect(sent.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByRole('form', { name: 'Adjust stock for S' })).not.toBeInTheDocument();
    expect(screen.getByText('Stock updated for S.')).toBeInTheDocument();
  });
});

describe('admin inventory page', () => {
  it('lists low stock and history, filtered from the URL', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/inventory/low-stock': page([
        {
          variantId: VARIANT_ID,
          productId: 'p1',
          productName: 'Coffee Mug',
          productStatus: 'active',
          sku: 'MUG-S',
          optionValues: [{ name: 'Size', value: 'S' }],
          stockOnHand: 0,
          lowStockThreshold: 5,
        },
      ]),
      'GET /admin/inventory/movements': page([
        {
          id: 'm1',
          variantId: VARIANT_ID,
          productId: 'p1',
          productName: 'Coffee Mug',
          sku: 'MUG-S',
          type: 'restock',
          quantityDelta: 10,
          stockAfter: 10,
          reason: 'Supplier delivery',
          referenceType: null,
          referenceId: null,
          actorEmail: 'owner@example.com',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ]),
    });
    const router = renderApp(`/admin/inventory?variantId=${VARIANT_ID}&type=restock`);

    expect(await screen.findByText('Out (0)')).toBeInTheDocument();
    expect(await screen.findByText('Supplier delivery')).toBeInTheDocument();
    expect(screen.getByText('+10')).toBeInTheDocument();
    const historyCall = calls.find((c) => c.key.startsWith('GET /admin/inventory/movements?'));
    expect(Object.fromEntries(new URLSearchParams(historyCall.key.split('?')[1]))).toEqual({
      type: 'restock',
      variantId: VARIANT_ID,
      page: '1',
      limit: '50',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Show all variants' }));
    expect(router.state.location.search).toBe('?type=restock');
  });
});
