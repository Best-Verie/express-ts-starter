import { describe, expect, it } from 'vitest'

import { LoginRateLimiter } from '../../src/lib/rate-limit.js'

function fakeClock(start = 1_000_000) {
  const clock = { now: start }
  return { clock, now: () => clock.now }
}

describe('LoginRateLimiter', () => {
  it('blocks after the maximum number of failures', () => {
    const { now } = fakeClock()
    const limiter = new LoginRateLimiter(3, 60_000, now)

    limiter.recordFailure('k')
    limiter.recordFailure('k')
    expect(limiter.retryAfterSeconds('k')).toBe(0)

    limiter.recordFailure('k')
    expect(limiter.retryAfterSeconds('k')).toBe(60)
  })

  it('forgets failures once the window has passed', () => {
    const { clock, now } = fakeClock()
    const limiter = new LoginRateLimiter(2, 60_000, now)
    limiter.recordFailure('k')
    limiter.recordFailure('k')

    clock.now += 60_001

    expect(limiter.retryAfterSeconds('k')).toBe(0)
  })

  it('reset clears failures', () => {
    const { now } = fakeClock()
    const limiter = new LoginRateLimiter(1, 60_000, now)
    limiter.recordFailure('k')

    limiter.reset('k')

    expect(limiter.retryAfterSeconds('k')).toBe(0)
  })

  it('keeps keys independent', () => {
    const { now } = fakeClock()
    const limiter = new LoginRateLimiter(1, 60_000, now)
    limiter.recordFailure('a')

    expect(limiter.retryAfterSeconds('b')).toBe(0)
  })
})
