import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  APP_NAME: z.string().min(1).default('CoBuy'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),

  MONGODB_URI: z.string().optional().default(''),

  JWT_ACCESS_SECRET: z.string().optional().default(''),
  JWT_REFRESH_SECRET: z.string().optional().default(''),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  COOKIE_SECURE: booleanFromString,
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).optional(),

  REDIS_ENABLED: booleanFromString,
  REDIS_URL: z.string().optional().default(''),

  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),

  BREVO_API_KEY: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().optional().default(''),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('CoBuy <no-reply@cobuy.example>'),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(120),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(20),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Never print raw env values to avoid leaking secrets.
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${issues}`);
}

export const env = Object.freeze({
  ...parsed.data,
  COOKIE_SAMESITE:
    parsed.data.COOKIE_SAMESITE || (parsed.data.NODE_ENV === 'production' ? 'none' : 'lax'),
  ALLOWED_ORIGINS: parsed.data.CLIENT_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  integrations: {
    mongodbConfigured: Boolean(parsed.data.MONGODB_URI),
    redisConfigured: Boolean(parsed.data.REDIS_ENABLED && parsed.data.REDIS_URL),
    razorpayConfigured: Boolean(parsed.data.RAZORPAY_KEY_ID && parsed.data.RAZORPAY_KEY_SECRET),
    cloudinaryConfigured: Boolean(
      parsed.data.CLOUDINARY_CLOUD_NAME &&
        parsed.data.CLOUDINARY_API_KEY &&
        parsed.data.CLOUDINARY_API_SECRET
    ),
    googleOAuthConfigured: Boolean(parsed.data.GOOGLE_CLIENT_ID),
    brevoConfigured: Boolean(parsed.data.BREVO_API_KEY),
    resendConfigured: Boolean(parsed.data.RESEND_API_KEY),
    smtpConfigured: Boolean(parsed.data.SMTP_HOST && parsed.data.SMTP_USER && parsed.data.SMTP_PASS),
    emailConfigured: Boolean(
      parsed.data.BREVO_API_KEY ||
        parsed.data.RESEND_API_KEY ||
        (parsed.data.SMTP_HOST && parsed.data.SMTP_USER && parsed.data.SMTP_PASS)
    ),
    emailProvider: parsed.data.BREVO_API_KEY
      ? 'brevo'
      : parsed.data.RESEND_API_KEY
        ? 'resend'
        : parsed.data.SMTP_HOST && parsed.data.SMTP_USER && parsed.data.SMTP_PASS
          ? 'smtp'
          : 'none',
  },
});

export function assertProductionConfig() {
  if (!env.isProd) return;
  const problems = [];
  if (!env.MONGODB_URI) problems.push('MONGODB_URI is required in production');
  if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET.length < 32) {
    problems.push('JWT_ACCESS_SECRET must be >= 32 chars in production');
  }
  if (!env.JWT_REFRESH_SECRET || env.JWT_REFRESH_SECRET.length < 32) {
    problems.push('JWT_REFRESH_SECRET must be >= 32 chars in production');
  }
  if (env.JWT_ACCESS_SECRET && env.JWT_REFRESH_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct values');
  }
  if (env.integrations.razorpayConfigured && !env.RAZORPAY_WEBHOOK_SECRET) {
    problems.push('RAZORPAY_WEBHOOK_SECRET is required when Razorpay is enabled');
  }
  if (env.REDIS_ENABLED && !env.REDIS_URL) {
    problems.push('REDIS_URL is required when REDIS_ENABLED=true');
  }
  if (env.COOKIE_SAMESITE === 'none' && !(env.COOKIE_SECURE || env.isProd)) {
    problems.push('COOKIE_SECURE=true is required when COOKIE_SAMESITE=none');
  }
  if (problems.length > 0) {
    throw new Error(`Production configuration error: ${problems.join('; ')}`);
  }
}
