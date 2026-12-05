import postgres from "postgres"
import { serverE2eEnv } from "./env"

let client: postgres.Sql | null = null

/** postgres.js on the e2e branch's unpooled URL. Guarded by serverE2eEnv(). */
export function db(): postgres.Sql {
  if (client) return client
  const env = serverE2eEnv()
  const url = env.DATABASE_URL_UNPOOLED
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is missing from .env.e2e")
  client = postgres(url, { max: 2, onnotice: () => {} })
  return client
}

export async function closeDb(): Promise<void> {
  if (client) await client.end({ timeout: 5 })
  client = null
}

/** The auth rate limit is 10 successful calls/min/IP. Clear it before sign-ins. */
export async function clearAuthRateLimits(): Promise<void> {
  await db()`DELETE FROM rate_limits WHERE key LIKE 'auth:%'`
}

/**
 * Plant a known reset code for `email`, replacing whatever was emailed.
 * Mirrors the recipe in docs/neon-migration.md (Testing against Neon dev).
 */
export async function plantResetCode(
  email: string,
  code: string
): Promise<void> {
  const sql = db()
  const identifier = `forget-password-otp-${email}`
  await sql.begin(async (tx) => {
    await tx`DELETE FROM neon_auth.verification WHERE identifier = ${identifier}`
    await tx`
      INSERT INTO neon_auth.verification (identifier, value, "expiresAt")
      VALUES (
        ${identifier},
        rtrim(translate(encode(sha256(${code}::bytea), 'base64'), '+/', '-_'), '=') || ':0',
        now() + interval '5 minutes'
      )`
  })
}

export async function profileIdByEmail(email: string): Promise<string> {
  const row = (
    await db()<Array<{ id: string }>>`
    SELECT id FROM profiles WHERE email = ${email}`
  ).at(0)
  if (!row) throw new Error(`No profile for ${email}`)
  return row.id
}
