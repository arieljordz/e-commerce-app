import { Voucher, VoucherUsage, toVoucherDto } from './voucher.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { escapeRegex, pageMeta } from '../../utils/schemas.js';

// Terms that cannot change once a customer has redeemed the voucher.
const LOCKED_FIELDS = ['code', 'type', 'amountCentavos', 'percentBasisPoints'];
const AUDITED_FIELDS = [
  'code',
  'description',
  'type',
  'amountCentavos',
  'percentBasisPoints',
  'maxDiscountCentavos',
  'minSubtotalCentavos',
  'startsAt',
  'endsAt',
  'usageLimit',
  'perUserLimit',
  'isActive',
];

/** Discount on the item subtotal (never on shipping), in whole centavos rounded down. */
export function discountFor(voucher, subtotalCentavos) {
  let discount =
    voucher.type === 'fixed'
      ? voucher.amountCentavos
      : Math.floor((subtotalCentavos * voucher.percentBasisPoints) / 10_000);
  if (voucher.type === 'percentage' && voucher.maxDiscountCentavos != null) {
    discount = Math.min(discount, voucher.maxDiscountCentavos);
  }
  return Math.max(0, Math.min(discount, subtotalCentavos));
}

const problem = (code, message, extra = {}) => ({ problem: { code, message, ...extra } });

