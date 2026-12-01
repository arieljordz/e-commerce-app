// Fills a DEVELOPMENT database with sample data, or removes it again.
//
//   npm run db:seed-sample -w server            add categories, products, vouchers,
//                                               3 sample customers, orders and reviews
//   npm run db:seed-sample -w server -- --remove   delete everything the seed created
//
// Everything is created through the app's own services, so prices, stock movements,
// order snapshots, notifications and audit entries follow the real business rules.
// The IDs of everything created are kept in the `sampleDataManifest` collection, which
// is what --remove deletes (nothing else). Refuses to run with NODE_ENV=production.
// Sample customer passwords are written to server/.sample-customers.txt (gitignored).
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connect.js';
import { createServices } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Session } from '../src/modules/auth/session.model.js';
import { PasswordResetToken } from '../src/modules/auth/passwordResetToken.model.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';
import { Category } from '../src/modules/categories/category.model.js';
import { Product } from '../src/modules/products/product.model.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';
import { Cart } from '../src/modules/cart/cart.model.js';
import { Wishlist } from '../src/modules/wishlist/wishlist.model.js';
import { Address } from '../src/modules/addresses/address.model.js';
import { Order } from '../src/modules/orders/order.model.js';
import { Payment } from '../src/modules/payments/payment.model.js';
import { Voucher, VoucherUsage } from '../src/modules/vouchers/voucher.model.js';
import { Review } from '../src/modules/reviews/review.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';

const MANIFEST_ID = 'sample-data';
const CREDENTIALS_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '.sample-customers.txt',
);

// ---------------------------------------------------------------------------
// Placeholder product images: solid-colour PNGs with a lighter disc, generated
// in memory (no files or downloads needed).

function png(width, height, pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel(x, y);
      raw[row + 1 + x * 3] = r;
      raw[row + 2 + x * 3] = g;
      raw[row + 3 + x * 3] = b;
    }
  }
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function placeholderImage(hex, variant = 0) {
  const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = base.map((c) => Math.round(c + (255 - c) * 0.55));
  const size = 480;
  const cx = variant ? size * 0.62 : size / 2;
  const cy = variant ? size * 0.42 : size / 2;
  const radius = variant ? size * 0.22 : size * 0.3;
  const buffer = png(size, size, (x, y) =>
    (x - cx) ** 2 + (y - cy) ** 2 < radius ** 2 ? light : base,
  );
  return { buffer, mimeType: 'image/png', extension: 'png' };
}

// ---------------------------------------------------------------------------
// Catalogue

const CATEGORIES = [
  { key: 'kitchen', name: 'Kitchen & Dining', description: 'Mugs, tumblers and tableware.' },
  { key: 'home', name: 'Home & Living', description: 'Pillows, candles and decor.' },
  { key: 'apparel', name: 'Apparel', description: 'Everyday shirts and hoodies.' },
  { key: 'bags', name: 'Bags & Accessories', description: 'Totes, pouches and caps.' },
  { key: 'care', name: 'Personal Care', description: 'Soaps and skin care.' },
  { key: 'stationery', name: 'Stationery', description: 'Notebooks and pens.' },
];

const peso = (amount) => Math.round(amount * 100);

