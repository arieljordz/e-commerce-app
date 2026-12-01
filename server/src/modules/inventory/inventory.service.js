import mongoose from 'mongoose';
import { InventoryMovement } from './inventoryMovement.model.js';
import { ProductVariant } from '../products/productVariant.model.js';
import { Product } from '../products/product.model.js';
import { User } from '../users/user.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { pageMeta } from '../../utils/schemas.js';

function toMovementDto(movement, { productNames, actorEmails }) {
  return {
    id: String(movement._id),
    variantId: String(movement.variantId),
    productId: String(movement.productId),
    productName: productNames.get(String(movement.productId)) ?? null,
    sku: movement.sku,
    type: movement.type,
    quantityDelta: movement.quantityDelta,
    stockAfter: movement.stockAfter,
    reason: movement.reason ?? null,
    referenceType: movement.referenceType ?? null,
    referenceId: movement.referenceId ? String(movement.referenceId) : null,
    actorEmail: movement.actorId ? (actorEmails.get(String(movement.actorId)) ?? null) : null,
    createdAt: movement.createdAt,
  };
}

async function namesFor(productIds) {
  const products = await Product.find({ _id: { $in: productIds } })
    .select('name status')
    .lean();
  return new Map(products.map((p) => [String(p._id), p]));
}

/**
 * Stock changes and their ledger entries. Rule for every stock change: a
 * conditional update that cannot take stock below zero, plus the movement
 * record, in one transaction.
 */
