/**
 * Login brute-force protection.
 *
 * In-process memory: good enough for one process and for learning. With several processes
 * or instances, each has its own counters, so move this to Redis before relying on it.
 */
export class LoginRateLimiter {
  private readonly failures = new Map<string, number[]>()
  private readonly maxFailures: number
  private readonly windowMs: number
  private readonly now: () => number

  constructor(maxFailures: number, windowMs: number, now: () => number = Date.now) {
    this.maxFailures = maxFailures
    this.windowMs = windowMs
    this.now = now // injectable so tests control time
  }

  /** Seconds until the key may try again, or 0 if it isn't blocked. */
  retryAfterSeconds(key: string): number {
    const attempts = this.prune(key)
    const oldest = attempts[0]
    if (attempts.length < this.maxFailures || oldest === undefined) return 0
    return Math.max(1, Math.ceil((this.windowMs - (this.now() - oldest)) / 1000))
  }

  recordFailure(key: string): void {
    const attempts = this.prune(key)
    attempts.push(this.now())
    this.failures.set(key, attempts)
  }

  reset(key: string): void {
    this.failures.delete(key)
  }

  private prune(key: string): number[] {
    const cutoff = this.now() - this.windowMs
    const attempts = (this.failures.get(key) ?? []).filter((time) => time > cutoff)
    if (attempts.length === 0) this.failures.delete(key)
    return attempts
  }
}