const PRODUCTS = [
  {
    name: 'Classic Ceramic Mug',
    category: 'kitchen',
    brand: 'Hearth & Clay',
    color: '#8d6e63',
    tags: ['mug', 'coffee'],
    description: '350 ml stoneware mug, microwave and dishwasher safe.',
    options: [{ name: 'Color', values: ['White', 'Charcoal', 'Sage'] }],
    price: 349,
    stock: [24, 18, 3],
  },
  {
    name: 'Insulated Tumbler',
    category: 'kitchen',
    brand: 'Kalye',
    color: '#26a69a',
    tags: ['tumbler', 'travel'],
    description: 'Double-wall stainless steel; keeps drinks cold for 24 hours.',
    options: [{ name: 'Capacity', values: ['500 ml', '900 ml'] }],
    price: [699, 899],
    compareAt: [799, null],
    stock: [30, 12],
  },
  {
    name: 'Bamboo Utensil Set',
    category: 'kitchen',
    brand: 'Luntian',
    color: '#9ccc65',
    tags: ['bamboo', 'eco'],
    description: 'Spoon, fork, knife and chopsticks in a cotton pouch.',
    price: 299,
    stock: 40,
  },
  {
    name: 'Stoneware Dinner Plate',
    category: 'kitchen',
    brand: 'Hearth & Clay',
    color: '#bcaaa4',
    tags: ['plate'],
    description: '10.5-inch matte glazed plate.',
    options: [{ name: 'Color', values: ['Oat', 'Slate'] }],
    price: 459,
    stock: [15, 9],
  },
  {
    name: 'Woven Throw Pillow Cover',
    category: 'home',
    brand: 'Habi',
    color: '#ffb74d',
    tags: ['pillow', 'handwoven'],
    description: 'Handwoven cotton cover with hidden zipper. Insert not included.',
    options: [
      { name: 'Size', values: ['16 x 16 in', '18 x 18 in'] },
      { name: 'Color', values: ['Mustard', 'Terracotta'] },
    ],
    price: [549, 549, 649, 649],
    stock: [10, 8, 6, 0],
  },
  {
    name: 'Soy Wax Candle',
    category: 'home',
    brand: 'Liwanag',
    color: '#f48fb1',
    tags: ['candle', 'scented'],
    description: '200 g soy candle, about 40 hours of burn time.',
    options: [{ name: 'Scent', values: ['Calamansi', 'Sampaguita', 'Coconut'] }],
    price: 425,
    compareAt: 495,
    stock: [20, 14, 2],
  },
  {
    name: 'Abaca Table Runner',
    category: 'home',
    brand: 'Habi',
    color: '#a1887f',
    tags: ['abaca', 'handwoven'],
    description: '180 cm natural abaca runner.',
    price: 899,
    stock: 7,
  },
  {
    name: 'Everyday Cotton T-Shirt',
    category: 'apparel',
    brand: 'Kalye',
    color: '#5c6bc0',
    tags: ['shirt', 'cotton'],
    description: '100% combed cotton, regular fit.',
    options: [
      { name: 'Size', values: ['S', 'M', 'L', 'XL'] },
      { name: 'Color', values: ['Navy', 'White'] },
    ],
    price: 399,
    stock: [12, 20, 18, 6, 10, 15, 14, 4],
  },
  {
    name: 'Fleece Hoodie',
    category: 'apparel',
    brand: 'Kalye',
    color: '#78909c',
    tags: ['hoodie'],
    description: 'Midweight brushed fleece with kangaroo pocket.',
    options: [{ name: 'Size', values: ['S', 'M', 'L', 'XL'] }],
    price: [1299, 1299, 1299, 1399],
    stock: [5, 9, 7, 3],
  },
  {
    name: 'Canvas Tote Bag',
    category: 'bags',
    brand: 'Luntian',
    color: '#d7ccc8',
    tags: ['tote', 'canvas'],
    description: '12 oz canvas with inner pocket.',
    options: [{ name: 'Color', values: ['Natural', 'Black'] }],
    price: 349,
    stock: [35, 22],
  },
  {
    name: 'Zip Pouch',
    category: 'bags',
    brand: 'Luntian',
    color: '#4db6ac',
    tags: ['pouch'],
    description: 'Water-resistant pouch for chargers and cables.',
    price: 249,
    stock: 50,
  },
  {
    name: 'Baseball Cap',
    category: 'bags',
    brand: 'Kalye',
    color: '#e57373',
    tags: ['cap'],
    description: 'Adjustable cotton twill cap.',
    options: [{ name: 'Color', values: ['Red', 'Khaki', 'Black'] }],
    price: 450,
    stock: [8, 11, 16],
  },
  {
    name: 'Handmade Coconut Soap',
    category: 'care',
    brand: 'Liwanag',
    color: '#fff176',
    tags: ['soap', 'natural'],
    description: 'Cold-process soap with virgin coconut oil, 120 g.',
    options: [{ name: 'Scent', values: ['Unscented', 'Lemongrass'] }],
    price: 159,
    stock: [60, 45],
  },
  {
    name: 'Aloe Hand Cream',
    category: 'care',
    brand: 'Liwanag',
    color: '#aed581',
    tags: ['hand cream'],
    description: '50 ml non-greasy hand cream.',
    price: 229,
    compareAt: 279,
    stock: 25,
  },
  {
    name: 'Dot Grid Notebook',
    category: 'stationery',
    brand: 'Papel',
    color: '#7986cb',
    tags: ['notebook', 'journal'],
    description: 'A5, 160 pages of 100 gsm paper, lay-flat binding.',
    options: [{ name: 'Cover', values: ['Navy', 'Forest', 'Rust'] }],
    price: 389,
    stock: [14, 10, 12],
  },
  {
    name: 'Gel Pen Set',
    category: 'stationery',
    brand: 'Papel',
    color: '#ba68c8',
    tags: ['pen'],
    description: 'Six 0.5 mm quick-dry gel pens.',
    price: 199,
    stock: 0,
  },
];

