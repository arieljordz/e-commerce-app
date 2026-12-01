import mongoose from 'mongoose';

export const SETTINGS_ID = 'store';

const centavos = (fields) => ({
  type: Number,
  min: 0,
  validate: {
    validator: (value) => value == null || Number.isSafeInteger(value),
    message: '{PATH} must be integer centavos',
  },
  ...fields,
});

// Singleton (_id "store"). Store policy that admins can change; never holds secrets.
const storeSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: SETTINGS_ID },
    storeName: { type: String, trim: true, maxlength: 100, default: 'My Online Store' },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },
    contactPhone: { type: String, trim: true, maxlength: 30, default: null },
    currency: { type: String, enum: ['PHP'], default: 'PHP' },
    // Flat nationwide fee; must be set before launch (BUSINESS_RULES).
    shippingFeeCentavos: centavos({ default: 0 }),
    // null = no free shipping.
    freeShippingThresholdCentavos: centavos({ default: null }),
    codEnabled: { type: Boolean, default: true },
    codMaxOrderTotalCentavos: centavos({ default: 500_000 }),
    // Turned on in Phase 5 once a payment gateway is configured.
    onlinePaymentEnabled: { type: Boolean, default: false },
    onlinePaymentHoldMinutes: { type: Number, min: 10, max: 120, default: 30 },
    version: { type: Number, default: 0 },
  },
  { timestamps: true, strict: true, versionKey: false },
);

export const StoreSettings = mongoose.model('StoreSettings', storeSettingsSchema, 'storeSettings');

export const EDITABLE_SETTINGS = [
  'storeName',
  'contactEmail',
  'contactPhone',
  'shippingFeeCentavos',
  'freeShippingThresholdCentavos',
  'codEnabled',
  'codMaxOrderTotalCentavos',
  'onlinePaymentEnabled',
  'onlinePaymentHoldMinutes',
];

export function toSettingsDto(settings, { onlinePaymentConfigured = false } = {}) {
  return {
    // Whether the server has a payment gateway configured (deployment secret).
    onlinePaymentConfigured,
    storeName: settings.storeName,
    contactEmail: settings.contactEmail ?? null,
    contactPhone: settings.contactPhone ?? null,
    currency: settings.currency,
    shippingFeeCentavos: settings.shippingFeeCentavos,
    freeShippingThresholdCentavos: settings.freeShippingThresholdCentavos ?? null,
    codEnabled: settings.codEnabled,
    codMaxOrderTotalCentavos: settings.codMaxOrderTotalCentavos,
    onlinePaymentEnabled: settings.onlinePaymentEnabled,
    onlinePaymentHoldMinutes: settings.onlinePaymentHoldMinutes,
    version: settings.version,
    updatedAt: settings.updatedAt ?? null,
  };
}
