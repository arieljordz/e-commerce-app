import { AuditLog } from './auditLog.model.js';
import { hashIp } from '../../utils/crypto.js';
import { pageMeta } from '../../utils/schemas.js';

/**
 * actor: { type: 'admin', id, email } | { type: 'cli' } | { type: 'system' }
 * context: { requestId, ip }
 */
export function createAuditLogService({ ipHashSecret }) {
  async function record(
    { actor, action, entityType, entityId, summary, changes },
    context = {},
    { session } = {},
  ) {
    const [entry] = await AuditLog.create(
      [
        {
          actorType: actor.type,
          actorId: actor.id,
          actorEmail: actor.email,
          action,
          entityType,
          entityId: String(entityId),
          summary,
          changes,
          requestId: context.requestId,
          ipHash: hashIp(ipHashSecret, context.ip),
        },
      ],
      { session },
    );
    return entry;
  }

  /** Admin audit log page, newest first. IP hashes and request ids are not returned. */
  async function list({ entityType, entityId, actorId, action, from, to, page, limit }) {
    const filter = {};
    if (entityType) filter.entityType = entityType;
    if (entityId) filter.entityId = entityId;
    if (actorId) filter.actorId = actorId;
    if (action) filter.action = action;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lt = to;
    }
    const [entries, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);
    return {
      data: entries.map((e) => ({
        id: String(e._id),
        actorType: e.actorType,
        actorId: e.actorId ? String(e.actorId) : null,
        actorEmail: e.actorEmail ?? null,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId,
        summary: e.summary ?? null,
        changes: e.changes ?? null,
        createdAt: e.createdAt,
      })),
      meta: pageMeta({ page, limit }, total),
    };
  }

  return { record, list };
}