const combos = (options) =>
  options.reduce(
    (acc, option) =>
      acc.flatMap((prefix) =>
        option.values.map((value) => [...prefix, { name: option.name, value }]),
      ),
    [[]],
  );

const pick = (value, index) => (Array.isArray(value) ? value[index] : value);

function skuFor(product, optionValues) {
  const base = product.name
    .split(/\s+/)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  const suffix = optionValues
    .map((o) =>
      o.value
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 3)
        .toUpperCase(),
    )
    .join('-');
  return `SMP-${base}${suffix ? `-${suffix}` : ''}`;
}

// ---------------------------------------------------------------------------
// Customers and orders

const CUSTOMERS = [
  {
    key: 'maria',
    name: 'Maria Santos',
    email: 'maria.santos.sample@example.com',
    address: {
      recipientName: 'Maria Santos',
      phone: '09171234501',
      line1: '12 Mabini St.',
      barangay: 'San Antonio',
      city: 'Pasig',
      province: 'Metro Manila',
      region: 'NCR',
      postalCode: '1600',
      label: 'Home',
    },
  },
  {
    key: 'jose',
    name: 'Jose Reyes',
    email: 'jose.reyes.sample@example.com',
    address: {
      recipientName: 'Jose Reyes',
      phone: '09181234502',
      line1: 'Unit 5B, Sampaguita Bldg., 88 Osmeña Blvd.',
      barangay: 'Kalubihan',
      city: 'Cebu City',
      province: 'Cebu',
      region: 'Central Visayas',
      postalCode: '6000',
      label: 'Office',
    },
  },
  {
    key: 'ana',
    name: 'Ana Dela Cruz',
    email: 'ana.delacruz.sample@example.com',
    address: {
      recipientName: 'Ana Dela Cruz',
      phone: '09191234503',
      line1: '45 Rizal Ave.',
      barangay: 'Poblacion',
      city: 'Davao City',
      province: 'Davao del Sur',
      region: 'Davao Region',
      postalCode: '8000',
      label: 'Home',
    },
  },
];

// items: [productName, variantIndex, quantity]
const ORDERS = [
  {
    customer: 'maria',
    items: [
      ['Classic Ceramic Mug', 0, 2],
      ['Soy Wax Candle', 0, 1],
    ],
    voucher: 'WELCOME100',
    steps: ['processing', 'packed', 'shipped', 'delivered'],
    review: {
      product: 'Classic Ceramic Mug',
      rating: 5,
      title: 'Perfect size',
      body: 'Heavy, well made and keeps coffee warm.',
      publish: true,
    },
  },
  {
    customer: 'jose',
    items: [
      ['Everyday Cotton T-Shirt', 2, 2],
      ['Baseball Cap', 2, 1],
    ],
    steps: ['processing', 'packed', 'shipped', 'delivered'],
    review: {
      product: 'Everyday Cotton T-Shirt',
      rating: 4,
      title: 'Comfortable',
      body: 'Soft fabric. Runs slightly large.',
      publish: true,
    },
  },
  {
    customer: 'ana',
    items: [
      ['Handmade Coconut Soap', 1, 3],
      ['Aloe Hand Cream', 0, 1],
    ],
    steps: ['processing', 'packed', 'shipped', 'delivered'],
    review: {
      product: 'Handmade Coconut Soap',
      rating: 5,
      title: null,
      body: 'Smells amazing, lathers well.',
      publish: false,
    },
  },
  {
    customer: 'maria',
    items: [['Dot Grid Notebook', 0, 2]],
    steps: ['processing', 'packed', 'shipped'],
  },
  {
    customer: 'jose',
    items: [['Insulated Tumbler', 1, 1]],
    voucher: 'SAVE10',
    steps: ['processing', 'packed'],
  },
  {
    customer: 'ana',
    items: [
      ['Canvas Tote Bag', 0, 2],
      ['Zip Pouch', 0, 1],
    ],
    steps: ['processing'],
  },
  { customer: 'maria', items: [['Fleece Hoodie', 1, 1]], steps: [] },
  { customer: 'jose', items: [['Bamboo Utensil Set', 0, 2]], steps: [] },
  {
    customer: 'ana',
    items: [['Woven Throw Pillow Cover', 0, 2]],
    steps: [],
    cancel: 'Customer asked to change the colour; please reorder.',
  },
  {
    customer: 'maria',
    items: [['Stoneware Dinner Plate', 1, 4]],
    steps: ['processing', 'packed', 'shipped', 'delivery_failed'],
  },
];

