import { Order, ORDER_STATUSES } from '../orders/order.model.js';
import { Review } from '../reviews/review.model.js';

// Orders that count as sales: confirmed and not cancelled (returned parcels still count
// as orders taken; refunds are tracked separately).
const SALE = { status: { $nin: ['cancelled', 'pending_payment'] } };
// COD money still out with the courier or not yet collected.
const UNPAID_COD = {
  paymentMethod: 'cod',
  paymentStatus: { $in: ['unpaid', 'failed_collection'] },
  status: { $in: ['placed', 'processing', 'packed', 'shipped', 'delivery_failed'] },
};
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Midnight in Manila (UTC+8, no daylight saving) of the given instant, as a Date. */
export function startOfManilaDay(now = new Date()) {
  const local = new Date(now.getTime() + MANILA_OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - MANILA_OFFSET_MS);
}

export function createDashboardService({ inventoryService }) {
  async function salesSince(from) {
    const [row] = await Order.aggregate([
      { $match: { createdAt: { $gte: from }, ...SALE } },
      { $group: { _id: null, orders: { $sum: 1 }, salesCentavos: { $sum: '$totalCentavos' } } },
    ]);
    return { orders: row?.orders ?? 0, salesCentavos: row?.salesCentavos ?? 0 };
  }

  async function summary({ now = new Date() } = {}) {
    const today = startOfManilaDay(now);
    const weekStart = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
    const [todayStats, weekStats, byStatus, unpaidCod, refundsDue, pendingReviews, lowStock] =
      await Promise.all([
        salesSince(today),
        salesSince(weekStart),
        Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        Order.aggregate([
          { $match: UNPAID_COD },
          { $group: { _id: null, total: { $sum: '$totalCentavos' }, count: { $sum: 1 } } },
        ]),
        Order.countDocuments({ paymentStatus: 'refund_pending' }),
        Review.countDocuments({ status: 'pending' }),
        inventoryService.lowStock({ page: 1, limit: 5 }),
      ]);
    const counts = Object.fromEntries(byStatus.map((row) => [row._id, row.count]));
    return {
      currency: 'PHP',
      today: todayStats,
      last7Days: weekStats,
      ordersByStatus: Object.fromEntries(ORDER_STATUSES.map((s) => [s, counts[s] ?? 0])),
      toProcess: counts.placed ?? 0,
      refundsPending: refundsDue,
      unpaidCod: { count: unpaidCod[0]?.count ?? 0, totalCentavos: unpaidCod[0]?.total ?? 0 },
      pendingReviews,
      lowStock: { total: lowStock.meta.total, items: lowStock.data },
    };
  }

  return { summary };
}
