import { z } from 'zod';
import { nameSchema, passwordSchema } from '../auth/auth.schemas.js';

// Empty string clears the phone number.
const phoneSchema = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value.replace(/[\s-]/g, '')))
  .pipe(
    z
      .string()
      .regex(/^(09|\+639)\d{9}$/, 'Enter a PH mobile number like 09171234567')
      .nullable(),
  );

export const updateProfileSchema = z
  .object({ name: nameSchema.optional(), phone: phoneSchema.optional() })
  .refine((body) => body.name !== undefined || body.phone !== undefined, {
    message: 'Nothing to update',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(1024),
    newPassword: passwordSchema,
  })
  .refine((body) => body.currentPassword !== body.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current one',
  });
