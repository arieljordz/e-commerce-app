import mongoose from 'mongoose';

export const VOUCHER_TYPES = Object.freeze(['fixed', 'percentage']);
export const VOUCHER_CODE_PATTERN = /^[A-Z0-9]{4,20}$/;

const int = (extra = {}) => ({
  type: Number,
  validate: {
    validator: (value) => value == null || Number.isSafeInteger(value),
    message: '{PATH} must be an integer',
  },
  ...extra,
});

const voucherSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: VOUCHER_CODE_PATTERN,
    },
    description: { type: String, trim: true, maxlength: 200, default: null },
    type: { type: String, enum: VOUCHER_TYPES, required: true },
    amountCentavos: int({ min: 1, default: null }),
    percentBasisPoints: int({ min: 1, max: 10_000, default: null }),
    maxDiscountCentavos: int({ min: 1, default: null }),
    minSubtotalCentavos: int({ min: 1, default: null }),
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    usageLimit: int({ min: 1, default: null }),
    perUserLimit: int({ min: 1, max: 100, default: 1 }),
    // Maintained atomically at redemption and released on cancellation.
    usageCount: int({ min: 0, default: 0 }),
    // Set at the first redemption; code and discount terms are then locked.
    hasBeenUsed: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    currency: { type: String, enum: ['PHP'], default: 'PHP' },
  },
  { timestamps: true, strict: true },
);

voucherSchema.pre('validate', function checkTerms() {
  if (this.type === 'fixed' && !this.amountCentavos) {
    this.invalidate('amountCentavos', 'A fixed voucher needs an amount');
  }
  if (this.type === 'percentage' && !this.percentBasisPoints) {
    this.invalidate('percentBasisPoints', 'A percentage voucher needs a percentage');
  }
  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) {
    this.invalidate('endsAt', 'The end must be after the start');
  }
});

// Lookup by code at checkout; uniqueness. The admin list is small and uses it too.
voucherSchema.index({ code: 1 }, { unique: true });

export const Voucher = mongoose.model('Voucher', voucherSchema);

// Per-customer redemption counter (race-free per-user limit).
const voucherUsageSchema = new mongoose.Schema(
  {
    voucherId: { type: mongoose.Schema.Types.ObjectId, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    count: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true, strict: true },
);
voucherUsageSchema.index({ voucherId: 1, userId: 1 }, { unique: true });

export const VoucherUsage = mongoose.model('VoucherUsage', voucherUsageSchema, 'voucherUsages');

export function toVoucherDto(v) {
  return {
    id: String(v._id),
    code: v.code,
    description: v.description ?? null,
    type: v.type,
    amountCentavos: v.amountCentavos ?? null,
    percentBasisPoints: v.percentBasisPoints ?? null,
    maxDiscountCentavos: v.maxDiscountCentavos ?? null,
    minSubtotalCentavos: v.minSubtotalCentavos ?? null,
    startsAt: v.startsAt ?? null,
    endsAt: v.endsAt ?? null,
    usageLimit: v.usageLimit ?? null,
    perUserLimit: v.perUserLimit,
    usageCount: v.usageCount,
    hasBeenUsed: v.hasBeenUsed,
    isActive: v.isActive,
    currency: v.currency,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  };
}
