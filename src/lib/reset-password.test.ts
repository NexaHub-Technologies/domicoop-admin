import { describe, expect, it } from "vitest"
import { ApiError } from "./http"
import { confirmResetErrorMessage } from "./reset-password"

describe("confirmResetErrorMessage", () => {
  it("maps Invalid OTP to the wrong-code copy", () => {
    expect(confirmResetErrorMessage(new ApiError(400, "Invalid OTP"))).toBe(
      "That code is wrong or has expired. Check it, or send a new code."
    )
  })

  it("maps Too many attempts to the send-a-new-code copy", () => {
    expect(
      confirmResetErrorMessage(new ApiError(400, "Too many attempts"))
    ).toBe("Too many wrong codes. Send a new code to try again.")
  })

  it("shows any other server text as-is", () => {
    expect(
      confirmResetErrorMessage(new ApiError(400, "Password too weak"))
    ).toBe("Password too weak")
  })
})