const VOUCHERS = [
  {
    code: 'WELCOME100',
    description: '₱100 off orders of ₱500 or more',
    type: 'fixed',
    amountCentavos: peso(100),
    minSubtotalCentavos: peso(500),
    perUserLimit: 1,
    isActive: true,
  },
  {
    code: 'SAVE10',
    description: '10% off, up to ₱200',
    type: 'percentage',
    percentBasisPoints: 1000,
    maxDiscountCentavos: peso(200),
    perUserLimit: 3,
    usageLimit: 100,
    isActive: true,
  },
  {
    code: 'PAYDAY15',
    description: '15% off orders of ₱1,500 or more, this month only',
    type: 'percentage',
    percentBasisPoints: 1500,
    maxDiscountCentavos: peso(300),
    minSubtotalCentavos: peso(1500),
    endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    perUserLimit: 1,
    isActive: true,
  },
];

// ---------------------------------------------------------------------------

const Manifest = () => mongoose.connection.db.collection('sampleDataManifest');

async function seed(services, logger) {
  if (await Manifest().findOne({ _id: MANIFEST_ID })) {
    throw new Error('Sample data is already present. Run with --remove first to recreate it.');
  }
  const admin = await User.findOne({ role: 'admin', isActive: true }).lean();
  if (!admin) throw new Error('Create an admin first: npm run admin:create -w server');
  const ctx = {
    actor: { type: 'admin', id: admin._id, email: admin.email },
    context: { requestId: 'seed-sample', ip: '127.0.0.1' },
  };

  const ids = {
    categories: [],
    products: [],
    variants: [],
    images: [],
    vouchers: [],
    users: [],
    orders: [],
    reviews: [],
  };
  // Saved after each step, so a failed run can still be removed.
  const save = () =>
    Manifest().updateOne(
      { _id: MANIFEST_ID },
      { $set: { ids, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
  await save();

  const categoryIds = {};
  for (const [index, c] of CATEGORIES.entries()) {
    const created = await services.categoriesService.create(
      { name: c.name, description: c.description, sortOrder: index, isActive: true },
      ctx,
    );
    categoryIds[c.key] = created.id ?? String(created._id);
    ids.categories.push(categoryIds[c.key]);
  }
  await save();
  logger.info(`Created ${CATEGORIES.length} categories`);

  const variantsByProduct = {};
  for (const p of PRODUCTS) {
    const created = await services.productsService.create(
      {
        name: p.name,
        categoryIds: [categoryIds[p.category]],
        description: p.description,
        brand: p.brand,
        tags: p.tags,
      },
      ctx,
    );
    const productId = String(created.id ?? created._id);
    ids.products.push(productId);
    await save();

    const options = p.options ?? [];
    if (options.length) {
      const fresh = await Product.findById(productId).lean();
      await services.productsService.setOptions(
        productId,
        { version: fresh.version, options },
        ctx,
      );
    }
    const variantInputs = combos(options).map((optionValues, i) => ({
      optionValues,
      sku: skuFor(p, optionValues),
      priceCentavos: peso(pick(p.price, i)),
      ...(pick(p.compareAt, i) && { compareAtPriceCentavos: peso(pick(p.compareAt, i)) }),
      initialStock: pick(p.stock, i),
      lowStockThreshold: 5,
      isActive: true,
    }));
    await services.variantsService.createVariants(productId, variantInputs, ctx);
    const variants = await ProductVariant.find({ productId }).sort({ _id: 1 }).lean();
    ids.variants.push(...variants.map((v) => String(v._id)));
    variantsByProduct[p.name] = variants;

    for (const [i, alt] of [`${p.name}`, `${p.name}, detail`].entries()) {
      await services.productsService.addImage(productId, placeholderImage(p.color, i), alt, ctx);
    }
    await services.productsService.setStatus(productId, 'active', ctx);
    await save();
  }
  // Image public IDs are not in the DTO; read them from the documents.
  ids.images = (await Product.find({ _id: { $in: ids.products } }, { images: 1 }).lean()).flatMap(
    (product) => product.images.map((image) => image.publicId),
  );
  await save();
  logger.info(`Created ${PRODUCTS.length} products with ${ids.variants.length} variants`);

  for (const v of VOUCHERS) {
    const created = await services.vouchersService.create(v, ctx);
    ids.vouchers.push(String(created.id ?? created._id));
  }
  await save();
  logger.info(`Created ${VOUCHERS.length} vouchers`);

  const credentials = [];
  const customers = {};
  for (const c of CUSTOMERS) {
    const password = randomBytes(12).toString('base64url');
    const { user } = await services.authService.register(
      { name: c.name, email: c.email, password },
      { ip: '127.0.0.1', userAgent: 'seed-sample' },
    );
    ids.users.push(String(user._id));
    await save();
    const address = await services.addressesService.create(user._id, {
      ...c.address,
      isDefault: true,
    });
    customers[c.key] = { user, addressId: String(address.id ?? address._id) };
    credentials.push(`${c.email}  ${password}`);
  }
  await writeFile(
    CREDENTIALS_FILE,
    [
      '# Sample customer accounts (development database only). Gitignored.',
      '# Remove with: npm run db:seed-sample -w server -- --remove',
      ...credentials,
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  logger.info(`Created ${CUSTOMERS.length} sample customers`);

  for (const o of ORDERS) {
    const { user, addressId } = customers[o.customer];
    await services.cartService.clear(user._id);
    for (const [productName, variantIndex, quantity] of o.items) {
      const variant = variantsByProduct[productName][variantIndex];
      await services.cartService.addItem(user._id, { variantId: String(variant._id), quantity });
    }
    const body = {
      addressId,
      paymentMethod: 'cod',
      ...(o.voucher && { voucherCode: o.voucher }),
    };
    const quote = await services.checkoutService.preview(user._id, body);
    if (quote.problems.length) {
      throw new Error(`Order for ${o.customer} has problems: ${JSON.stringify(quote.problems)}`);
    }
    const { order } = await services.checkoutService.placeOrder(
      user,
      { ...body, expectedTotalCentavos: quote.totalCentavos },
      randomUUID(),
    );
    const doc = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    ids.orders.push(String(doc._id));
    await save();

    for (const to of o.steps) {
      const input = { to };
      if (to === 'shipped') {
        input.courierName = 'LBC Express';
        input.trackingReference = `SMP${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
      }
      if (to === 'delivered') input.collectedAmountCentavos = doc.totalCentavos;
      if (to === 'delivery_failed') input.note = 'Recipient not home after two attempts.';
      await services.adminOrdersService.transition(order.orderNumber, input, ctx);
    }
    if (o.cancel) {
      await services.adminOrdersService.cancel(order.orderNumber, { reason: o.cancel }, ctx);
    }
    if (o.review) {
      const product = variantsByProduct[o.review.product][0];
      const review = await services.reviewsService.create(user, String(product.productId), {
        orderNumber: order.orderNumber,
        rating: o.review.rating,
        title: o.review.title,
        body: o.review.body,
      });
      ids.reviews.push(String(review.id ?? review._id));
      await save();
      if (o.review.publish) {
        await services.reviewsService.moderate(
          String(review.id ?? review._id),
          { status: 'published' },
          ctx,
        );
      }
    }
  }
  await save();
  logger.info(`Created ${ORDERS.length} orders and ${ids.reviews.length} reviews`);
}

async function remove(services, logger) {
  const manifest = await Manifest().findOne({ _id: MANIFEST_ID });
  if (!manifest) {
    logger.info('No sample data recorded; nothing to remove.');
    return;
  }
  const { ids } = manifest;
  const oid = (list) => list.map((id) => new mongoose.Types.ObjectId(id));
  const userIds = oid(ids.users);
  const productIds = oid(ids.products);
  const variantIds = oid(ids.variants);

  // Never delete catalogue data that real (non-sample) orders refer to.
  const foreign = await Order.countDocuments({
    userId: { $nin: userIds },
    'items.productId': { $in: productIds },
  });
  if (foreign) {
    throw new Error(
      `${foreign} non-sample order(s) contain sample products. Archive those products in the admin instead.`,
    );
  }

  const orders = await Order.find({ userId: { $in: userIds } }, { _id: 1 }).lean();
  const orderIds = orders.map((o) => o._id);
  const allIds = [
    ...ids.categories,
    ...ids.products,
    ...ids.variants,
    ...ids.vouchers,
    ...ids.users,
    ...orderIds.map(String),
    ...ids.reviews,
  ];
  const voucherIds = oid(ids.vouchers);

  // One at a time, dependants first, so a failure leaves a consistent remainder that a
  // second --remove can finish (the manifest is only deleted at the very end).
  const steps = [
    () => Payment.deleteMany({ orderId: { $in: orderIds } }),
    () =>
      Review.deleteMany({
        $or: [{ _id: { $in: oid(ids.reviews) } }, { userId: { $in: userIds } }],
      }),
    () =>
      Notification.deleteMany({
        $or: [{ userId: { $in: userIds } }, { relatedEntityId: { $in: orderIds.map(String) } }],
      }),
    () => Order.deleteMany({ _id: { $in: orderIds } }),
    () => Address.deleteMany({ userId: { $in: userIds } }),
    () => Cart.deleteMany({ userId: { $in: userIds } }),
    () => Wishlist.deleteMany({ userId: { $in: userIds } }),
    () => Session.deleteMany({ userId: { $in: userIds } }),
    () => PasswordResetToken.deleteMany({ userId: { $in: userIds } }),
    () =>
      VoucherUsage.deleteMany({
        $or: [{ userId: { $in: userIds } }, { voucherId: { $in: voucherIds } }],
      }),
    () => Voucher.deleteMany({ _id: { $in: voucherIds } }),
    // The ledger and audit log are append-only through their models. Sample entries are
    // removed through the raw collection, restricted to the sample IDs only.
    () => InventoryMovement.collection.deleteMany({ variantId: { $in: variantIds } }),
    () => ProductVariant.deleteMany({ _id: { $in: variantIds } }),
    () => Product.deleteMany({ _id: { $in: productIds } }),
    () => Category.deleteMany({ _id: { $in: oid(ids.categories) } }),
    () => AuditLog.collection.deleteMany({ entityId: { $in: allIds } }),
    () => User.deleteMany({ _id: { $in: userIds }, role: 'customer' }),
  ];
  let deleted = 0;
  for (const step of steps) deleted += (await step()).deletedCount ?? 0;

  for (const publicId of ids.images ?? []) {
    if (!publicId) continue;
    try {
      await services.storage.remove(publicId);
    } catch (err) {
      logger.warn({ publicId, message: err.message }, 'Could not delete an image file');
    }
  }
  services.categoriesService.invalidate?.();
  await Manifest().deleteOne({ _id: MANIFEST_ID });
  await writeFile(CREDENTIALS_FILE, '').catch(() => {});
  logger.info(`Removed sample data (${deleted} documents)`);
}

async function main() {
  const { values } = parseArgs({ options: { remove: { type: 'boolean', default: false } } });
  const config = loadEnv();
  if (config.isProduction) {
    throw new Error('Refusing to touch a production database (NODE_ENV=production).');
  }
  const logger = createLogger({ level: 'info' });
  await connectDatabase({ uri: config.mongodbUri, isProduction: false, logger });
  const services = createServices({
    config,
    logger,
    // No emails for sample orders, and no payment gateway calls.
    emailService: { delivers: false, async send() {}, async verify() {} },
    paymentProvider: null,
  });
  try {
    if (values.remove) await remove(services, logger);
    else await seed(services, logger);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  // Message only: never print connection strings or stack traces with config.
  console.error(`seed-sample failed: ${err.message}`);
  process.exitCode = 1;
});
