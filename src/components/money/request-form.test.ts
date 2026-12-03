import { describe, expect, it } from "vitest"
import { emptyForm, missing, needsLoan, toRequest } from "./request-form"
import type { RequestKind } from "../../lib/types/money"

const form = (kind: RequestKind, values = {}) => ({
  ...emptyForm(kind),
  reason: "A good reason",
  ...values,
})

describe("the new request form", () => {
  it("says what is missing, one thing at a time", () => {
    expect(missing(form("refund"))).toBe("Choose the member.")
    expect(missing(form("refund", { member_id: "m" }))).toBe(
      "Enter the amount."
    )
    expect(missing(form("refund", { member_id: "m", amount: "0" }))).toBe(
      "Enter the amount."
    )
    expect(
      missing(form("refund", { member_id: "m", amount: "5", reason: "x" }))
    ).toBe("Say why (at least 5 letters).")
    expect(missing(form("refund", { member_id: "m", amount: "5" }))).toBeNull()
  })

  it("asks for a loan only when the money is for a loan", () => {
    expect(needsLoan(form("manual_payment"))).toBe(false)
    expect(
      needsLoan(form("manual_payment", { purpose: "loan_repayment" }))
    ).toBe(true)
    expect(needsLoan(form("write_off"))).toBe(true)
  })

  it("sends only the fields that kind uses", () => {
    const leftovers = {
      member_id: "m",
      loan_id: "l",
      amount: "500",
      reference: "ref",
      month: "2026-12",
    }
    expect(toRequest(form("refund_payer", leftovers))).toEqual({
      kind: "refund_payer",
      reason: "A good reason",
      reference: "ref",
    })
    expect(
      toRequest(
        form("manual_payment", {
          ...leftovers,
          received_on: "2026-12-01",
          proof: " R1 ",
        })
      )
    ).toEqual({
      kind: "manual_payment",
      reason: "A good reason",
      member_id: "m",
      purpose: "contribution",
      month: "2026-12",
      amount: 500,
      received_in: "bank",
      received_on: "2026-12-01",
      proof: "R1",
    })
  })

  it("refuses a correction whose sides are not equal", () => {
    const lines = (credit: string) => [
      { account: "1000", debit: "10.10", credit: "" },
      { account: "1010", debit: "", credit },
    ]
    expect(missing(form("correction", { lines: lines("10") }))).toBe(
      "Debits and credits must be equal."
    )
    expect(missing(form("correction", { lines: lines("10.10") }))).toBeNull()
  })

  it("checks the account number and withdrawal amounts", () => {
    expect(
      missing(
        form("bank_override", {
          member_id: "m",
          loan_id: "l",
          bank_code: "058",
          bank_account: "12345",
        })
      )
    ).toBe("Enter the 10-digit account number.")
    expect(missing(form("withdrawal", { member_id: "m", savings: "-5" }))).toBe(
      "Enter how much to take out."
    )
    expect(
      missing(form("withdrawal", { member_id: "m", savings: "5" }))
    ).toBeNull()
  })
})
