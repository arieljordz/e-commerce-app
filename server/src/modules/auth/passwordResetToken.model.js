import mongoose from 'mongoose';

const passwordResetTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: true },
);

// Reset lookup.
passwordResetTokenSchema.index({ tokenHash: 1 }, { unique: true });
// Automatic cleanup after expiry.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Invalidate a user's older tokens when a new one is issued.
passwordResetTokenSchema.index({ userId: 1 });

export const PasswordResetToken =
  mongoose.models.PasswordResetToken ??
  mongoose.model('PasswordResetToken', passwordResetTokenSchema);
