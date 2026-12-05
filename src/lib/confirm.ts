import { SESSION_ENDED_EVENT } from "./auth-storage"
import { ApiError } from "./http"

/**
 * Password confirmation for money actions.
 *
 * The server refuses any action that moves money, or changes a money rule,
 * unless the request carries a fresh confirmation (`x-money-confirm`). An
 * admin gets one by typing their password again, and it lasts 5 minutes.
 *
 * This module keeps the confirmation in memory only: never in localStorage, so
 * it is gone on reload and cannot be read from disk.
 */

export const CONFIRM_HEADER = "x-money-confirm"

export interface PasswordPrompt {
  /** Check the password with the server. Throws when it is wrong. */
  submit: (password: string) => Promise<void>
  cancel: () => void
}

let current: string | null = null
let pending: Promise<void> | null = null
let openPrompt: ((prompt: PasswordPrompt) => void) | null = null

/**
 * The confirmation to send, if there is one. It may have run out: the server
 * decides that, and `authedRequest` then asks for the password again.
 */
export function currentConfirmation(): string | null {
  return current
}

export function clearConfirmation(): void {
  current = null
}

/** The dialog registers itself here. Returns a function that unregisters it. */
export function registerPasswordPrompt(
  open: (prompt: PasswordPrompt) => void
): () => void {
  openPrompt = open
  return () => {
    if (openPrompt === open) openPrompt = null
  }
}

export function isConfirmationRequired(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 403 &&
    (err.body as { reason?: string } | undefined)?.reason === "confirm_password"
  )
}

/**
 * Ask for the password and keep the confirmation the server returns.
 *
 * Several requests can be refused at once (two panels loading together), so
 * they share one prompt instead of stacking dialogs.
 */
export function askForConfirmation(
  confirm: (password: string) => Promise<{ confirm_token: string }>
): Promise<void> {
  if (pending) return pending
  const open = openPrompt
  if (!open) {
    return Promise.reject(
      new ApiError(403, "Enter your password again to do this.")
    )
  }
  pending = new Promise<void>((resolve, reject) => {
    open({
      submit: async (password) => {
        const res = await confirm(password)
        current = res.confirm_token
        resolve()
      },
      cancel: () => reject(new ApiError(0, "Cancelled. Nothing was changed.")),
    })
  }).finally(() => {
    pending = null
  })
  return pending
}

// A confirmation belongs to the person who typed the password. Drop it the
// moment their session ends, so the next person cannot use it.
if (typeof window !== "undefined") {
  window.addEventListener(SESSION_ENDED_EVENT, clearConfirmation)
}
