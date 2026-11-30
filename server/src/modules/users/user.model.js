import mongoose from 'mongoose';

export const ROLES = Object.freeze(['customer', 'admin']);

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    phone: { type: String, trim: true, match: /^(09|\+639)\d{9}$/ },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'customer', required: true },
    isActive: { type: Boolean, default: true },
    privacyConsentAt: {
      type: Date,
      required() {
        return this.role === 'customer';
      },
    },
    passwordChangedAt: Date,
    lastLoginAt: Date,
  },
  { timestamps: true, strict: true },
);

// Login and registration uniqueness.
userSchema.index({ email: 1 }, { unique: true });
// Admin customer list, newest first (Phase 6).
userSchema.index({ role: 1, createdAt: -1 });

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);

/** The only shape of a user ever sent to clients. */
export function toPublicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
    createdAt: user.createdAt,
  };
}
