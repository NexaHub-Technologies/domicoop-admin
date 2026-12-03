import { API_URL, STUB_URL, e2ePassword } from "./env"
import { clearAuthRateLimits } from "./db"

export interface ApiResult<T = unknown> {
  status: number
  body: T
}

/** Call the API server directly. Plain-text error bodies come back as strings. */
export async function api<T = unknown>(
  path: string,
  init: {
    method?: string
    token?: string
    body?: unknown
    /** From confirmToken(): proof the password was just entered. */
    confirm?: string
  } = {}
): Promise<ApiResult<T>> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.confirm ? { "x-money-confirm": init.confirm } : {}),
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

/** What the password prompt does: turn the password into a confirmation. */
export async function confirmToken(token: string): Promise<string> {
  await clearAuthRateLimits()
  const res = await api<{ confirm_token: string }>(
    "/v1/auth/confirm-password",
    { method: "POST", token, body: { password: e2ePassword() } }
  )
  if (res.status !== 200) {
    throw new Error(`confirm-password failed: ${JSON.stringify(res.body)}`)
  }
  return res.body.confirm_token
}

export async function stub<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown
): Promise<T> {
  const res = await fetch(`${STUB_URL}${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  })
  return (await res.json()) as T
}

export interface Intent {
  reference: string
  email: string
  amount_kobo: number
}

/** Pay at the pretend Paystack, as the app does after asking for an intent. */
export async function payAtPaystack(
  intent: Intent,
  over: { amount?: number; email?: string } = {}
) {
  await stub("/__e2e/charge", "POST", {
    reference: intent.reference,
    amount: over.amount ?? intent.amount_kobo,
    email: over.email ?? intent.email,
  })
}

/** A 1×1 transparent PNG, as the mobile app sends signatures. */
export const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
