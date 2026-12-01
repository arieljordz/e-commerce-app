import mongoose from 'mongoose';
import { Cart } from '../cart/cart.model.js';
import { ProductVariant } from '../products/productVariant.model.js';
import { Product } from '../products/product.model.js';
import { Address, toAddressSnapshot } from '../addresses/address.model.js';
import { Order } from './order.model.js';
import { generateOrderNumber } from './orderNumber.js';
import { toCustomerOrder } from './orders.dto.js';
import { orderConfirmationEmail } from '../../integrations/email/templates.js';
import { ApiError } from '../../utils/ApiError.js';
import { multiplyCentavos, sumCentavos } from '../../utils/money.js';
import { sha256 } from '../../utils/crypto.js';

const variantLabel = (optionValues) => optionValues.map((o) => o.value).join(' / ') || null;

/** Shipping for a subtotal under the flat-fee policy (BUSINESS_RULES › Shipping). */
export function shippingFeeFor(subtotalAfterDiscount, settings) {
  const threshold = settings.freeShippingThresholdCentavos;
  if (threshold != null && subtotalAfterDiscount >= threshold) return 0;
  return settings.shippingFeeCentavos;
}

function paymentOptions(totalCentavos, settings) {
  let cod = { method: 'cod', available: true, reason: null };
  if (!settings.codEnabled) {
    cod = { ...cod, available: false, reason: 'Cash on delivery is not offered right now' };
  } else if (totalCentavos > settings.codMaxOrderTotalCentavos) {
    cod = {
      ...cod,
      available: false,
      code: 'COD_LIMIT_EXCEEDED',
      reason: 'Order total is above the cash on delivery limit',
      limitCentavos: settings.codMaxOrderTotalCentavos,
    };
  }
  // Online payment (GCash/Maya) arrives in Phase 5 with the payment gateway.
  const online = {
    method: 'online',
    available: false,
    reason: 'Online payment is not available yet',
  };
  return [cod, online];
}

/**
 * Checkout: prices, shipping and stock are always computed here from the
 * catalogue, the customer's cart and store settings. Nothing about price or
 * stock is taken from the client.
 */
