import type { z } from 'zod'

import { ValidationError, type FieldErrors } from './errors.js'

/**
 * Parses untrusted input (body, query, params) with a Zod schema.
 * Returns typed data, or throws a ValidationError with one message per field:
 * `{ "title": "Too small: expected string to have >=5 characters" }`.
 */
export function parse<Schema extends z.ZodType>(schema: Schema, data: unknown): z.output<Schema> {
  const result = schema.safeParse(data)
  if (result.success) {
    return result.data
  }

  const fieldErrors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const field = issue.path.length > 0 ? issue.path.join('.') : 'request'
    fieldErrors[field] ??= issue.message
  }
  throw new ValidationError(fieldErrors)
}
