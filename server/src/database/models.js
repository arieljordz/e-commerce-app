// Every Mongoose model, for index management scripts and tests.
import { User } from '../modules/users/user.model.js';
import { Session } from '../modules/auth/session.model.js';
import { PasswordResetToken } from '../modules/auth/passwordResetToken.model.js';
import { AuditLog } from '../modules/audit-logs/auditLog.model.js';
import { Category } from '../modules/categories/category.model.js';
import { Product } from '../modules/products/product.model.js';
import { ProductVariant } from '../modules/products/productVariant.model.js';
import { InventoryMovement } from '../modules/inventory/inventoryMovement.model.js';
import { Cart } from '../modules/cart/cart.model.js';
import { Wishlist } from '../modules/wishlist/wishlist.model.js';
import { Address } from '../modules/addresses/address.model.js';
import { StoreSettings } from '../modules/settings/storeSettings.model.js';
import { Order } from '../modules/orders/order.model.js';
import { Payment } from '../modules/payments/payment.model.js';
import { PaymentEvent } from '../modules/payments/paymentEvent.model.js';
import { Voucher, VoucherUsage } from '../modules/vouchers/voucher.model.js';
import { Review } from '../modules/reviews/review.model.js';
import { Notification } from '../modules/notifications/notification.model.js';

export const models = [
  User,
  Session,
  PasswordResetToken,
  AuditLog,
  Category,
  Product,
  ProductVariant,
  InventoryMovement,
  Cart,
  Wishlist,
  Address,
  StoreSettings,
  Order,
  Payment,
  PaymentEvent,
  Voucher,
  VoucherUsage,
  Review,
  Notification,
];
