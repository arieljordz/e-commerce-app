import { damaged } from './backup.format.js';

const NOTE = 'Cancelled because a backup was restored before it was paid';

/**
 * Ends everything that was "in progress" when the backup was made, so nothing resumes by
 * accident. Works on the loaded copy, before it goes live. Same outcome as the payment expiry
 * job (payments.service.js): unpaid online orders are cancelled, with their stock and voucher
 * use given back. Returns the numbers of those orders.
 */
export async function resetInProgress(temps, now = new Date()) {
  const cancelled = [];
  const orders = await temps.orders
    .find({ status: 'pending_payment' })
    .project({ orderNumber: 1, userId: 1, items: 1, voucherSnapshot: 1 })
    .toArray();
  for (const order of orders) {
    await temps.orders.updateOne(
      { _id: order._id },
      {
        $set: {
          status: 'cancelled',
          paymentStatus: 'expired',
          cancellation: { at: now, actorType: 'system', reason: NOTE },
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: 'cancelled',
            paymentStatus: 'expired',
            at: now,
            actorType: 'system',
            actorId: null,
            note: NOTE,
          },
        },
      },
    );
    for (const item of order.items) await returnStock(temps, order, item, now);
    const voucherId = order.voucherSnapshot?.voucherId;
    if (voucherId) {
      await temps.vouchers.updateOne(
        { _id: voucherId, usageCount: { $gt: 0 } },
        { $inc: { usageCount: -1 } },
      );
      await temps.voucherUsages.updateOne(
        { voucherId, userId: order.userId, count: { $gt: 0 } },
        { $inc: { count: -1 } },
      );
    }
    cancelled.push(order.orderNumber);
  }

  await temps.payments.updateMany(
    { status: { $in: ['created', 'pending'] } },
    { $set: { status: 'expired', updatedAt: now } },
  );
  // Old checkout pages must not be offered again.
  await temps.payments.updateMany(
    { checkoutUrl: { $type: 'string' } },
    { $set: { checkoutUrl: null } },
  );
  // Received but not applied yet. If the gateway sends it again, it is handled as a new one.
  await temps.paymentEvents.updateMany(
    { processingStatus: 'received' },
    { $set: { processingStatus: 'failed', failureReason: 'Interrupted by a restore' } },
  );
  return cancelled;
}

async function returnStock(temps, order, item, now) {
  // The same key as inventoryService.returnForOrder, so stock can only come back once.
  const dedupeKey = `order_cancelled:${order._id}:${item.variantId}`;
  if (await temps.inventorymovements.findOne({ dedupeKey }, { projection: { _id: 1 } })) return;
  const variant = await temps.productvariants.findOneAndUpdate(
    { _id: item.variantId },
    { $inc: { stockOnHand: item.quantity } },
    { returnDocument: 'after' },
  );
  if (!variant) throw damaged('An unpaid order contains an unknown product.');
  await temps.inventorymovements.insertOne({
    variantId: variant._id,
    productId: variant.productId,
    sku: variant.sku,
    type: 'order_cancelled',
    quantityDelta: item.quantity,
    stockAfter: variant.stockOnHand,
    referenceType: 'order',
    referenceId: order._id,
    reason: `Order ${order.orderNumber}`,
    actorId: null,
    dedupeKey,
    createdAt: now,
    __v: 0,
  });
}
