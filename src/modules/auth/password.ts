import { randomBytes } from 'node:crypto'

import { hash, verify } from '@node-rs/argon2'

// Argon2id with the library defaults (OWASP-recommended memory and time cost).
export function hashPassword(password: string): Promise<string> {
  return hash(password)
}

// Verified against when the email is unknown, so "no such user" and "wrong password"
// take the same time and can't be told apart by response timing.
const dummyHash = hash(randomBytes(16).toString('hex'))

export async function verifyPassword(
  password: string,
  passwordHash: string | null,
): Promise<boolean> {
  if (passwordHash === null) {
    await verify(await dummyHash, password)
    return false
  }
  return verify(passwordHash, password)
}
