import mongoose from 'mongoose';

export const MAX_ADDRESSES = 10;
export const PH_MOBILE_PATTERN = /^(09|\+639)\d{9}$/;

const text = (maxlength, required = true) => ({ type: String, trim: true, maxlength, required });

// A customer's saved shipping address. Orders keep their own copy (snapshot),
// so editing or deleting an address never changes past orders.
const addressSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    label: text(30, false),
    recipientName: text(100),
    phone: { type: String, required: true, trim: true, match: PH_MOBILE_PATTERN },
    line1: text(150),
    line2: text(150, false),
    barangay: text(100),
    city: text(100),
    province: text(100),
    region: text(100),
    postalCode: { type: String, required: true, match: /^\d{4}$/ },
    countryCode: { type: String, enum: ['PH'], default: 'PH' },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true, strict: true },
);

// A user's addresses, default first.
addressSchema.index({ userId: 1, isDefault: -1, createdAt: -1 });
// At most one default address per user.
addressSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { isDefault: true }, name: 'one_default_per_user' },
);

export const Address = mongoose.model('Address', addressSchema);

export function toAddressDto(address) {
  return {
    id: String(address._id),
    label: address.label ?? null,
    recipientName: address.recipientName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 ?? null,
    barangay: address.barangay,
    city: address.city,
    province: address.province,
    region: address.region,
    postalCode: address.postalCode,
    countryCode: address.countryCode,
    isDefault: address.isDefault,
  };
}

/** The copy stored on an order. */
export function toAddressSnapshot(address) {
  const { id: _id, isDefault: _default, label: _label, ...snapshot } = toAddressDto(address);
  return snapshot;
}
