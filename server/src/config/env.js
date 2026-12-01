import { z } from 'zod';

const originList = z
  .string()
  .min(1)
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1));

const secret = z.string().min(32, 'must be at least 32 characters');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    CLIENT_ORIGIN: originList,
    APP_URL: z.url().optional(),
    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// or mongodb+srv:// connection string'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    ACCESS_TOKEN_SECRET: secret,
    IP_HASH_SECRET: secret,
    EMAIL_PROVIDER: z.enum(['console']).default('console'),
    // Product images. "local" writes to server/uploads (development only).
    STORAGE_PROVIDER: z.enum(['local', 'cloudinary']).default('local'),
    CLOUDINARY_CLOUD_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    CLOUDINARY_API_KEY: z.string().min(1).optional(),
    CLOUDINARY_API_SECRET: z.string().min(1).optional(),
    CLOUDINARY_FOLDER: z
      .string()
      .regex(/^[A-Za-z0-9_/-]+$/)
      .default('store'),
    // Online payments (GCash/Maya). "none" hides online payment; "sandbox" is a
    // local fake gateway for development and tests (refused in production).
    PAYMENT_PROVIDER: z.enum(['none', 'sandbox', 'paymongo']).default('none'),
    PAYMONGO_SECRET_KEY: z
      .string()
      .regex(
        /^sk_(test|live)_[A-Za-z0-9]+$/,
        'must be a PayMongo secret key (sk_test_… or sk_live_…)',
      )
      .optional(),
    PAYMONGO_WEBHOOK_SECRET: z
      .string()
      .regex(/^whsk_[A-Za-z0-9]+$/, 'must be a PayMongo webhook secret (whsk_…)')
      .optional(),
    PAYMONGO_API_URL: z.url().default('https://api.paymongo.com'),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENT_PROVIDER === 'paymongo') {
      for (const key of ['PAYMONGO_SECRET_KEY', 'PAYMONGO_WEBHOOK_SECRET']) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'required when PAYMENT_PROVIDER=paymongo',
          });
        }
      }
    }
    if (env.PAYMENT_PROVIDER === 'sandbox' && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'the sandbox payment provider cannot be used in production',
      });
    }
    if (env.STORAGE_PROVIDER !== 'cloudinary') return;
    for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'required when STORAGE_PROVIDER=cloudinary',
        });
      }
    }
  });

/**
 * Parses and validates environment variables. Throws with the names of invalid
 * variables only — values are never included, since they may be secrets.
 */
export function loadEnv(source = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }

  const env = result.data;
  const isProduction = env.NODE_ENV === 'production';
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction,
    port: env.PORT,
    clientOrigins: Object.freeze(env.CLIENT_ORIGIN),
    // Base URL used in links sent to customers (e.g. password reset).
    appUrl: (env.APP_URL ?? env.CLIENT_ORIGIN[0]).replace(/\/$/, ''),
    mongodbUri: env.MONGODB_URI,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
    cookieSecure: isProduction,
    accessTokenSecret: env.ACCESS_TOKEN_SECRET,
    ipHashSecret: env.IP_HASH_SECRET,
    emailProvider: env.EMAIL_PROVIDER,
    storage: Object.freeze({
      provider: env.STORAGE_PROVIDER,
      cloudinary: Object.freeze({
        cloudName: env.CLOUDINARY_CLOUD_NAME,
        apiKey: env.CLOUDINARY_API_KEY,
        apiSecret: env.CLOUDINARY_API_SECRET,
        folder: env.CLOUDINARY_FOLDER,
      }),
    }),
    payments: Object.freeze({
      provider: env.PAYMENT_PROVIDER,
      paymongo: Object.freeze({
        secretKey: env.PAYMONGO_SECRET_KEY,
        webhookSecret: env.PAYMONGO_WEBHOOK_SECRET,
        apiUrl: env.PAYMONGO_API_URL.replace(/\/$/, ''),
      }),
    }),
  });
}
