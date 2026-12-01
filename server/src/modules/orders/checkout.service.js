import mongoose from 'mongoose';
import { Cart } from '../cart/cart.model.js';
import { ProductVariant } from '../products/productVariant.model.js';
import { Product } from '../products/product.model.js';
import { Address, toAddressSnapshot } from '../addresses/address.model.js';
import { Order } from './order.model.js';
import { generateOrderNumber } from './orderNumber.js';
import { toCustomerOrder } from './orders.dto.js';
import { toPaymentDto } from '../payments/payment.model.js';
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

// E-wallet limits per transaction (PayMongo e-wallet docs): ₱1.00 – ₱100,000.00.
export const ONLINE_MIN_CENTAVOS = 100;
export const ONLINE_MAX_CENTAVOS = 10_000_000;

function paymentOptions(totalCentavos, settings, onlineConfigured) {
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
  let online = { method: 'online', available: true, reason: null, channels: ['gcash', 'maya'] };
  if (!onlineConfigured || !settings.onlinePaymentEnabled) {
    online = { method: 'online', available: false, reason: 'Online payment is not available yet' };
  } else if (totalCentavos < ONLINE_MIN_CENTAVOS || totalCentavos > ONLINE_MAX_CENTAVOS) {
    online = {
      method: 'online',
      available: false,
      code: 'ONLINE_LIMIT_EXCEEDED',
      reason: 'GCash and Maya accept ₱1.00 to ₱100,000.00 per payment',
    };
  }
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
  vouchersService,
  paymentsService,
  emailService,
  logger,
  appUrl,
}) {
  const onlineConfigured = Boolean(paymentsService?.providerKey);

  /**
   * Prices the current cart. Returns the quote plus `problems` that would stop
   * the order (empty cart, unavailable or short items, missing address, payment
   * method not allowed). Makes no writes.
   */
  async function quote(
    userId,
    { addressId, paymentMethod, paymentChannel, voucherCode },
    { session } = {},
  ) {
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
    // One voucher per order, on the item subtotal only (BUSINESS_RULES › Vouchers).
    let voucher = null;
    let discountCentavos = 0;
    if (voucherCode && lines.length) {
      const result = await vouchersService.evaluate(voucherCode, userId, subtotalCentavos, {
        session,
      });
      if (result.problem) problems.push(result.problem);
      else ({ voucher, discountCentavos } = result);
    }
    const shippingFeeCentavos = lines.length
      ? shippingFeeFor(subtotalCentavos - discountCentavos, settings)
      : 0;
    const totalCentavos = subtotalCentavos - discountCentavos + shippingFeeCentavos;
    const availablePaymentMethods = paymentOptions(totalCentavos, settings, onlineConfigured);

    if (paymentMethod) {
      const option = availablePaymentMethods.find((o) => o.method === paymentMethod);
      if (!option?.available) {
        problems.push({
          code: option?.code ?? 'PAYMENT_METHOD_UNAVAILABLE',
          message: option?.reason ?? 'That payment method is not available',
        });
      } else if (paymentMethod === 'online' && !paymentChannel) {
        problems.push({ code: 'PAYMENT_CHANNEL_REQUIRED', message: 'Choose GCash or Maya' });
      }
    }

    return {
      lines,
      address,
      settings,
      subtotalCentavos,
      discountCentavos,
      voucher,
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
      voucher: q.voucher
        ? {
            code: q.voucher.code,
            description: q.voucher.description ?? null,
            discountCentavos: q.discountCentavos,
          }
        : null,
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
   * Places an order from the current cart. In one transaction: re-quote,
   * check the total the customer confirmed, take stock (conditional, cannot
   * oversell), write movements, create the order snapshot, empty the cart.
   * COD orders are `placed` at once; online orders wait in `pending_payment`
   * for the hold period while the customer pays at the gateway (opened after
   * the transaction commits).
   */
  async function placeOrder(user, body, idempotencyKey) {
    const { addressId, paymentMethod, customerNote = null, expectedTotalCentavos } = body;
    const paymentChannel = paymentMethod === 'online' ? (body.paymentChannel ?? null) : null;
    const voucherCode = body.voucherCode ? body.voucherCode.toUpperCase() : null;
    const requestHash = sha256(
      JSON.stringify({
        addressId,
        paymentMethod,
        paymentChannel,
        voucherCode,
        customerNote,
        expectedTotalCentavos,
      }),
    );
    const replay = await findReplay(user._id, idempotencyKey, requestHash);
    if (replay) return withPayment(replay, true);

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
        if (winner) return withPayment(winner, true);
        // Order number collision (rare): try again with a new number.
        const duplicateOrderNumber =
          err?.code === 11000 &&
          JSON.stringify(err.keyPattern ?? err.message).includes('orderNumber');
        if (!duplicateOrderNumber || attempt >= 3) throw err;
      }
    }

    if (created.paymentMethod === 'online') {
      // Confirmation is emailed once the payment is verified (payments service).
      const payment = await paymentsService.startAttempt(created);
      const order = await Order.findById(created._id).lean();
      return { order: toCustomerOrder(order), payment, replayed: false };
    }
    try {
      await emailService.send(orderConfirmationEmail({ order: created, appUrl }));
    } catch (err) {
      // The order stands; a failed email must not undo it.
      logger?.error({ err, orderNumber: created.orderNumber }, 'Order confirmation email failed');
    }
    return { order: toCustomerOrder(created), payment: null, replayed: false };
  }

  /** A replayed request also gets the order's current payment attempt. */
  async function withPayment(order, replayed) {
    const payment =
      order.paymentMethod === 'online' ? await paymentsService.latestAttempt(order._id) : null;
    return { order: toCustomerOrder(order), payment: toPaymentDto(payment), replayed };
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
    // Counts against the voucher's limits in this transaction (conditional updates).
    if (q.voucher) await vouchersService.redeem(q.voucher, user._id, { session });
    await inventoryService.takeForOrder(
      {
        orderId,
        orderNumber,
        lines: q.lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
      },
      { session },
    );

    const now = new Date();
    const online = body.paymentMethod === 'online';
    const status = online ? 'pending_payment' : 'placed';
    const paymentStatus = online ? 'pending' : 'unpaid';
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
          voucherSnapshot: q.voucher
            ? {
                voucherId: q.voucher._id,
                code: q.voucher.code,
                type: q.voucher.type,
                amountCentavos: q.voucher.amountCentavos ?? null,
                percentBasisPoints: q.voucher.percentBasisPoints ?? null,
                maxDiscountCentavos: q.voucher.maxDiscountCentavos ?? null,
                discountCentavos: q.discountCentavos,
              }
            : undefined,
          shippingAddressSnapshot: toAddressSnapshot(q.address),
          paymentMethod: body.paymentMethod,
          paymentChannel: online ? body.paymentChannel : null,
          paymentDueAt: online
            ? new Date(now.getTime() + q.settings.onlinePaymentHoldMinutes * 60_000)
            : undefined,
          status,
          paymentStatus,
          statusHistory: [
            {
              status,
              paymentStatus,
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
