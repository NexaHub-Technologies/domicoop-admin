import {
  CONFIRM_HEADER,
  askForConfirmation,
  clearConfirmation,
  currentConfirmation,
  isConfirmationRequired,
} from "./confirm"
import { session } from "./session"
import { endSession } from "./auth-storage"

const BASE_URL = import.meta.env.VITE_API_BASE_URL

if (!BASE_URL) {
  console.error(
    "ERROR: VITE_API_BASE_URL is not defined. Set it in your .env file."
  )
}

const REQUEST_TIMEOUT_MS = 60000

export class ApiError extends Error {
  status: number
  body?: unknown

  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.body = body
  }
}

type RequestMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH"

type RequestOptions = {
  method?: RequestMethod
  body?: unknown
  token?: string
  headers?: Record<string, string>
}

export async function request<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { method = "GET", body, token, headers: customHeaders } = options

  if (!BASE_URL) {
    throw new ApiError(
      0,
      "VITE_API_BASE_URL is not configured. Set it in your .env file."
    )
  }

  const isFormData = body instanceof FormData
  const hasBody = body !== undefined

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        ...(!isFormData && hasBody ? { "Content-Type": "application/json" } : {}),
        ...customHeaders,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: isFormData ? body : hasBody ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError(
        0,
        "Request timed out. Check your connection and try again."
      )
    }
    throw new ApiError(
      0,
      "Network request failed. Check your connection and try again."
    )
  } finally {
    clearTimeout(timeout)
  }

  const contentType = res.headers.get("content-type")
  let data: T

  if (contentType?.includes("application/json")) {
    data = await res.json()
  } else {
    const text = await res.text()
    if (!res.ok)
      throw new ApiError(
        res.status,
        text.trim() || `Request failed: ${res.status}`,
        text
      )
    data = text as unknown as T
  }

  if (!res.ok) {
    let errorMessage = `Request failed: ${res.status}`
    // Surface whatever the server actually said. Some endpoints return the
    // `{ error }` / `{ message }` envelope; others return a bare JSON string
    // (e.g. "Invalid login credentials").
    if (typeof data === "string" && data.trim()) {
      errorMessage = data
    } else if (data && typeof data === "object") {
      const errorData = data as { message?: string; error?: string }
      if (errorData.message) errorMessage = errorData.message
      else if (errorData.error) errorMessage = errorData.error
    }
    throw new ApiError(res.status, errorMessage, data)
  }

  return data
}

let refreshPromise: Promise<boolean> | null = null

/**
 * Exchange the refresh token for a new pair.
 *
 * Resolves `true` on success and `false` when there is no refresh token or the
 * server answers 401 — the session is dead and the caller should end it.
 * Anything else (429 from the shared auth rate limit, a network failure, a
 * 5xx) is rethrown as-is: the tokens are kept, so the next request can try
 * again rather than signing an office full of admins out at once.
 */
const refreshSession = async (): Promise<boolean> => {
  const refreshToken = await session.getRefreshToken()
  if (!refreshToken) return false

  try {
    const data = await request<{ access_token: string; refresh_token: string }>(
      "/v1/auth/refresh",
      { method: "POST", body: { refresh_token: refreshToken } }
    )
    await session.setTokens(data.access_token, data.refresh_token)
    return true
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return false
    throw err
  }
}

/** De-duplicated refresh: concurrent callers share one in-flight request. */
function refreshOnce(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = refreshSession().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

/** Seconds since epoch at which `token` expires, or null if unreadable. */
export function tokenExpiry(token: string): number | null {
  const payload = token.split(".")[1]
  if (!payload) return null
  try {
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/")
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4)
    const claims = JSON.parse(atob(padded)) as { exp?: unknown }
    return typeof claims.exp === "number" ? claims.exp : null
  } catch {
    return null
  }
}

const FRESH_TOKEN_MARGIN_S = 60

/**
 * The stored access token, refreshed first when it has (nearly) expired.
 *
 * Access tokens last 15 minutes. The notification socket reconnects every few
 * minutes and a 401 on the upgrade surfaces only as close code 1006, so it
 * must never be handed a stale token. A failed refresh falls back to the
 * stored token — the REST layer decides whether the session is over.
 */
export async function getFreshToken(): Promise<string | null> {
  const token = await session.getToken()
  if (!token) return null
  const exp = tokenExpiry(token)
  if (exp !== null && exp - Date.now() / 1000 > FRESH_TOKEN_MARGIN_S) {
    return token
  }
  try {
    const refreshed = await refreshOnce()
    if (!refreshed) {
      await endSession()
      return null
    }
  } catch {
    // Transient (429 / network / 5xx): keep the session, try the old token.
  }
  return session.getToken()
}

async function sendAuthed<T>(
  path: string,
  options: Omit<RequestOptions, "token">
): Promise<T> {
  const token = await session.getToken()
  if (!token) {
    // No token but possibly still a stored identity — the zombie state. End the
    // session properly so the route guard stops admitting them.
    await endSession()
    throw new ApiError(401, "Not authenticated")
  }

  try {
    const result = await request<T>(path, { ...options, token })
    session.touch().catch(() => {})
    return result
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err

    // A transient refresh failure (429 / network / 5xx) propagates from
    // here with the tokens intact; only a 401 from /refresh ends the session.
    const refreshed = await refreshOnce()

    if (!refreshed) {
      // The refresh token is spent. Tear down BOTH halves of the session, not
      // just the tokens — see endSession().
      await endSession()
      throw err
    }

    const newToken = await session.getToken()
    const result = await request<T>(path, {
      ...options,
      token: newToken ?? undefined,
    })
    session.touch().catch(() => {})
    return result
  }
}

/** Money actions carry the password confirmation; reads never need it. */
function withConfirmation(
  options: Omit<RequestOptions, "token">
): Omit<RequestOptions, "token"> {
  const token = currentConfirmation()
  if (!token || !options.method || options.method === "GET") return options
  return {
    ...options,
    headers: { ...options.headers, [CONFIRM_HEADER]: token },
  }
}

export async function authedRequest<T>(
  path: string,
  options: Omit<RequestOptions, "token"> = {}
): Promise<T> {
  try {
    return await sendAuthed<T>(path, withConfirmation(options))
  } catch (err) {
    if (!isConfirmationRequired(err)) throw err

    // The server wants the password first. It checks this before doing
    // anything, so sending the same request again afterwards is safe.
    clearConfirmation()
    await askForConfirmation((password) =>
      sendAuthed("/v1/auth/confirm-password", {
        method: "POST",
        body: { password },
      })
    )
    return sendAuthed<T>(path, withConfirmation(options))
  }
}
