import { z } from 'zod';

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined));

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: optionalNonEmpty,
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long for secure token signing'),
  JWT_EXPIRES_IN: z.string().min(1).default('7d'),
  FRONTEND_URL: z
    .string()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined))
    .pipe(z.string().url().optional()),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  RENDER_EXTERNAL_URL: optionalNonEmpty,
  AI_PROVIDER: z.enum(['gemini', 'disabled']).default('gemini'),
  GEMINI_API_KEY: optionalNonEmpty,
  GEMINI_MODEL: optionalNonEmpty,
  AI_COMMENTARY_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() !== 'false' && v !== '0'),
  AI_COMMENTARY_MAX_REQUESTS_PER_DAY: z.coerce.number().int().min(0).max(100000).default(1000),
  AI_COMMENTARY_BATCH_SIZE: z.coerce.number().int().min(1).max(20).default(12),
  AI_COMMENTARY_BATCH_WAIT_MS: z.coerce.number().int().min(500).max(60000).default(24000),
  AI_COMMENTARY_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  AI_COMMENTARY_MAX_QUEUE: z.coerce.number().int().min(5).max(500).default(120),
  REDIS_URL: optionalNonEmpty,
  REDIS_ENABLED: z
    .string()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true' || v === '1'),
  INSTANCE_ID: optionalNonEmpty,
  AI_WORKER_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() !== 'false' && v !== '0'),
  VAPID_PUBLIC_KEY: optionalNonEmpty,
  VAPID_PRIVATE_KEY: optionalNonEmpty,
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz-live.example'),
  BALL_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(3000),
  DEMO_MATCH_ID: z.string().min(1).default('demo'),
  SIMULATOR_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() !== 'false' && v !== '0'),
  WS_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  WS_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(10000).default(500),
  WS_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).max(2000).default(100),
  WS_MAX_BUFFERED_BYTES: z.coerce.number().int().min(1024).max(16 * 1024 * 1024).default(1024 * 1024),
  WS_RECONCILE_INTERVAL_MS: z.coerce.number().int().min(500).max(60000).default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(30)
});

export type AppEnv = z.infer<typeof envSchema> & {
  corsOriginsList: string[];
};

export function parseEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  const data = result.data;

  // Enforce DATABASE_URL in production runtime so the app never silently degrades.
  if (data.NODE_ENV === 'production' && !data.DATABASE_URL) {
    throw new Error(
      'Invalid environment configuration:\n  - DATABASE_URL: Required in production environment.'
    );
  }

  // Reject obvious placeholder secrets in production.
  if (
    data.NODE_ENV === 'production' &&
    /change_me|placeholder|example|dev_secret/i.test(data.JWT_SECRET)
  ) {
    throw new Error(
      'Invalid environment configuration:\n  - JWT_SECRET: Replace the placeholder JWT_SECRET in production.'
    );
  }

  const effectiveFrontendUrl = data.FRONTEND_URL ?? data.RENDER_EXTERNAL_URL ?? 'http://localhost:5173';
  const corsOriginsList = Array.from(
    new Set(
      [
        effectiveFrontendUrl,
        ...(data.RENDER_EXTERNAL_URL ? [data.RENDER_EXTERNAL_URL] : []),
        ...data.CORS_ORIGINS.split(',')
          .map((o) => o.trim())
          .filter(Boolean)
      ]
    )
  );

  return {
    ...data,
    FRONTEND_URL: effectiveFrontendUrl,
    corsOriginsList
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}
