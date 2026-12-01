import type { ErrorRequestHandler, RequestHandler, Response } from 'express'

import { AppError, type FieldErrors } from '../lib/errors.js'

export type ErrorBody = {
  error: {
    code: string
    message: string
    fieldErrors: FieldErrors
    requestId: string | null
  }
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  fieldErrors: FieldErrors = {},
): void {
  const requestId = res.req.id
  const body: ErrorBody = {
    error: {
      code,
      message,
      fieldErrors,
      requestId: typeof requestId === 'string' ? requestId : null,
    },
  }
  res.status(status).json(body)
}

/** Unknown routes get the same error shape as everything else. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'not_found', 'Route not found.')
}

type BodyParserError = Error & { type?: string; status?: number }

function isBodyParserError(error: unknown): error is BodyParserError {
  return error instanceof Error && 'type' in error && typeof error.type === 'string'
}

/**
 * Last middleware. Express 5 forwards errors thrown in async handlers here automatically.
 */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error)
    return
  }

  if (error instanceof AppError) {
    res.set(error.headers)
    sendError(res, error.status, error.code, error.message, error.fieldErrors)
    return
  }

  if (isBodyParserError(error)) {
    if (error.type === 'entity.parse.failed') {
      sendError(res, 400, 'invalid_json', 'Request body is not valid JSON.')
      return
    }
    if (error.type === 'entity.too.large') {
      sendError(res, 413, 'payload_too_large', 'Request body is too large.')
      return
    }
  }

  // Unexpected: full details go to the log, the client gets a generic message + request ID.
  req.log.error({ err: error }, 'Unhandled error')
  sendError(res, 500, 'internal_error', 'Something went wrong. Please try again.')
}
