import { randomUUID } from 'node:crypto'

import type { RequestHandler } from 'express'
import type { Logger } from 'pino'
import { pinoHttp } from 'pino-http'

export const REQUEST_ID_HEADER = 'X-Request-ID'

// Accept a caller-supplied ID only if it is short and harmless to log.
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/

/**
 * Gives every request an ID (req.id), echoes it in the X-Request-ID response header,
 * attaches a child logger (req.log) and writes one access-log line per request.
 */
export function requestContext(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId(req, res) {
      const incoming = req.headers['x-request-id']
      const id =
        typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID()
      res.setHeader(REQUEST_ID_HEADER, id)
      return id
    },
    customLogLevel(_req, res, error) {
      if (error || res.statusCode >= 500) return 'error'
      if (res.statusCode >= 400) return 'warn'
      return 'info'
    },
    // Log method, URL and status only. No headers or bodies (they can hold credentials).
    serializers: {
      req: (req: { id: unknown; method: unknown; url: unknown }) => ({
        id: req.id,
        method: req.method,
        url: req.url,
      }),
      res: (res: { statusCode: unknown }) => ({ statusCode: res.statusCode }),
    },
  })
}
