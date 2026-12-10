import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { mockSession, renderApp } from '../test/renderApp.jsx';
import vercel from '../../vercel.json';

afterEach(() => vi.unstubAllGlobals());

const store = {
  storeName: 'My Online Store',
  contactEmail: 'help@example.com',
  contactPhone: '0917 000 0000',
  currency: 'PHP',
  shippingFeeCentavos: 15000,
  freeShippingThresholdCentavos: 200000,
  codEnabled: true,
  codMaxOrderTotalCentavos: 500000,
};

describe('policy pages', () => {
  it('shows the live shipping fee, COD limit and contact details', async () => {
    mockSession(null, { 'GET /store': [200, { data: store }] });
    renderApp('/shipping');
    expect(await screen.findByText(/Shipping costs ₱150\.00 per order/)).toHaveTextContent(
      'free when your items total ₱2,000.00 or more',
    );
    expect(screen.getByText(/orders up to ₱5,000\.00/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'help@example.com' })).toHaveAttribute(
      'href',
      'mailto:help@example.com',
    );
  });

  it('links every policy from the footer', async () => {
    mockSession(null, { 'GET /store': [200, { data: store }] });
    renderApp('/privacy');
    expect(await screen.findByRole('heading', { name: 'Privacy Policy', level: 1 })).toBeVisible();
    // Each page has its own document title (WCAG 2.4.2).
    expect(document.title).toBe('Privacy Policy · My Online Store');
    const footer = screen.getByRole('navigation', { name: 'Store policies' });
    for (const [name, href] of [
      ['Shipping', '/shipping'],
      ['Returns and refunds', '/returns'],
      ['Terms of Sale', '/terms'],
      ['Privacy Policy', '/privacy'],
    ]) {
      expect(footer.querySelector(`a[href="${href}"]`)).toHaveTextContent(name);
    }
  });
});

describe('store name', () => {
  it('shows the name saved in Store settings in the header, footer, title and policies', async () => {
    mockSession(null, { 'GET /store': [200, { data: { ...store, storeName: 'Pine & Volt' } }] });
    renderApp('/privacy');
    expect(await screen.findByText(/Pine & Volt respects your privacy/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pine & Volt' })).toHaveAttribute('href', '/');
    expect(screen.getByText(/© \d{4} Pine & Volt/)).toBeInTheDocument();
    expect(document.title).toBe('Privacy Policy · Pine & Volt');
  });

  it('falls back to the build-time name when store details cannot be loaded', async () => {
    mockSession(null, { 'GET /store': [500, { error: { code: 'INTERNAL', message: 'x' } }] });
    renderApp('/terms');
    expect(await screen.findByText(/orders placed with My Online Store/)).toBeInTheDocument();
    expect(document.title).toBe('Terms of Sale · My Online Store');
  });
});

describe('vercel.json', () => {
  it('proxies the API before the SPA fallback and sends security headers', () => {
    expect(vercel.rewrites[0].source).toBe('/api/:path*');
    expect(vercel.rewrites.at(-1).destination).toBe('/index.html');
    const headers = Object.fromEntries(
      vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]),
    );
    expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(headers['Content-Security-Policy']).toContain("script-src 'self'");
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });
});
