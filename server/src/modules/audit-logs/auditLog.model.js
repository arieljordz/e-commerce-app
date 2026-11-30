import mongoose from 'mongoose';

// Append-only record of admin actions. Never store secrets, password hashes,
// tokens or full customer records here — only the changed fields that matter.
const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorEmail: String,
    actorType: { type: String, enum: ['admin', 'system', 'cli'], required: true },
    action: { type: String, required: true, maxlength: 100 },
    entityType: { type: String, required: true, maxlength: 50 },
    entityId: { type: String, required: true },
    summary: { type: String, maxlength: 300 },
    changes: { before: mongoose.Schema.Types.Mixed, after: mongoose.Schema.Types.Mixed },
    requestId: String,
    ipHash: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: true },
);

// History of one record.
auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
// Admin audit log page.
auditLogSchema.index({ createdAt: -1 });
// Actions by one admin.
auditLogSchema.index({ actorId: 1, createdAt: -1 });

function rejectMutation() {
  throw new Error('auditLogs are append-only');
}
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  auditLogSchema.pre(op, rejectMutation);
}

export const AuditLog = mongoose.models.AuditLog ?? mongoose.model('AuditLog', auditLogSchema);
