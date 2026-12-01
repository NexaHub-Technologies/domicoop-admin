import { API_URL, STUB_URL, e2ePassword } from "./env"
import { clearAuthRateLimits } from "./db"

export interface ApiResult<T = unknown> {
  status: number
  body: T
}

/** Call the API server directly. Plain-text error bodies come back as strings. */
export async function api<T = unknown>(
  path: string,
  init: { method?: string; token?: string; body?: unknown } = {}
): Promise<ApiResult<T>> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  const text = await res.text()
  let body: unknown = text
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    // plain-text error
  }
  return { status: res.status, body: body as T }
}

export interface Session {
  access_token: string
  refresh_token: string
  user: { id: string; email: string; role: string }
}

/** Sign in through the API (not the UI). Clears the auth rate limit first. */
export async function apiLogin(
  email: string,
  password = e2ePassword()
): Promise<Session> {
  await clearAuthRateLimits()
  const res = await api<Session>("/v1/auth/login", {
    method: "POST",
    body: { email, password },
  })
  if (res.status !== 200) {
    throw new Error(
      `Login for ${email} failed: ${res.status} ${JSON.stringify(res.body)}`
    )
  }
  return res.body
}

export async function stub<T = unknown>(
  path: string,
  method = "GET"
): Promise<T> {
  const res = await fetch(`${STUB_URL}${path}`, { method })
  return (await res.json()) as T
}

/** A 1×1 transparent PNG, as the mobile app sends signatures. */
export const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
