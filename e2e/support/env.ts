import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))

export const ROOT = resolve(here, "../..")
export const SERVER_DIR = resolve(ROOT, "../domicoop-server")
export const SERVER_E2E_ENV = resolve(SERVER_DIR, ".env.e2e")
export const AUTH_DIR = resolve(ROOT, "e2e/.auth")

export const API_PORT = 3100
export const PORTAL_PORT = 3101
export const STUB_PORT = 3199
export const API_URL = `http://localhost:${API_PORT}`
export const PORTAL_URL = `http://localhost:${PORTAL_PORT}`
export const STUB_URL = `http://localhost:${STUB_PORT}`

const localEnv = resolve(ROOT, "e2e/.env")
if (existsSync(localEnv)) process.loadEnvFile(localEnv)

/** Every e2e account signs in with this. Lives in e2e/.env (gitignored). */
export function e2ePassword(): string {
  const pw = process.env.E2E_PASSWORD
  if (!pw || pw.length < 8) {
    throw new Error(
      "E2E_PASSWORD is missing or shorter than 8 characters. Set it in e2e/.env."
    )
  }
  return pw
}

function parseEnvFile(path: string): Partial<Record<string, string>> {
  const out: Partial<Record<string, string>> = {}
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!m) continue
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2")
  }
  return out
}

/**
 * Read ../domicoop-server/.env.e2e, refusing anything but the `e2e` branch.
 *
 * The branch holds a copy of real member data, so a helper pointed at the
 * wrong branch would scrub or rewrite real rows. Every database helper goes
 * through here first.
 */
export function serverE2eEnv(): Partial<Record<string, string>> {
  if (!existsSync(SERVER_E2E_ENV)) {
    throw new Error(
      `${SERVER_E2E_ENV} is missing. In ../domicoop-server run: neon env pull --branch e2e --file .env.e2e`
    )
  }
  const env = parseEnvFile(SERVER_E2E_ENV)
  if (env.NEON_BRANCH !== "e2e") {
    throw new Error(
      `${SERVER_E2E_ENV} has NEON_BRANCH=${env.NEON_BRANCH ?? "(unset)"}; refusing to touch any branch but e2e.`
    )
  }
  return env
}

export const ACCOUNTS = {
  secretary: {
    email: "e2e-secretary@example.com",
    name: "E2E Secretary",
  },
  president: {
    email: "e2e-president@example.com",
    name: "E2E President",
  },
  // Pays loans out: the payer must not be one of the two who signed. Also the
  // super admin who changes money rules.
  payer: { email: "e2e-payer@example.com", name: "E2E Payer" },
  reset: { email: "e2e-reset@example.com", name: "E2E Reset Admin" },
  member: {
    email: "e2e-admin-member@example.com",
    name: "E2E Admin Member",
    phone: "08000000001",
    address: "1 E2E Close, Testville",
    member_no: "E2E-0001",
    bank_name: "Test Bank",
    bank_account: "0123456789",
    bank_code: "999",
  },
  pending: {
    email: "e2e-admin-pending@example.com",
    name: "E2E Admin Pending",
    phone: "08000000002",
    address: "2 E2E Close, Testville",
  },
} as const