export function createInventoryService({ auditLogs } = {}) {
  /** Records the opening stock of newly created variants (inside the caller's transaction). */
  async function recordInitialStock(entries, { actorId, session }) {
    const movements = entries
      .filter(({ variant }) => variant.stockOnHand > 0)
      .map(({ variant }) => ({
        variantId: variant._id,
        productId: variant.productId,
        sku: variant.sku,
        type: 'initial',
        quantityDelta: variant.stockOnHand,
        stockAfter: variant.stockOnHand,
        actorId,
      }));
    if (movements.length) await InventoryMovement.insertMany(movements, { session });
    return movements.length;
  }

  /**
   * Admin restock (positive) or correction (either sign). Concurrent
   * adjustments are safe: each one is a single conditional $inc, so stock
   * never goes below zero and every movement's stockAfter is exact.
   */
  async function adjust({ variantId, quantityDelta, type, reason }, { actor, context }) {
    if (type === 'restock' && quantityDelta <= 0) {
      throw ApiError.validation([
        { path: 'quantityDelta', message: 'A restock must add stock (use a positive number)' },
      ]);
    }

    const result = await mongoose.connection.transaction(async (session) => {
      const filter = { _id: variantId };
      if (quantityDelta < 0) filter.stockOnHand = { $gte: -quantityDelta };
      const variant = await ProductVariant.findOneAndUpdate(
        filter,
        { $inc: { stockOnHand: quantityDelta } },
        { returnDocument: 'after', session },
      );
      if (!variant) {
        const exists = await ProductVariant.findById(variantId)
          .select('stockOnHand')
          .session(session);
        if (!exists) throw ApiError.notFound('Variant not found');
        throw ApiError.conflict(
          'INSUFFICIENT_STOCK',
          `Only ${exists.stockOnHand} in stock; stock cannot go below zero`,
          { stockOnHand: exists.stockOnHand },
        );
      }

      const [movement] = await InventoryMovement.create(
        [
          {
            variantId: variant._id,
            productId: variant.productId,
            sku: variant.sku,
            type,
            quantityDelta,
            stockAfter: variant.stockOnHand,
            reason,
            actorId: actor.id,
          },
        ],
        { session },
      );
      await auditLogs.record(
        {
          actor,
          action: 'inventory.adjusted',
          entityType: 'productVariant',
          entityId: variant._id,
          summary: `${type === 'restock' ? 'Restocked' : 'Adjusted'} ${variant.sku} by ${quantityDelta > 0 ? '+' : ''}${quantityDelta}`,
          changes: {
            before: { stockOnHand: variant.stockOnHand - quantityDelta },
            after: { stockOnHand: variant.stockOnHand, reason },
          },
        },
        context,
        { session },
      );
      return { variant, movement };
    });

    const products = await namesFor([result.variant.productId]);
    return {
      variant: {
        id: String(result.variant._id),
        sku: result.variant.sku,
        stockOnHand: result.variant.stockOnHand,
      },
      movement: toMovementDto(result.movement, {
        productNames: new Map([...products].map(([id, p]) => [id, p.name])),
        actorEmails: new Map([[String(actor.id), actor.email]]),
      }),
    };
  }

  async function listMovements({ variantId, type, page, limit }) {
    const filter = {};
    if (variantId) filter.variantId = variantId;
    if (type) filter.type = type;
    const [movements, total] = await Promise.all([
      InventoryMovement.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      InventoryMovement.countDocuments(filter),
    ]);
    const products = await namesFor([...new Set(movements.map((m) => String(m.productId)))]);
    const actorIds = [...new Set(movements.filter((m) => m.actorId).map((m) => String(m.actorId)))];
    const actors = await User.find({ _id: { $in: actorIds } })
      .select('email')
      .lean();
    const lookups = {
      productNames: new Map([...products].map(([id, p]) => [id, p.name])),
      actorEmails: new Map(actors.map((a) => [String(a._id), a.email])),
    };
    return {
      data: movements.map((m) => toMovementDto(m, lookups)),
      meta: pageMeta({ page, limit }, total),
    };
  }

  /**
   * Active variants at or below their low-stock level, emptiest first.
   * Archived products are left out. The variants collection is small in v1,
   * so this $expr scan needs no dedicated index.
   */
  async function lowStock({ page, limit }) {
    const archived = await Product.find({ status: 'archived' }).distinct('_id');
    const filter = {
      isActive: true,
      productId: { $nin: archived },
      $expr: { $lte: ['$stockOnHand', '$lowStockThreshold'] },
    };
    const [variants, total] = await Promise.all([
      ProductVariant.find(filter)
        .sort({ stockOnHand: 1, sku: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ProductVariant.countDocuments(filter),
    ]);
    const products = await namesFor([...new Set(variants.map((v) => String(v.productId)))]);
    return {
      data: variants.map((v) => ({
        variantId: String(v._id),
        productId: String(v.productId),
        productName: products.get(String(v.productId))?.name ?? null,
        productStatus: products.get(String(v.productId))?.status ?? null,
        sku: v.sku,
        optionValues: v.optionValues.map(({ name, value }) => ({ name, value })),
        stockOnHand: v.stockOnHand,
        lowStockThreshold: v.lowStockThreshold,
      })),
      meta: pageMeta({ page, limit }, total),
    };
  }

  /**
   * Takes stock for a new order inside the caller's transaction. Each line is one
   * conditional decrement (active variant, enough stock), so concurrent orders can
   * never oversell; the first line that fails aborts the whole order.
   * Also locks the SKU (hasBeenOrdered). Returns the decremented variants.
   */
  async function takeForOrder({ orderId, orderNumber, lines }, { session }) {
    const movements = [];
    for (const { variantId, quantity } of lines) {
      const variant = await ProductVariant.findOneAndUpdate(
        { _id: variantId, isActive: true, stockOnHand: { $gte: quantity } },
        { $inc: { stockOnHand: -quantity }, $set: { hasBeenOrdered: true } },
        { returnDocument: 'after', session },
      ).lean();
      if (!variant) {
        throw ApiError.conflict('OUT_OF_STOCK', 'An item in your cart just sold out', {
          variantId: String(variantId),
        });
      }
      movements.push({
        variantId: variant._id,
        productId: variant.productId,
        sku: variant.sku,
        type: 'order_placed',
        quantityDelta: -quantity,
        stockAfter: variant.stockOnHand,
        referenceType: 'order',
        referenceId: orderId,
        reason: `Order ${orderNumber}`,
        dedupeKey: `order_placed:${orderId}:${variant._id}`,
      });
    }
    await InventoryMovement.insertMany(movements, { session });
  }

  /**
   * Returns an order's stock (cancellation or confirmed return) inside the caller's
   * transaction. The movement's unique dedupeKey means a retried or concurrent
   * call cannot restock the same order line twice.
   */
  async function returnForOrder({ orderId, orderNumber, items, type, actorId }, { session }) {
    for (const item of items) {
      const dedupeKey = `${type}:${orderId}:${item.variantId}`;
      if (await InventoryMovement.exists({ dedupeKey }).session(session)) continue;
      const variant = await ProductVariant.findOneAndUpdate(
        { _id: item.variantId },
        { $inc: { stockOnHand: item.quantity } },
        { returnDocument: 'after', session },
      ).lean();
      if (!variant) continue; // ordered variants are never deleted; nothing to return to
      await InventoryMovement.create(
        [
          {
            variantId: variant._id,
            productId: variant.productId,
            sku: variant.sku,
            type,
            quantityDelta: item.quantity,
            stockAfter: variant.stockOnHand,
            referenceType: 'order',
            referenceId: orderId,
            reason: `Order ${orderNumber}`,
            actorId: actorId ?? null,
            dedupeKey,
          },
        ],
        { session },
      );
    }
  }

  return { recordInitialStock, adjust, takeForOrder, returnForOrder, listMovements, lowStock };
}