export function createCheckoutService({
  storeSettingsService,
  inventoryService,
  emailService,
  logger,
  appUrl,
}) {
  /**
   * Prices the current cart. Returns the quote plus `problems` that would stop
   * the order (empty cart, unavailable or short items, missing address, payment
   * method not allowed). Makes no writes.
   */
  async function quote(userId, { addressId, paymentMethod }, { session } = {}) {
    const problems = [];
    const settings = await storeSettingsService.get();
    const cart = await Cart.findOne({ userId })
      .session(session ?? null)
      .lean();
    const items = cart?.items ?? [];
    if (!items.length) problems.push({ code: 'CART_EMPTY', message: 'Your cart is empty' });

    const variants = await ProductVariant.find({ _id: { $in: items.map((i) => i.variantId) } })
      .session(session ?? null)
      .lean();
    const products = await Product.find({ _id: { $in: variants.map((v) => v.productId) } })
      .select('name status images')
      .session(session ?? null)
      .lean();
    const variantById = new Map(variants.map((v) => [String(v._id), v]));
    const productById = new Map(products.map((p) => [String(p._id), p]));

    const lines = [];
    for (const item of items) {
      const variant = variantById.get(String(item.variantId));
      const product = variant && productById.get(String(variant.productId));
      if (!variant || !product || !variant.isActive || product.status !== 'active') {
        problems.push({
          code: 'PRODUCT_UNAVAILABLE',
          variantId: String(item.variantId),
          message: `${product?.name ?? 'An item'} is no longer available. Remove it from your cart.`,
        });
        continue;
      }
      if (variant.stockOnHand < item.quantity) {
        problems.push({
          code: 'OUT_OF_STOCK',
          variantId: String(variant._id),
          available: variant.stockOnHand,
          message:
            variant.stockOnHand === 0
              ? `${product.name} (${variant.sku}) is out of stock`
              : `Only ${variant.stockOnHand} of ${product.name} (${variant.sku}) left`,
        });
        continue;
      }
      lines.push({
        productId: variant.productId,
        variantId: variant._id,
        sku: variant.sku,
        productName: product.name,
        variantLabel: variantLabel(variant.optionValues),
        selectedOptions: variant.optionValues.map(({ name, value }) => ({ name, value })),
        imageUrl: product.images?.[0]?.url ?? null,
        unitPriceCentavos: variant.priceCentavos,
        compareAtPriceCentavos: variant.compareAtPriceCentavos ?? null,
        quantity: item.quantity,
        lineTotalCentavos: multiplyCentavos(variant.priceCentavos, item.quantity),
      });
    }

    let address = null;
    if (addressId) {
      address = await Address.findOne({ _id: addressId, userId })
        .session(session ?? null)
        .lean();
      if (!address) {
        problems.push({ code: 'ADDRESS_NOT_FOUND', message: 'Choose a saved shipping address' });
      }
    }

    const subtotalCentavos = sumCentavos(0, ...lines.map((line) => line.lineTotalCentavos));
    // Vouchers are not offered yet (BUSINESS_RULES › Vouchers; admin management in Phase 6).
    const discountCentavos = 0;
    const shippingFeeCentavos = lines.length
      ? shippingFeeFor(subtotalCentavos - discountCentavos, settings)
      : 0;
    const totalCentavos = subtotalCentavos - discountCentavos + shippingFeeCentavos;
    const availablePaymentMethods = paymentOptions(totalCentavos, settings);

    if (paymentMethod) {
      const option = availablePaymentMethods.find((o) => o.method === paymentMethod);
      if (!option?.available) {
        problems.push({
          code: option?.code ?? 'PAYMENT_METHOD_UNAVAILABLE',
          message: option?.reason ?? 'That payment method is not available',
        });
      }
    }

    return {
      lines,
      address,
      settings,
      subtotalCentavos,
      discountCentavos,
      shippingFeeCentavos,
      totalCentavos,
      currency: 'PHP',
      availablePaymentMethods,
      problems,
    };
  }

  async function preview(userId, body) {
    const q = await quote(userId, body);
    return {
      lines: q.lines.map((line) => ({
        variantId: String(line.variantId),
        productId: String(line.productId),
        productName: line.productName,
        sku: line.sku,
        variantLabel: line.variantLabel,
        selectedOptions: line.selectedOptions,
        imageUrl: line.imageUrl,
        unitPriceCentavos: line.unitPriceCentavos,
        quantity: line.quantity,
        lineTotalCentavos: line.lineTotalCentavos,
      })),
      subtotalCentavos: q.subtotalCentavos,
      discountCentavos: q.discountCentavos,
      shippingFeeCentavos: q.shippingFeeCentavos,
      totalCentavos: q.totalCentavos,
      currency: q.currency,
      freeShippingThresholdCentavos: q.settings.freeShippingThresholdCentavos ?? null,
      availablePaymentMethods: q.availablePaymentMethods,
      problems: q.problems,
    };
  }

  /** Same key + same request → the same order; same key + different request → 409. */
  async function findReplay(userId, idempotencyKey, requestHash) {
    const existing = await Order.findOne({ userId, idempotencyKey }).lean();
    if (!existing) return null;
    if (existing.idempotencyRequestHash !== requestHash) {
      throw ApiError.conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'This checkout key was already used for a different order. Reload the checkout page.',
      );
    }
    return existing;
  }

  /**
   * Places a COD order from the current cart. In one transaction: re-quote,
   * check the total the customer confirmed, take stock (conditional, cannot
   * oversell), write movements, create the order snapshot, empty the cart.
   */
  async function placeOrder(user, body, idempotencyKey) {
    const { addressId, paymentMethod, customerNote = null, expectedTotalCentavos } = body;
    const requestHash = sha256(
      JSON.stringify({ addressId, paymentMethod, customerNote, expectedTotalCentavos }),
    );
    const replay = await findReplay(user._id, idempotencyKey, requestHash);
    if (replay) return { order: toCustomerOrder(replay), replayed: true };

    let created;
    for (let attempt = 1; ; attempt += 1) {
      try {
        created = await mongoose.connection.transaction((session) =>
          placeInTransaction(user, body, { idempotencyKey, requestHash }, session),
        );
        break;
      } catch (err) {
        // A concurrent request with the same key may have won while this one failed
        // (duplicate key, or its cart was emptied by the winner): answer with that order.
        const winner = await findReplay(user._id, idempotencyKey, requestHash);
        if (winner) return { order: toCustomerOrder(winner), replayed: true };
        // Order number collision (rare): try again with a new number.
        const duplicateOrderNumber =
          err?.code === 11000 &&
          JSON.stringify(err.keyPattern ?? err.message).includes('orderNumber');
        if (!duplicateOrderNumber || attempt >= 3) throw err;
      }
    }

    try {
      await emailService.send(orderConfirmationEmail({ order: created, appUrl }));
    } catch (err) {
      // The order stands; a failed email must not undo it.
      logger?.error({ err, orderNumber: created.orderNumber }, 'Order confirmation email failed');
    }
    return { order: toCustomerOrder(created), replayed: false };
  }

  async function placeInTransaction(user, body, { idempotencyKey, requestHash }, session) {
    const q = await quote(user._id, body, { session });
    if (!body.addressId) {
      q.problems.push({ code: 'ADDRESS_NOT_FOUND', message: 'Choose a shipping address' });
    }
    if (q.problems.length) {
      const [first] = q.problems;
      throw ApiError.conflict(first.code, first.message, { problems: q.problems });
    }
    if (q.totalCentavos !== body.expectedTotalCentavos) {
      throw ApiError.conflict(
        'PRICE_CHANGED',
        'Your order total changed. Review the updated total and place the order again.',
        { totalCentavos: q.totalCentavos },
      );
    }

    const orderId = new mongoose.Types.ObjectId();
    const orderNumber = generateOrderNumber();
    await inventoryService.takeForOrder(
      {
        orderId,
        orderNumber,
        lines: q.lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
      },
      { session },
    );

    const now = new Date();
    const [order] = await Order.create(
      [
        {
          _id: orderId,
          orderNumber,
          userId: user._id,
          customerSnapshot: { name: user.name, email: user.email, phone: user.phone ?? null },
          items: q.lines,
          currency: 'PHP',
          subtotalCentavos: q.subtotalCentavos,
          discountCentavos: q.discountCentavos,
          shippingFeeCentavos: q.shippingFeeCentavos,
          totalCentavos: q.totalCentavos,
          shippingAddressSnapshot: toAddressSnapshot(q.address),
          paymentMethod: 'cod',
          status: 'placed',
          paymentStatus: 'unpaid',
          statusHistory: [
            {
              status: 'placed',
              paymentStatus: 'unpaid',
              at: now,
              actorType: 'customer',
              actorId: user._id,
              note: null,
            },
          ],
          customerNote: body.customerNote || null,
          idempotencyKey,
          idempotencyRequestHash: requestHash,
          placedAt: now,
        },
      ],
      { session },
    );
    await Cart.updateOne({ userId: user._id }, { $set: { items: [] } }, { session });
    return order.toObject();
  }

  return { quote, preview, placeOrder };
}
