import { z } from 'zod'

/**
 * Every setting the app reads, validated once at startup.
 * Nothing else reads process.env: code receives an `Env` object instead, which also makes
 * tests easy (they build their own Env).
 */
const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true')

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  API_PREFIX: z.string().startsWith('/').default('/api/v1'),
  // Comma-separated list, e.g. "http://localhost:5173,https://app.example.com"
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // Number of reverse proxies in front of the app, so req.ip is the real client IP.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

  // The default matches compose.yaml. Override it in .env.
  DATABASE_URL: z.url().default('postgres://tickets:tickets@localhost:5432/tickets'),

  // Auth. JWT_SECRET has no default on purpose: the app refuses to start without it.
  // Generate one: node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().default('express-ts-starter'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(14),
  REFRESH_COOKIE_NAME: z.string().default('refresh_token'),
  // Must be true anywhere served over HTTPS. Set false only for plain-HTTP local dev.
  REFRESH_COOKIE_SECURE: booleanFromString.default(true),

  // Brute-force protection for login (per email + client IP, in-process memory).
  LOGIN_MAX_FAILURES: z.coerce.number().int().positive().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
})

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    // Fail fast with a readable list of what is wrong. Never print the values themselves.
    throw new Error(`Invalid environment variables:\n${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}
