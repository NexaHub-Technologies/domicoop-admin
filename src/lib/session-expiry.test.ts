import { describe, it, expect, beforeEach, vi, afterEach } from "vitest"
import { ApiError, authedRequest, getFreshToken } from "./http"
import { session } from "./session"
import { getStoredAuth, setStoredUser, AUTH_STORAGE_KEY } from "./auth-storage"

/**
 * Minimal browser storage — vitest runs in node, where neither `window` nor
 * `localStorage` exists.
 *
 * Both are stubbed deliberately: `session.ts` reads `window.localStorage`
 * (so it degrades safely during SSR) while `auth-storage.ts` reads the bare
 * `localStorage` global. Stubbing only one makes this test pass for the wrong
 * reason — the token path silently no-ops and the refresh branch under test
 * never runs.
 */
function installLocalStorage() {
  const store = new Map<string, string>()
  const api = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  }
  vi.stubGlobal("localStorage", api)
  vi.stubGlobal("window", { localStorage: api, dispatchEvent: () => true })
  return store
}

describe("session expiry", () => {
  let store: Map<string, string>

  beforeEach(async () => {
    store = installLocalStorage()
    setStoredUser({
      id: "a1",
      email: "admin@x.com",
      role: "admin",
      name: "Admin",
    })
    await session.setTokens("expired-access", "dead-refresh")
  })

  afterEach(() => vi.unstubAllGlobals())

  it("signs the admin out when the refresh token is no longer valid", async () => {
    // The access token has expired and the refresh token is rejected too —
    // the ordinary "I came back the next morning" case.
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "Invalid or expired token" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          })
      )
    )

    await expect(authedRequest("/v1/members/me")).rejects.toThrow()

    // Tokens are dropped — this part already works.
    expect(await session.getToken()).toBeNull()
    expect(await session.getRefreshToken()).toBeNull()

    // ...but the stored identity must go too, or the route guard keeps letting
    // them in while every request 401s: a signed-in-looking app that can do
    // nothing, and cannot recover without clearing site data by hand.
    expect(store.has(AUTH_STORAGE_KEY)).toBe(false)
    expect(getStoredAuth().isAuthenticated).toBe(false)
  })

  it("keeps the session when refresh is rate-limited (429)", async () => {
    // /v1/auth/* is rate-limited per IP across all server instances, so an
    // office sharing one IP can get a 429 from /refresh. That is not a dead
    // session — keep the tokens and let the next request try again.
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith("/v1/auth/refresh")
          ? new Response(JSON.stringify({ error: "Too many requests" }), {
              status: 429,
              headers: { "content-type": "application/json" },
            })
          : new Response(
              JSON.stringify({ error: "Invalid or expired token" }),
              {
                status: 401,
                headers: { "content-type": "application/json" },
              }
            )
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const err = await authedRequest("/v1/members/me").catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(429)

    expect(await session.getToken()).toBe("expired-access")
    expect(await session.getRefreshToken()).toBe("dead-refresh")
    expect(getStoredAuth().isAuthenticated).toBe(true)
  })

  it("keeps the session when refresh fails at the network level", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/v1/auth/refresh")
          ? Promise.reject(new TypeError("offline"))
          : Promise.resolve(new Response("Unauthorized", { status: 401 }))
      )
    )

    const err = await authedRequest("/v1/members/me").catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(0)
    expect(await session.getToken()).toBe("expired-access")
    expect(getStoredAuth().isAuthenticated).toBe(true)
  })
})

function jwt(exp: number): string {
  const b64url = (o: object) =>
    btoa(JSON.stringify(o))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
  return `${b64url({ alg: "EdDSA" })}.${b64url({ exp })}.sig`
}

describe("getFreshToken", () => {
  beforeEach(() => {
    installLocalStorage()
    setStoredUser({
      id: "a1",
      email: "admin@x.com",
      role: "admin",
      name: "Admin",
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it("returns the stored token while it has more than 60 s left", async () => {
    const token = jwt(Math.floor(Date.now() / 1000) + 600)
    await session.setTokens(token, "r1")
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    expect(await getFreshToken()).toBe(token)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("refreshes a token that is about to expire", async () => {
    await session.setTokens(jwt(Math.floor(Date.now() / 1000) + 30), "r1")
    const fresh = jwt(Math.floor(Date.now() / 1000) + 900)
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              access_token: fresh,
              refresh_token: "r2",
              expires_in: 900,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
      )
    )

    expect(await getFreshToken()).toBe(fresh)
    expect(await session.getRefreshToken()).toBe("r2")
  })

  it("ends the session when the refresh token is rejected", async () => {
    await session.setTokens(jwt(Math.floor(Date.now() / 1000) - 10), "dead")
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response("Invalid or expired refresh token", { status: 401 })
        )
      )
    )

    expect(await getFreshToken()).toBeNull()
    expect(getStoredAuth().isAuthenticated).toBe(false)
  })
})
