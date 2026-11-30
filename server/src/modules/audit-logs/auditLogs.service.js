import { AuditLog } from './auditLog.model.js';
import { hashIp } from '../../utils/crypto.js';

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

  return { record };
}
