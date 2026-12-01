/**
 * Application errors. Services throw these; the error-handler middleware turns them into
 * the standard JSON error shape. Services never touch `res` themselves.
 */
export type FieldErrors = Record<string, string>

type AppErrorOptions = {
  fieldErrors?: FieldErrors
  headers?: Record<string, string>
  cause?: unknown
}

export class AppError extends Error {
  readonly status: number
  readonly code: string
  readonly fieldErrors: FieldErrors
  readonly headers: Record<string, string>

  constructor(status: number, code: string, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause })
    this.name = new.target.name
    this.status = status
    this.code = code
    this.fieldErrors = options.fieldErrors ?? {}
    this.headers = options.headers ?? {}
  }
}

export class ValidationError extends AppError {
  constructor(fieldErrors: FieldErrors, message = 'Request validation failed.') {
    super(422, 'validation_error', message, { fieldErrors })
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Not authenticated.') {
    super(401, 'unauthorized', message, { headers: { 'WWW-Authenticate': 'Bearer' } })
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to do this.', code = 'forbidden') {
    super(403, code, message)
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found.') {
    super(404, 'not_found', message)
  }
}

export class ConflictError extends AppError {
  constructor(message: string, fieldErrors: FieldErrors = {}) {
    super(409, 'conflict', message, { fieldErrors })
  }
}

export class RateLimitedError extends AppError {
  constructor(message: string, retryAfterSeconds: number) {
    super(429, 'rate_limited', message, {
      headers: { 'Retry-After': String(retryAfterSeconds) },
    })
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(503, 'service_unavailable', message, { cause })
  }
}