export function createVouchersService({ auditLogs }) {
  /**
   * Checks a code for this customer and subtotal. Returns { voucher, discountCentavos }
   * or { problem }. Read-only; redemption happens inside the order transaction.
   */
  async function evaluate(rawCode, userId, subtotalCentavos, { now = new Date(), session } = {}) {
    const code = String(rawCode).trim().toUpperCase();
    const voucher = await Voucher.findOne({ code })
      .session(session ?? null)
      .lean();
    if (!voucher || !voucher.isActive) {
      return problem('VOUCHER_INVALID', "This voucher code isn't valid");
    }
    if (voucher.startsAt && voucher.startsAt > now) {
      return problem('VOUCHER_NOT_STARTED', "This voucher can't be used yet");
    }
    if (voucher.endsAt && voucher.endsAt <= now) {
      return problem('VOUCHER_EXPIRED', 'This voucher has expired');
    }
    if (voucher.minSubtotalCentavos != null && subtotalCentavos < voucher.minSubtotalCentavos) {
      return problem('VOUCHER_MIN_SUBTOTAL', 'Your items total is below this voucher’s minimum', {
        minSubtotalCentavos: voucher.minSubtotalCentavos,
      });
    }
    if (voucher.usageLimit != null && voucher.usageCount >= voucher.usageLimit) {
      return problem('VOUCHER_LIMIT_REACHED', 'This voucher has been fully used');
    }
    const usage = await VoucherUsage.findOne({ voucherId: voucher._id, userId })
      .session(session ?? null)
      .lean();
    if ((usage?.count ?? 0) >= voucher.perUserLimit) {
      return problem('VOUCHER_LIMIT_REACHED', 'You have already used this voucher');
    }
    return { voucher, discountCentavos: discountFor(voucher, subtotalCentavos) };
  }

  /**
   * Inside the order transaction: counts the use against the total and the
   * per-customer limits with conditional updates, so concurrent orders can
   * never exceed either limit.
   */
  async function redeem(voucher, userId, { session }) {
    const limitReached = () =>
      ApiError.conflict('VOUCHER_LIMIT_REACHED', 'This voucher has been fully used');
    const { modifiedCount } = await Voucher.updateOne(
      {
        _id: voucher._id,
        isActive: true,
        $or: [{ usageLimit: null }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }],
      },
      { $inc: { usageCount: 1 }, $set: { hasBeenUsed: true } },
      { session },
    );
    if (modifiedCount !== 1) throw limitReached();
    try {
      await VoucherUsage.findOneAndUpdate(
        { voucherId: voucher._id, userId, count: { $lt: voucher.perUserLimit } },
        { $inc: { count: 1 } },
        { upsert: true, session },
      );
    } catch (err) {
      // The customer's counter exists and is at the limit, so the upsert tried to insert.
      if (err?.code === 11000) {
        throw ApiError.conflict('VOUCHER_LIMIT_REACHED', 'You have already used this voucher');
      }
      throw err;
    }
  }

  /**
   * Gives the use back when an order is cancelled. Called only from the guarded
   * cancel transition (in its transaction), so it runs once per order.
   */
  async function release(order, { session }) {
    const voucherId = order.voucherSnapshot?.voucherId;
    if (!voucherId) return;
    await Voucher.updateOne(
      { _id: voucherId, usageCount: { $gt: 0 } },
      { $inc: { usageCount: -1 } },
      { session },
    );
    await VoucherUsage.updateOne(
      { voucherId, userId: order.userId, count: { $gt: 0 } },
      { $inc: { count: -1 } },
      { session },
    );
  }

  // ---------------- admin ----------------

  async function list({ q, status, page, limit }) {
    const filter = {};
    if (q) filter.code = { $regex: `^${escapeRegex(q.toUpperCase())}` };
    if (status === 'active') filter.isActive = true;
    if (status === 'inactive') filter.isActive = false;
    const [items, total] = await Promise.all([
      Voucher.find(filter)
        .sort({ code: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Voucher.countDocuments(filter),
    ]);
    return { data: items.map(toVoucherDto), meta: pageMeta({ page, limit }, total) };
  }

  async function get(id) {
    const voucher = await Voucher.findById(id).lean();
    if (!voucher) throw ApiError.notFound('Voucher not found');
    return toVoucherDto(voucher);
  }

  const codeTaken = () =>
    ApiError.conflict('VOUCHER_CODE_TAKEN', 'Another voucher already uses this code');

  async function create(body, { actor, context }) {
    let voucher;
    try {
      voucher = await Voucher.create(normalize(body));
    } catch (err) {
      if (err?.code === 11000) throw codeTaken();
      throw err;
    }
    await auditLogs.record(
      {
        actor,
        action: 'voucher.created',
        entityType: 'voucher',
        entityId: voucher._id,
        summary: `Created voucher ${voucher.code}`,
        changes: { after: pick(voucher.toObject()) },
      },
      context,
    );
    return toVoucherDto(voucher);
  }

  async function update(id, body, { actor, context }) {
    const voucher = await Voucher.findById(id);
    if (!voucher) throw ApiError.notFound('Voucher not found');
    const changes = normalize(body);
    if (voucher.hasBeenUsed) {
      const locked = LOCKED_FIELDS.filter(
        (field) => field in changes && String(changes[field]) !== String(voucher[field]),
      );
      if (locked.length) {
        throw ApiError.conflict(
          'VOUCHER_LOCKED',
          'The code and discount of a voucher that has been used cannot change. Deactivate it and create a new one.',
          { fields: locked },
        );
      }
    }
    const before = pick(voucher.toObject());
    voucher.set(changes);
    try {
      await voucher.save();
    } catch (err) {
      if (err?.code === 11000) throw codeTaken();
      throw err;
    }
    const after = pick(voucher.toObject());
    const changed = AUDITED_FIELDS.filter((f) => String(before[f]) !== String(after[f]));
    if (changed.length) {
      await auditLogs.record(
        {
          actor,
          action: 'voucher.updated',
          entityType: 'voucher',
          entityId: voucher._id,
          summary: `Updated voucher ${voucher.code}: ${changed.join(', ')}`,
          changes: {
            before: Object.fromEntries(changed.map((f) => [f, before[f]])),
            after: Object.fromEntries(changed.map((f) => [f, after[f]])),
          },
        },
        context,
      );
    }
    return toVoucherDto(voucher);
  }

  return { evaluate, redeem, release, list, get, create, update };
}

/** Keeps the terms consistent with the type: a fixed voucher has no percentage, and so on. */
function normalize(body) {
  const out = { ...body };
  if (out.code) out.code = out.code.toUpperCase();
  if (out.type === 'fixed') {
    out.percentBasisPoints = null;
    out.maxDiscountCentavos = null;
  }
  if (out.type === 'percentage') out.amountCentavos = null;
  return out;
}

function pick(voucher) {
  return Object.fromEntries(AUDITED_FIELDS.map((field) => [field, voucher[field] ?? null]));
}
