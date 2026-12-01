import { ApiError } from "./http"

/** Map the server's plain-text 400 messages to operator-facing copy. */
export function confirmResetErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) {
    return "Something went wrong. Please try again."
  }
  if (err.status === 0) {
    return "Couldn't reach the server. Check your connection and retry."
  }
  if (err.status === 400) {
    if (err.message === "Invalid OTP") {
      return "That code is wrong or has expired. Check it, or send a new code."
    }
    if (err.message === "Too many attempts") {
      return "Too many wrong codes. Send a new code to try again."
    }
  }
  return err.message
}
