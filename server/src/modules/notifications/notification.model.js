import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze([
  'order_status',
  'payment',
  'review',
  'admin_alert',
]);
// In-app notifications are kept for 180 days.
export const NOTIFICATION_TTL_SECONDS = 180 * 24 * 60 * 60;

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, maxlength: 500, default: null },
    // In-app path only (e.g. /account/orders/ORD-…); never an external URL.
    link: { type: String, maxlength: 200, match: /^\/[^/]/, default: null },
    relatedEntityType: { type: String, maxlength: 50, default: null },
    relatedEntityId: { type: String, maxlength: 64, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: true },
);

// Notification list, newest first.
notificationSchema.index({ userId: 1, createdAt: -1 });
// Unread badge count (readAt is null while unread; a partial index can't express "missing").
notificationSchema.index({ userId: 1, readAt: 1 });
// Retention.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_SECONDS });

export const Notification = mongoose.model('Notification', notificationSchema);

export function toNotificationDto(n) {
  return {
    id: String(n._id),
    type: n.type,
    title: n.title,
    body: n.body ?? null,
    link: n.link ?? null,
    readAt: n.readAt ?? null,
    createdAt: n.createdAt,
  };
}
