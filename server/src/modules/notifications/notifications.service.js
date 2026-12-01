import { Notification, toNotificationDto } from './notification.model.js';
import { User } from '../users/user.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { pageMeta } from '../../utils/schemas.js';
import { orderUpdateEmail } from '../../integrations/email/templates.js';

/**
 * In-app notifications. Sending is best effort: it runs after the business
 * change has committed and a failure is logged, never surfaced to the caller,
 * so a notification problem can't undo or block an order update.
 */
export function createNotificationsService({
  logger,
  emailService,
  emailOrderUpdates = false,
  appUrl,
} = {}) {
  async function notify(userId, { type, title, body = null, link = null, related } = {}) {
    try {
      await Notification.create({
        userId,
        type,
        title,
        body,
        link,
        relatedEntityType: related?.type ?? null,
        relatedEntityId: related?.id ? String(related.id) : null,
      });
    } catch (err) {
      logger?.error({ err: { message: err.message }, type }, 'Could not create a notification');
    }
  }

  /** Alerts every active admin (late payments, rejected webhook events). */
  async function notifyAdmins({ title, body = null, link = null, related } = {}) {
    try {
      const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
      await Promise.all(
        admins.map((admin) =>
          notify(admin._id, { type: 'admin_alert', title, body, link, related }),
        ),
      );
    } catch (err) {
      logger?.error({ err: { message: err.message } }, 'Could not alert admins');
    }
  }

  /**
   * Customer-facing notice for an order change. Also emailed when order-update
   * emails are on (a real email provider is configured).
   */
  async function orderNotice(order, title, body = null, type = 'order_status') {
    await notify(order.userId, {
      type,
      title: `${title} · ${order.orderNumber}`,
      body,
      link: `/account/orders/${order.orderNumber}`,
      related: { type: 'order', id: order._id },
    });
    const to = order.customerSnapshot?.email;
    // Payment notices are covered by the order confirmation email.
    if (!emailOrderUpdates || type !== 'order_status' || !emailService || !to) return;
    // Not awaited: a slow mail server must not hold up the admin's request.
    emailService
      .send(orderUpdateEmail({ to, name: order.customerSnapshot.name, order, title, body, appUrl }))
      .catch((err) =>
        logger?.error({ err: { message: err.message }, type }, 'Order update email failed'),
      );
  }

  async function list(userId, { page, limit, unread }) {
    const filter = { userId, ...(unread && { readAt: null }) };
    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
      unreadCountFor(userId),
    ]);
    return {
      data: items.map(toNotificationDto),
      meta: { ...pageMeta({ page, limit }, total), unreadCount },
    };
  }

  function unreadCountFor(userId) {
    return Notification.countDocuments({ userId, readAt: null });
  }

  async function markRead(userId, id) {
    // Marking twice keeps the first read time.
    await Notification.updateOne(
      { _id: id, userId, readAt: null },
      { $set: { readAt: new Date() } },
    );
    const notification = await Notification.findOne({ _id: id, userId }).lean();
    if (!notification) throw ApiError.notFound('Notification not found');
    return toNotificationDto(notification);
  }

  async function markAllRead(userId) {
    const { modifiedCount } = await Notification.updateMany(
      { userId, readAt: null },
      { $set: { readAt: new Date() } },
    );
    return { updated: modifiedCount };
  }

  return {
    notify,
    notifyAdmins,
    orderNotice,
    list,
    unreadCount: unreadCountFor,
    markRead,
    markAllRead,
  };
}
