import { pino, type Logger } from 'pino'

import type { Env } from '../config/env.js'

/**
 * Structured JSON logs. Credentials are redacted at the logger level, so a careless
 * `log.info({ req })` can't leak them.
 */
export function createLogger(env: Env): Logger {
  return pino({
    level: env.LOG_LEVEL,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        '*.password',
        '*.accessToken',
        '*.refreshToken',
      ],
      censor: '[redacted]',
    },
  })
}
