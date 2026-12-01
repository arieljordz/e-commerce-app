import { CUSTOMER_CANCELLABLE } from './order.model.js';

const item = (line) => ({
  productId: String(line.productId),
  variantId: String(line.variantId),
  sku: line.sku,
  productName: line.productName,
  variantLabel: line.variantLabel ?? null,
  selectedOptions: (line.selectedOptions ?? []).map(({ name, value }) => ({ name, value })),
  imageUrl: line.imageUrl ?? null,
  unitPriceCentavos: line.unitPriceCentavos,
  compareAtPriceCentavos: line.compareAtPriceCentavos ?? null,
  quantity: line.quantity,
  lineTotalCentavos: line.lineTotalCentavos,
});

/** A customer's view of their order. Admin notes and internal keys are never included. */
export function toCustomerOrder(order) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    paymentChannel: order.paymentChannel ?? null,
    items: order.items.map(item),
    currency: order.currency,
    subtotalCentavos: order.subtotalCentavos,
    discountCentavos: order.discountCentavos,
    shippingFeeCentavos: order.shippingFeeCentavos,
    totalCentavos: order.totalCentavos,
    voucher: order.voucherSnapshot
      ? {
          code: order.voucherSnapshot.code,
          discountCentavos: order.voucherSnapshot.discountCentavos,
        }
      : null,
    shippingAddress: order.shippingAddressSnapshot,
    customerNote: order.customerNote ?? null,
    shipment: order.shipment
      ? {
          courierName: order.shipment.courierName ?? null,
          trackingReference: order.shipment.trackingReference ?? null,
          shippedAt: order.shipment.shippedAt ?? null,
          deliveredAt: order.shipment.deliveredAt ?? null,
        }
      : null,
    cancellation: order.cancellation?.at
      ? {
          at: order.cancellation.at,
          by: order.cancellation.actorType,
          reason: order.cancellation.reason ?? null,
        }
      : null,
    // The customer timeline: who acted is shown only as customer/store.
    timeline: order.statusHistory.map((entry) => ({
      status: entry.status,
      paymentStatus: entry.paymentStatus,
      at: entry.at,
      by: entry.actorType,
      note: entry.note ?? null,
    })),
    canCancel: CUSTOMER_CANCELLABLE.includes(order.status),
    // Online orders: when the unpaid hold ends.
    paymentDueAt: order.status === 'pending_payment' ? (order.paymentDueAt ?? null) : null,
    placedAt: order.placedAt,
  };
}

export function toOrderSummary(order) {
  const [first] = order.items;
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    totalCentavos: order.totalCentavos,
    currency: order.currency,
    itemCount: order.items.reduce((total, line) => total + line.quantity, 0),
    firstItem: first ? { productName: first.productName, imageUrl: first.imageUrl ?? null } : null,
    lineCount: order.items.length,
    placedAt: order.placedAt,
  };
}

/** Admin queue row. */
export function toAdminOrderSummary(order) {
  return {
    ...toOrderSummary(order),
    paymentChannel: order.paymentChannel ?? null,
    customer: {
      name: order.customerSnapshot?.name ?? null,
      email: order.customerSnapshot?.email ?? null,
    },
  };
}

/** Admin detail: everything the customer sees plus internal fields. */
export function toAdminOrder(order) {
  const { timeline, canCancel, ...customerView } = toCustomerOrder(order);
  return {
    ...customerView,
    id: String(order._id),
    customer: {
      id: String(order.userId),
      name: order.customerSnapshot?.name ?? null,
      email: order.customerSnapshot?.email ?? null,
      phone: order.customerSnapshot?.phone ?? null,
    },
    paymentDueAt: order.paymentDueAt ?? null,
    adminNote: order.adminNote ?? null,
    voucher: order.voucherSnapshot
      ? {
          code: order.voucherSnapshot.code,
          type: order.voucherSnapshot.type,
          discountCentavos: order.voucherSnapshot.discountCentavos,
        }
      : null,
    codCollection: order.codCollection
      ? {
          amountCentavos: order.codCollection.amountCentavos,
          collectedAt: order.codCollection.collectedAt,
        }
      : null,
    shippingFeeAdjustments: (order.shippingFeeAdjustments ?? []).map((a) => ({
      fromCentavos: a.fromCentavos,
      toCentavos: a.toCentavos,
      reason: a.reason,
      at: a.at,
    })),
    refunds: (order.refunds ?? []).map((r) => ({
      amountCentavos: r.amountCentavos,
      providerReference: r.providerReference,
      reason: r.reason,
      at: r.at,
    })),
    timeline: timeline.map((entry, i) => ({
      ...entry,
      actorId: order.statusHistory[i].actorId ? String(order.statusHistory[i].actorId) : null,
    })),
    customerCanCancel: canCancel,
    createdAt: order.createdAt,
  };
}
