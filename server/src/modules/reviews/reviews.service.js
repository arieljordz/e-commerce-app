import mongoose from 'mongoose';
import { Review, toPublicReview } from './review.model.js';
import { Product } from '../products/product.model.js';
import { User } from '../users/user.model.js';
import { Order } from '../orders/order.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { pageMeta } from '../../utils/schemas.js';

// Allowed moderation moves: approve or reject a pending review, take a published one
// down, or publish a previously rejected one after a second look.
const MODERATION = {
  published: ['pending', 'rejected'],
  rejected: ['pending', 'published'],
};

export function createReviewsService({ auditLogs, notificationsService }) {
  /** Reviews the customer wrote for one delivered order (for the order page). */
  async function forOrder(orderId) {
    const reviews = await Review.find({ orderId }).select('productId rating status').lean();
    return reviews.map((r) => ({
      productId: String(r.productId),
      rating: r.rating,
      status: r.status,
    }));
  }

  /**
   * Only a customer with a delivered order containing the product may review it,
   * once per product per order. Reviews wait for moderation.
   */
  async function create(user, productId, { orderNumber, rating, title, body }) {
    const order = await Order.findOne({
      userId: user._id,
      orderNumber,
      status: 'delivered',
      'items.productId': productId,
    })
      .select('_id')
      .lean();
    if (!order) {
      throw new ApiError(
        403,
        'REVIEW_NOT_ELIGIBLE',
        'You can review a product once an order containing it has been delivered',
      );
    }
    try {
      const review = await Review.create({
        productId,
        userId: user._id,
        orderId: order._id,
        rating,
        title: title || null,
        body: body || null,
      });
      return {
        id: String(review._id),
        productId: String(productId),
        rating: review.rating,
        status: review.status,
      };
    } catch (err) {
      if (err?.code === 11000) {
        throw ApiError.conflict(
          'REVIEW_EXISTS',
          'You have already reviewed this product for this order',
        );
      }
      throw err;
    }
  }

  async function listPublished(slug, { page, limit }) {
    const product = await Product.findOne({ slug, status: 'active' }).select('_id').lean();
    if (!product) throw ApiError.notFound('Product not found');
    const filter = { productId: product._id, status: 'published' };
    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
    ]);
    const names = await namesById(reviews.map((r) => r.userId));
    return {
      data: reviews.map((r) => toPublicReview(r, names.get(String(r.userId))?.name)),
      meta: pageMeta({ page, limit }, total),
    };
  }

  async function namesById(ids) {
    const users = await User.find({ _id: { $in: ids } })
      .select('name email')
      .lean();
    return new Map(users.map((u) => [String(u._id), u]));
  }

  // ---------------- admin ----------------

  async function list({ status, page, limit }) {
    const filter = status ? { status } : {};
    const [reviews, total] = await Promise.all([
      Review.find(filter)
        // Queue: oldest pending first; otherwise newest first.
        .sort(status === 'pending' ? { createdAt: 1 } : { createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
    ]);
    const [users, products, orders] = await Promise.all([
      namesById(reviews.map((r) => r.userId)),
      Product.find({ _id: { $in: reviews.map((r) => r.productId) } })
        .select('name slug')
        .lean(),
      Order.find({ _id: { $in: reviews.map((r) => r.orderId) } })
        .select('orderNumber')
        .lean(),
    ]);
    const productById = new Map(products.map((p) => [String(p._id), p]));
    const orderById = new Map(orders.map((o) => [String(o._id), o]));
    return {
      data: reviews.map((r) => toAdminReview(r, { users, productById, orderById })),
      meta: pageMeta({ page, limit }, total),
    };
  }

  async function moderate(id, { status, reason }, { actor, context }) {
    const current = await Review.findById(id).lean();
    if (!current) throw ApiError.notFound('Review not found');
    if (!MODERATION[status].includes(current.status)) {
      throw ApiError.conflict(
        'INVALID_STATE_TRANSITION',
        `A ${current.status} review cannot be ${status}`,
      );
    }
    const updated = await mongoose.connection.transaction(async (session) => {
      const review = await Review.findOneAndUpdate(
        { _id: id, status: current.status },
        {
          $set: {
            status,
            moderation: { actorId: actor.id, at: new Date(), reason: reason ?? null },
          },
        },
        { returnDocument: 'after', session },
      ).lean();
      if (!review) {
        throw ApiError.conflict(
          'INVALID_STATE_TRANSITION',
          'The review was changed by someone else',
        );
      }
      await recomputeRating(review.productId, session);
      await auditLogs.record(
        {
          actor,
          action: 'review.moderated',
          entityType: 'review',
          entityId: review._id,
          summary: `Review ${current.status} → ${status}`,
          changes: {
            before: { status: current.status },
            after: { status, reason: reason ?? null },
          },
        },
        context,
        { session },
      );
      return review;
    });

    const product = await Product.findById(updated.productId).select('name slug').lean();
    if (status === 'published') {
      await notificationsService?.notify(updated.userId, {
        type: 'review',
        title: 'Your review is published',
        body: `Thanks for reviewing ${product?.name ?? 'your purchase'}.`,
        link: product ? `/products/${product.slug}` : null,
        related: { type: 'review', id: updated._id },
      });
    } else if (current.status === 'pending') {
      await notificationsService?.notify(updated.userId, {
        type: 'review',
        title: 'Your review was not published',
        body: reason ? `Reason: ${reason}` : null,
        related: { type: 'review', id: updated._id },
      });
    }
    const users = await namesById([updated.userId]);
    return toAdminReview(updated, {
      users,
      productById: new Map(product ? [[String(updated.productId), product]] : []),
      orderById: new Map(),
    });
  }

  /** The product's rating always reflects its published reviews exactly. */
  async function recomputeRating(productId, session) {
    const [stats] = await Review.aggregate([
      {
        $match: { productId: new mongoose.Types.ObjectId(String(productId)), status: 'published' },
      },
      { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]).session(session);
    await Product.updateOne(
      { _id: productId },
      {
        $set: {
          ratingAverage: stats ? Math.round(stats.average * 10) / 10 : 0,
          ratingCount: stats?.count ?? 0,
        },
      },
      { session },
    );
  }

  return { forOrder, create, listPublished, list, moderate };
}

function toAdminReview(review, { users, productById, orderById }) {
  const user = users.get(String(review.userId));
  const product = productById.get(String(review.productId));
  return {
    id: String(review._id),
    rating: review.rating,
    title: review.title ?? null,
    body: review.body ?? null,
    status: review.status,
    product: product
      ? { id: String(product._id), name: product.name, slug: product.slug }
      : { id: String(review.productId), name: null, slug: null },
    customer: { id: String(review.userId), name: user?.name ?? null, email: user?.email ?? null },
    orderNumber: orderById.get(String(review.orderId))?.orderNumber ?? null,
    moderation: review.moderation
      ? { at: review.moderation.at, reason: review.moderation.reason ?? null }
      : null,
    createdAt: review.createdAt,
  };
}
