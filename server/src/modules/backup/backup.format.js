import { createGunzip } from 'node:zlib';
import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { User } from '../users/user.model.js';
import { Address } from '../addresses/address.model.js';
import { Category } from '../categories/category.model.js';
import { Product } from '../products/product.model.js';
import { ProductVariant } from '../products/productVariant.model.js';
import { Voucher, VoucherUsage } from '../vouchers/voucher.model.js';
import { Order } from '../orders/order.model.js';
import { Payment } from '../payments/payment.model.js';
import { PaymentEvent } from '../payments/paymentEvent.model.js';
import { InventoryMovement } from '../inventory/inventoryMovement.model.js';
import { Review } from '../reviews/review.model.js';
import { Cart } from '../cart/cart.model.js';
import { Wishlist } from '../wishlist/wishlist.model.js';
import { Notification } from '../notifications/notification.model.js';
import { StoreSettings } from '../settings/storeSettings.model.js';
import { AuditLog } from '../audit-logs/auditLog.model.js';

export const { EJSON } = mongoose.mongo.BSON;

// A backup is gzipped JSON Lines: a header, then one [tableName, record] per line. Records are
// canonical Extended JSON, which keeps every BSON type (dates, ids, int/double/decimal, binary).
export const APP_ID = 'ecommerce-store';

/**
 * Raise this when a model changes so that older records no longer fit, and add the change to
 * UPGRADES under the OLD number. Missing fields that have a default are filled in for you.
 */
export const FORMAT_VERSION = 1;
/** { [fromVersion]: (tableName, record) => record | null (leave it out) } */
export const UPGRADES = {};

const MB = 1024 * 1024;
/** Limits for files uploaded to the admin page. The server command has only a line limit. */
export const UPLOAD_LIMITS = Object.freeze({
  maxFileBytes: 100 * MB,
  maxUnzippedBytes: 400 * MB,
  maxLineBytes: 4 * MB,
});
export const COMMAND_LIMITS = Object.freeze({
  maxFileBytes: Infinity,
  maxUnzippedBytes: Infinity,
  maxLineBytes: 64 * MB,
});

const table = (model, label, refs = {}) => ({
  name: model.collection.collectionName,
  label,
  model,
  refs: Object.entries(refs).map(([path, target]) => [path, target.collection.collectionName]),
});

/**
 * Everything a backup holds, parents first. `refs` are the links that must lead to a record in
 * the same file. Left out on purpose: products in carts, wishlists and order snapshots, and who
 * did something (actorId). The app copes with those pointing at something that is gone.
 * A new model must be added here or to NOT_BACKED_UP (backup.test.js checks).
 */
export const TABLES = [
  table(User, 'Customers'),
  table(Address, 'Addresses', { userId: User }),
  table(Category, 'Categories', { parentId: Category }),
  table(Product, 'Products', { categoryIds: Category }),
  table(ProductVariant, 'Product variants', { productId: Product }),
  table(Voucher, 'Vouchers'),
  table(VoucherUsage, 'Voucher uses', { voucherId: Voucher, userId: User }),
  table(Order, 'Orders', { userId: User }),
  table(Payment, 'Payments', { orderId: Order }),
  table(PaymentEvent, 'Payment events'),
  table(InventoryMovement, 'Stock movements', { productId: Product, variantId: ProductVariant }),
  table(Review, 'Reviews', { productId: Product, userId: User, orderId: Order }),
  table(Cart, 'Carts', { userId: User }),
  table(Wishlist, 'Wishlists', { userId: User }),
  table(Notification, 'Notifications', { userId: User }),
  table(StoreSettings, 'Store settings'),
  table(AuditLog, 'Audit log entries'),
];
export const USERS = User.collection.collectionName;
export const NOT_BACKED_UP = Object.freeze([
  'sessions',
  'passwordresettokens',
  'sampleDataManifest',
  'maintenance',
]);

/** A file that cannot be restored. Messages name tables and fields, never their contents. */
export const badFile = (code, message) => new ApiError(422, code, message);
export const damaged = (detail = '') =>
  badFile('BACKUP_DAMAGED', `The backup file is damaged or cut off. ${detail}`.trim());
export const notABackup = () => badFile('NOT_A_BACKUP', 'This is not a backup file of this store.');
export const tooLarge = () =>
  badFile('BACKUP_TOO_LARGE', 'The backup is too large to restore here. Use the server command.');
const lineTooLong = () => badFile('BACKUP_LINE_TOO_LONG', 'A line in the backup file is too long.');

/** Unzips a backup file and yields its lines. Nothing larger than one line is kept in memory. */
export async function* readLines(source, { maxUnzippedBytes, maxLineBytes }) {
  const gunzip = createGunzip();
  source.on('error', (err) => gunzip.destroy(err));
  source.pipe(gunzip);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = [];
  let pendingBytes = 0;
  let total = 0;
  try {
    for await (const chunk of gunzip) {
      total += chunk.length;
      if (total > maxUnzippedBytes) throw tooLarge();
      let start = 0;
      for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, start)) {
        if (pendingBytes + end - start > maxLineBytes) throw lineTooLong();
        pending.push(chunk.subarray(start, end));
        yield decode(decoder, Buffer.concat(pending));
        pending = [];
        pendingBytes = 0;
        start = end + 1;
      }
      if (start < chunk.length) {
        pending.push(chunk.subarray(start));
        pendingBytes += chunk.length - start;
        if (pendingBytes > maxLineBytes) throw lineTooLong();
      }
    }
  } catch (err) {
    if (typeof err?.code === 'string' && err.code.startsWith('Z_')) {
      if (source.bytesRead === 0) return; // an empty file: no lines
      throw total === 0 && err.code === 'Z_DATA_ERROR' ? notABackup() : damaged();
    }
    throw err;
  } finally {
    source.destroy();
    gunzip.destroy();
  }
  if (pendingBytes) throw damaged('The last line is incomplete.');
}

function decode(decoder, bytes) {
  try {
    return decoder.decode(bytes);
  } catch {
    throw damaged('It contains invalid text.');
  }
}
