import { describe, expect, it, vi } from 'vitest';
import { detectImageType } from '../src/utils/imageType.js';
import { slugify, uniqueSlug } from '../src/utils/slug.js';
import { toOptionKey } from '../src/modules/products/productVariant.model.js';
import { normalizeOptionValues } from '../src/modules/products/variants.service.js';
import { buildTree } from '../src/modules/categories/categories.service.js';
import {
  createCloudinaryStorage,
  signCloudinaryParams,
} from '../src/integrations/storage/cloudinaryStorage.js';
import { createStorage } from '../src/integrations/storage/index.js';
import { testConfig } from './helpers.js';
import { JPEG_BYTES, PNG_BYTES, SVG_BYTES, WEBP_BYTES } from './catalogFixtures.js';

describe('detectImageType', () => {
  it('recognizes JPEG, PNG and WebP from their bytes', () => {
    expect(detectImageType(JPEG_BYTES)).toEqual({ mimeType: 'image/jpeg', extension: 'jpg' });
    expect(detectImageType(PNG_BYTES)).toEqual({ mimeType: 'image/png', extension: 'png' });
    expect(detectImageType(WEBP_BYTES)).toEqual({ mimeType: 'image/webp', extension: 'webp' });
  });

  it('rejects SVG, text, truncated and non-buffer input', () => {
    expect(detectImageType(SVG_BYTES)).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a just a gif....'))).toBeNull();
    expect(detectImageType(PNG_BYTES.subarray(0, 8))).toBeNull();
    expect(detectImageType('not a buffer')).toBeNull();
  });
});

describe('slugs', () => {
  it('slugifies names, dropping accents and symbols', () => {
    expect(slugify('Café Mug — 350 ml!')).toBe('cafe-mug-350-ml');
    expect(slugify('***')).toBe('item');
    expect(slugify('a'.repeat(100), 10)).toBe('aaaaaaaaaa');
  });

  it('adds a random suffix when the slug is taken', async () => {
    expect(await uniqueSlug('mug', async () => false)).toBe('mug');
    const slug = await uniqueSlug('mug', async (s) => s === 'mug');
    expect(slug).toMatch(/^mug-[0-9a-f]{6}$/);
  });
});

describe('variant option keys', () => {
  it('is order- and case-independent', () => {
    expect(
      toOptionKey([
        { name: 'Size', value: 'M' },
        { name: 'Color', value: 'Red' },
      ]),
    ).toBe('color=red|size=m');
    expect(toOptionKey([])).toBe('default');
  });

  it('matches submitted values to the product options in stored spelling', () => {
    const options = [
      { name: 'Color', values: ['Red', 'Blue'] },
      { name: 'Size', values: ['S', 'M'] },
    ];
    expect(
      normalizeOptionValues(options, [
        { name: 'size', value: 'm' },
        { name: 'COLOR', value: 'blue' },
      ]),
    ).toEqual([
      { name: 'Color', value: 'Blue' },
      { name: 'Size', value: 'M' },
    ]);
    expect(() => normalizeOptionValues(options, [{ name: 'Color', value: 'Red' }])).toThrow(
      /one value for each option/,
    );
    expect(() =>
      normalizeOptionValues(options, [
        { name: 'Color', value: 'Green' },
        { name: 'Size', value: 'S' },
      ]),
    ).toThrow(/not a value/);
    expect(() => normalizeOptionValues([], [{ name: 'Color', value: 'Red' }])).toThrow(
      /no options/,
    );
  });
});

describe('category tree', () => {
  it('nests children, sorts by sortOrder then name and drops orphans', () => {
    const id = (n) => `${'0'.repeat(23)}${n}`;
    const tree = buildTree([
      { _id: id(1), name: 'Men', slug: 'men', parentId: null, isActive: true, sortOrder: 2 },
      { _id: id(2), name: 'Women', slug: 'women', parentId: null, isActive: true, sortOrder: 1 },
      { _id: id(3), name: 'Shirts', slug: 'shirts', parentId: id(1), isActive: true, sortOrder: 0 },
      {
        _id: id(4),
        name: 'Hidden child',
        slug: 'x',
        parentId: id(9),
        isActive: true,
        sortOrder: 0,
      },
    ]);
    expect(tree.map((n) => n.slug)).toEqual(['women', 'men']);
    expect(tree[1].children.map((n) => n.slug)).toEqual(['shirts']);
  });
});

describe('storage', () => {
  it('signs Cloudinary parameters as documented (sorted, secret appended, SHA-1)', () => {
    // Example from Cloudinary's authentication signature documentation.
    expect(
      signCloudinaryParams(
        {
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
          public_id: 'sample_image',
          timestamp: 1315060510,
        },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('uploads to Cloudinary with a signature and never sends the secret', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        public_id: 'store/abc',
        secure_url: 'https://res.cloudinary.com/x/abc.png',
      }),
    }));
    const storage = createCloudinaryStorage({
      cloudName: 'demo',
      apiKey: 'key',
      apiSecret: 'super-secret',
      folder: 'store',
      fetchImpl,
    });
    const result = await storage.upload(PNG_BYTES, { mimeType: 'image/png' });
    expect(result).toEqual({ publicId: 'store/abc', url: 'https://res.cloudinary.com/x/abc.png' });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo/image/upload');
    const fields = Object.fromEntries([...init.body.entries()].filter(([k]) => k !== 'file'));
    expect(fields).toMatchObject({ api_key: 'key', folder: 'store' });
    expect(fields.signature).toMatch(/^[0-9a-f]{40}$/);
    expect(JSON.stringify(fields)).not.toContain('super-secret');
  });

  it('surfaces Cloudinary errors', async () => {
    const storage = createCloudinaryStorage({
      cloudName: 'demo',
      apiKey: 'key',
      apiSecret: 'secret',
      folder: 'store',
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'Invalid Signature' } }),
      }),
    });
    await expect(storage.remove('store/abc')).rejects.toThrow(
      /destroy failed \(401\): Invalid Signature/,
    );
  });

  it('refuses local storage in production and requires Cloudinary settings', () => {
    expect(() =>
      createStorage({
        config: testConfig({ NODE_ENV: 'production', CLIENT_ORIGIN: 'https://shop.example' }),
      }),
    ).toThrow(/cannot be used in production/);
    expect(() => testConfig({ STORAGE_PROVIDER: 'cloudinary' })).toThrow(/CLOUDINARY_API_SECRET/);
    const config = testConfig({
      NODE_ENV: 'production',
      CLIENT_ORIGIN: 'https://shop.example',
      STORAGE_PROVIDER: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
    });
    expect(createStorage({ config }).provider).toBe('cloudinary');
  });
});
