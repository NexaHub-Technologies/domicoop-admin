import { describe, expect, it } from "vitest"
import { loanPayoutStep } from "./loans"
import type { Loan, LoanStatus } from "./loans"
import type { PayoutStatus } from "./money"

const step = (status: LoanStatus, payout?: PayoutStatus) =>
  loanPayoutStep({
    status,
    payout: payout ? { id: "p1", status: payout } : null,
  } as Loan)

describe("what an admin can do about a loan's payout", () => {
  it("offers Pay only when no money can be on the way", () => {
    expect(step("approved")).toBe("pay")
    expect(step("disbursement_failed", "failed")).toBe("pay")
    expect(step("disbursement_failed", "reversed")).toBe("pay")
  })

  it("never offers Pay while a payout is on the way or not known", () => {
    for (const p of ["created", "sending", "sent", "unknown"] as const) {
      expect(step("approved", p)).toBe("check")
      expect(step("disbursement_failed", p)).toBe("check")
    }
    expect(step("approved", "otp")).toBe("code")
  })

  it("offers nothing on loans that are not waiting to be paid", () => {
    for (const s of [
      "pending",
      "under_review",
      "rejected",
      "disbursed",
      "repaying",
      "closed",
    ] as const) {
      expect(step(s)).toBeNull()
      expect(step(s, "failed")).toBeNull()
    }
    expect(step("approved", "done")).toBeNull()
  })
})
