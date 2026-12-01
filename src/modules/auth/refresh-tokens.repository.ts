import { and, eq, isNull } from 'drizzle-orm'

import type { Executor } from '../../db/client.js'
import { refreshTokens, type RefreshToken } from '../../db/schema.js'

export async function insertRefreshToken(
  db: Executor,
  data: Pick<RefreshToken, 'userId' | 'tokenHash' | 'familyId' | 'expiresAt'>,
): Promise<void> {
  await db.insert(refreshTokens).values(data)
}

/** Row lock: two concurrent refreshes with the same token can't both succeed. */
export async function findRefreshTokenForUpdate(
  db: Executor,
  tokenHash: string,
): Promise<RefreshToken | undefined> {
  const [token] = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .for('update')
    .limit(1)
  return token
}

export async function revokeRefreshToken(db: Executor, id: number, at: Date): Promise<void> {
  await db.update(refreshTokens).set({ revokedAt: at }).where(eq(refreshTokens.id, id))
}

export async function revokeTokenFamily(db: Executor, familyId: string, at: Date): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: at })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
}
