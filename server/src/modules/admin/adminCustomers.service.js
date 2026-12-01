import mongoose from 'mongoose';
import { User } from '../users/user.model.js';
import { Address, toAddressDto } from '../addresses/address.model.js';
import { Order } from '../orders/order.model.js';
import { toOrderSummary } from '../orders/orders.dto.js';
import { ApiError } from '../../utils/ApiError.js';
import { escapeRegex, pageMeta } from '../../utils/schemas.js';

// Orders that count as purchases in customer totals.
const COUNTED = { status: { $nin: ['cancelled', 'pending_payment'] } };

const toCustomer = (user, stats) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  phone: user.phone ?? null,
  isActive: user.isActive,
  createdAt: user.createdAt,
  lastLoginAt: user.lastLoginAt ?? null,
  orderCount: stats?.orderCount ?? 0,
  totalSpentCentavos: stats?.totalSpentCentavos ?? 0,
});

/** Admin customer lookup and account status. Admin accounts are not listed here. */
export function createAdminCustomersService({ auditLogs, authService }) {
  async function statsFor(userIds) {
    const rows = await Order.aggregate([
      { $match: { userId: { $in: userIds }, ...COUNTED } },
      {
        $group: {
          _id: '$userId',
          orderCount: { $sum: 1 },
          totalSpentCentavos: { $sum: '$totalCentavos' },
        },
      },
    ]);
    return new Map(rows.map((row) => [String(row._id), row]));
  }

  async function list({ q, status, page, limit }) {
    const filter = { role: 'customer' };
    if (status === 'active') filter.isActive = true;
    if (status === 'inactive') filter.isActive = false;
    if (q) {
      const term = escapeRegex(q.trim());
      filter.$or = [
        { email: { $regex: `^${term.toLowerCase()}` } },
        { name: { $regex: term, $options: 'i' } },
      ];
    }
    const [users, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);
    const stats = await statsFor(users.map((u) => u._id));
    return {
      data: users.map((u) => toCustomer(u, stats.get(String(u._id)))),
      meta: pageMeta({ page, limit }, total),
    };
  }

  async function loadCustomer(id) {
    const user = await User.findOne({ _id: id, role: 'customer' }).lean();
    if (!user) throw ApiError.notFound('Customer not found');
    return user;
  }

  async function get(id) {
    const user = await loadCustomer(id);
    const [stats, addresses, recentOrders] = await Promise.all([
      statsFor([user._id]),
      Address.find({ userId: user._id }).sort({ isDefault: -1, createdAt: -1 }).lean(),
      Order.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .select(
          'orderNumber status paymentStatus paymentMethod totalCentavos currency items placedAt',
        )
        .lean(),
    ]);
    return {
      ...toCustomer(user, stats.get(String(user._id))),
      addresses: addresses.map(toAddressDto),
      recentOrders: recentOrders.map(toOrderSummary),
    };
  }

  /** Deactivating signs the customer out everywhere at once. */
  async function setStatus(id, { isActive }, { actor, context }) {
    const user = await loadCustomer(id);
    if (user.isActive === isActive) return get(id);
    await mongoose.connection.transaction(async (session) => {
      await User.updateOne(
        { _id: user._id, role: 'customer' },
        { $set: { isActive } },
        { session },
      );
      await auditLogs.record(
        {
          actor,
          action: isActive ? 'customer.reactivated' : 'customer.deactivated',
          entityType: 'user',
          entityId: user._id,
          summary: `${isActive ? 'Reactivated' : 'Deactivated'} customer ${user.email}`,
          changes: { before: { isActive: user.isActive }, after: { isActive } },
        },
        context,
        { session },
      );
    });
    if (!isActive) await authService.revokeAllForUser(user._id);
    return get(id);
  }

  return { list, get, setStatus };
}
