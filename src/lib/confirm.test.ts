import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearConfirmation, registerPasswordPrompt } from "./confirm"
import { ApiError, authedRequest } from "./http"
import { session } from "./session"
import type { PasswordPrompt } from "./confirm"

/**
 * A pretend server: money actions need a confirmation, and only the right
 * password gives one.
 */
function pretendServer() {
  const paid: Array<string | null> = []
  let issued = 0
  let valid: string | null = null
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    const header = new Headers(init.headers).get("x-money-confirm")
    if (url.endsWith("/v1/auth/confirm-password")) {
      const { password } = JSON.parse(init.body as string)
      if (password !== "right") {
        return Promise.resolve(
          json(403, { error: "Wrong password", reason: "wrong_password" })
        )
      }
      valid = `pass-${++issued}`
      return Promise.resolve(
        json(200, { confirm_token: valid, expires_at: "2000-01-01" })
      )
    }
    if (init.method === "POST" && (!header || header !== valid)) {
      return Promise.resolve(
        json(403, {
          error: "Enter your password again to continue.",
          reason: "confirm_password",
        })
      )
    }
    if (init.method === "POST") paid.push(header)
    return Promise.resolve(json(200, { ok: true, header }))
  })
  vi.stubGlobal("fetch", fetchMock)
  return {
    paid,
    expire: () => {
      valid = null
    },
    asked: () =>
      fetchMock.mock.calls.filter(([url]) =>
        url.endsWith("/v1/auth/confirm-password")
      ).length,
  }
}

const pay = () => authedRequest("/v1/loans/1/disburse", { method: "POST" })

describe("password before money actions", () => {
  let server: ReturnType<typeof pretendServer>
  let prompts: Array<PasswordPrompt>
  let unregister: () => void

  beforeEach(async () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
    vi.stubGlobal("localStorage", storage)
    vi.stubGlobal("window", {
      localStorage: storage,
      dispatchEvent: () => true,
    })
    await session.setTokens("access", "refresh")
    clearConfirmation()
    server = pretendServer()
    prompts = []
    unregister = registerPasswordPrompt((p) => prompts.push(p))
  })

  afterEach(() => {
    unregister()
    vi.unstubAllGlobals()
  })

  const opened = (n = 1) => vi.waitFor(() => expect(prompts).toHaveLength(n))

  it("asks once, sends the action, and does not ask again for the next one", async () => {
    const first = pay()
    await opened()
    expect(server.paid).toHaveLength(0)
    await prompts[0].submit("right")
    await first
    await pay()
    expect(server.paid).toEqual(["pass-1", "pass-1"])
    expect(prompts).toHaveLength(1)
  })

  it("a wrong password sends nothing and can be tried again", async () => {
    const action = pay()
    await opened()
    await expect(prompts[0].submit("wrong")).rejects.toThrow("Wrong password")
    expect(server.paid).toHaveLength(0)
    await prompts[0].submit("right")
    await action
    expect(server.paid).toHaveLength(1)
  })

  it("cancelling sends nothing", async () => {
    const action = pay()
    await opened()
    prompts[0].cancel()
    await expect(action).rejects.toThrow("Cancelled")
    expect(server.paid).toHaveLength(0)
  })

  it("two actions at once share one question", async () => {
    const both = Promise.all([pay(), pay()])
    await opened()
    await prompts[0].submit("right")
    await both
    expect(prompts).toHaveLength(1)
    expect(server.asked()).toBe(1)
    expect(server.paid).toHaveLength(2)
  })

  it("asks again when the server says the confirmation ran out", async () => {
    const first = pay()
    await opened()
    await prompts[0].submit("right")
    await first
    server.expire()
    const second = pay()
    await opened(2)
    await prompts[1].submit("right")
    await second
    expect(server.paid).toEqual(["pass-1", "pass-2"])
  })

  it("is not sent on reads, and is gone after sign-out", async () => {
    const first = pay()
    await opened()
    await prompts[0].submit("right")
    await first
    const read = await authedRequest<{ header: string | null }>("/v1/loans/")
    expect(read.header).toBeNull()
    clearConfirmation()
    const second = pay()
    await opened(2)
    prompts[1].cancel()
    await expect(second).rejects.toBeInstanceOf(ApiError)
  })
})
