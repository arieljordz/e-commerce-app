import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { adminUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const categoryTree = [
  {
    id: 'c1',
    name: 'Kitchen',
    slug: 'kitchen',
    parentId: null,
    isActive: true,
    sortOrder: 0,
    children: [],
  },
];

const draft = {
  id: 'p1',
  name: 'Coffee Mug',
  slug: 'coffee-mug',
  slugEditable: true,
  description: '',
  categoryIds: ['c1'],
  brand: null,
  tags: [],
  images: [],
  status: 'draft',
  options: [],
  priceMinCentavos: null,
  priceMaxCentavos: null,
  currency: 'PHP',
  publishedAt: null,
  version: 3,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  variants: [],
};

function renderEditor(extra = {}, product = draft) {
  const calls = mockSession(adminUser, {
    'GET /admin/categories': [200, { data: categoryTree }],
    'GET /admin/products/p1': [200, { data: product }],
    ...extra,
  });
  renderApp('/admin/products/p1');
  return calls;
}

describe('admin product editor', () => {
  it('explains what is missing when publishing fails', async () => {
    renderEditor({
      'POST /admin/products/p1/status': [
        409,
        {
          error: {
            code: 'PRODUCT_INCOMPLETE',
            message: 'x',
            details: ['Add at least one active variant with a price', 'Add at least one image'],
          },
        },
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Before publishing:')).toBeInTheDocument();
    expect(screen.getByText('Add at least one image')).toBeInTheDocument();
  });

  it('creates the single variant of a simple product with prices in centavos', async () => {
    const calls = renderEditor({
      'POST /admin/products/p1/variants': [201, { data: [] }],
    });
    const price = await screen.findByLabelText('Price for new Default (₱)');
    expect(screen.getByLabelText('SKU for new Default')).toHaveValue('COFFEE-MUG');
    fireEvent.change(price, { target: { value: '1,299.50' } });
    fireEvent.change(screen.getByLabelText('Opening stock for new Default'), {
      target: { value: '12' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create variants' }));

    await vi.waitFor(() =>
      expect(calls.some((c) => c.key === 'POST /admin/products/p1/variants')).toBe(true),
    );
    const { body } = calls.find((c) => c.key === 'POST /admin/products/p1/variants');
    expect(body).toEqual({
      variants: [{ optionValues: [], sku: 'COFFEE-MUG', priceCentavos: 129950, initialStock: 12 }],
    });
  });

  it('validates prices before sending', async () => {
    const calls = renderEditor();
    fireEvent.change(await screen.findByLabelText('Price for new Default (₱)'), {
      target: { value: '12.345' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create variants' }));
    expect(await screen.findByText('Enter a price for Default.')).toBeInTheDocument();
    expect(calls.some((c) => c.key.includes('/variants'))).toBe(false);
  });

  it('sends the version it read and offers a reload on a conflict', async () => {
    const calls = renderEditor({
      'PATCH /admin/products/p1': [
        409,
        { error: { code: 'VERSION_CONFLICT', message: 'changed' } },
      ],
    });
    const details = (await screen.findByRole('heading', { name: 'Details' })).closest('section');
    fireEvent.change(within(details).getByLabelText('Name'), { target: { value: 'Big Mug' } });
    fireEvent.click(within(details).getByRole('button', { name: 'Save details' }));

    expect(await screen.findByRole('button', { name: 'Reload product' })).toBeInTheDocument();
    const patch = calls.find((c) => c.key === 'PATCH /admin/products/p1');
    expect(patch.body).toMatchObject({
      version: 3,
      name: 'Big Mug',
      slug: 'coffee-mug',
      brand: null,
    });
  });

  it('locks published URLs and existing option names', async () => {
    renderEditor(
      {},
      {
        ...draft,
        status: 'active',
        slugEditable: false,
        options: [{ name: 'Size', values: ['S'] }],
        variants: [
          {
            id: 'v1',
            sku: 'MUG-S',
            optionValues: [{ name: 'Size', value: 'S' }],
            optionKey: 'size=s',
            priceCentavos: 25000,
            compareAtPriceCentavos: null,
            currency: 'PHP',
            stockOnHand: 4,
            lowStockThreshold: 5,
            isActive: true,
            hasBeenOrdered: true,
          },
        ],
      },
    );
    expect(await screen.findByLabelText('URL slug')).toBeDisabled();
    expect(screen.getByLabelText('Option 1 name')).toBeDisabled();
    expect(screen.getByLabelText('SKU for S')).toBeDisabled();
    expect(screen.getByLabelText('Price for S (₱)')).toHaveValue('250.00');
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
  });
});

describe('admin categories and products pages', () => {
  it('lists categories and creates one', async () => {
    const calls = mockSession(adminUser, {
      'GET /admin/categories': [200, { data: categoryTree }],
      'POST /admin/categories': [201, { data: { id: 'c9', name: 'Bags', slug: 'bags' } }],
    });
    renderApp('/admin/categories');
    expect(await screen.findByRole('button', { name: 'Edit Kitchen' })).toBeInTheDocument();
    const form = screen.getByRole('heading', { name: 'Add a category' }).closest('section');
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Bags' } });
    fireEvent.change(within(form).getByLabelText('Parent'), { target: { value: 'c1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText('Category added.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /admin/categories').body).toEqual({
      name: 'Bags',
      parentId: 'c1',
      sortOrder: 0,
      isActive: true,
    });
  });

  it('lists products with status and price range', async () => {
    mockSession(adminUser, {
      'GET /admin/products': [
        200,
        {
          data: [{ ...draft, status: 'active', priceMinCentavos: 25000, priceMaxCentavos: 30000 }],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      ],
    });
    renderApp('/admin/products');
    const row = (await screen.findByRole('link', { name: 'Coffee Mug' })).closest('tr');
    expect(within(row).getByText('active')).toBeInTheDocument();
    expect(within(row).getByText('₱250.00 – ₱300.00')).toBeInTheDocument();
  });
});
