/** The live API. Only a Vercel production build may use it. */
export const PRODUCTION_API_HOST = "api.domicoop.org"

/**
 * Throws when a build is paired with the wrong API.
 *
 * Runs from vite.config.ts, so it covers `vite dev`, `vite preview` and every
 * build. `vercelEnv` is Vercel's VERCEL_ENV and is unset on a local machine.
 */
export function assertApiHost(
  vercelEnv: string | undefined,
  apiBaseUrl: string | undefined
): void {
  const host = hostOf(apiBaseUrl)

  if (vercelEnv === "production") {
    if (host !== PRODUCTION_API_HOST) {
      throw new Error(
        `Production builds must use https://${PRODUCTION_API_HOST}, but VITE_API_BASE_URL is ${apiBaseUrl || "not set"}.`
      )
    }
    return
  }

  if (host === PRODUCTION_API_HOST) {
    throw new Error(
      `Only production builds may use the live API (${PRODUCTION_API_HOST}). Set VITE_API_BASE_URL=https://api-dev.domicoop.org.`
    )
  }
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    // A fully qualified name may end in a dot: "api.domicoop.org." is the same host.
    return new URL(url.trim()).hostname.replace(/\.$/, "")
  } catch {
    return null
  }
}
