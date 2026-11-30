import mongoose from 'mongoose';

// One document per refresh token. Rotation creates a new document in the same
// family and marks the old one replaced (see docs/ARCHITECTURE.md §4).
const sessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    familyId: { type: String, required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    replacedAt: Date,
    revokedAt: Date,
    lastUsedAt: Date,
    userAgent: { type: String, maxlength: 200 },
    ipHash: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: true },
);

// Refresh lookup.
sessionSchema.index({ tokenHash: 1 }, { unique: true });
// Automatic cleanup when the absolute expiry passes.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Revoke all sessions of a user (password reset/change, deactivation).
sessionSchema.index({ userId: 1 });
// Revoke a family on refresh-token reuse or logout.
sessionSchema.index({ familyId: 1 });

export const Session = mongoose.models.Session ?? mongoose.model('Session', sessionSchema);
