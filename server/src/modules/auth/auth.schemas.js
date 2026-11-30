import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');
export const nameSchema = z.string().trim().min(1, 'Name is required').max(100);

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  privacyConsent: z.literal(true, { error: 'You must accept the privacy policy' }),
});

export const loginSchema = z.object({
  email: emailSchema,
  // No length rules on login: a wrong password is just a wrong password.
  password: z.string().min(1, 'Password is required').max(1024),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});
