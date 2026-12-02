import type { CreateRequestInput, RequestKind } from "../../lib/types/money"

/**
 * What the "new request" form asks for, per kind, and how its text boxes
 * become the request the server expects. Kept apart from the screen so it can
 * be tested.
 */

export type FieldName =
  | "member"
  | "purpose"
  | "loan"
  | "reference"
  | "amount"
  | "received"
  | "parts"
  | "bank"
  | "lines"
  | "year"

export const KIND_FIELDS: Record<RequestKind, Array<FieldName>> = {
  manual_payment: ["member", "purpose", "amount", "received"],
  place_payment: ["reference", "member", "purpose"],
  refund: ["member", "amount"],
  refund_payer: ["reference"],
  withdrawal: ["member", "parts"],
  bank_override: ["member", "loan", "bank"],
  fee_waiver: ["member"],
  reverse_payment: ["reference"],
  write_off: ["member", "loan"],
  correction: ["lines"],
  close_year: ["year"],
}

export const KIND_HELP: Record<RequestKind, string> = {
  manual_payment:
    "For cash or a bank transfer that did not come through Paystack.",
  place_payment:
    "For a Paystack payment we could not match. Choose where the money should go.",
  refund:
    "For money we owe a member, such as an overpaid loan. It goes to their own bank account.",
  refund_payer:
    "Sends an unmatched Paystack payment back to the card or account it came from.",
  withdrawal:
    "Pays a member from their own savings, deposit or shares. The member must have no open loan.",
  bank_override:
    "Pays an approved loan to an account whose name does not match the member, or a different account. Look at the bank's name for it carefully.",
  fee_waiver: "Lets a member join without paying the joining fee.",
  reverse_payment:
    "Takes back the credit for a payment that was returned or recorded by mistake. It does not send any money.",
  write_off:
    "Stops asking for what is left on a loan, and records it as a loss.",
  correction: "Moves amounts between ledger accounts by hand.",
  close_year:
    "Moves a finished year's income and costs into surplus. Needed before dividends.",
}

export interface FormValues {
  kind: RequestKind
  reason: string
  member_id: string
  loan_id: string
  purpose: "contribution" | "loan_repayment" | "registration"
  month: string
  reference: string
  amount: string
  received_in: "bank" | "cash"
  received_on: string
  proof: string
  savings: string
  deposit: string
  shares: string
  bank_code: string
  bank_name: string
  bank_account: string
  year: string
  lines: Array<{ account: string; debit: string; credit: string }>
}

export function emptyForm(kind: RequestKind = "manual_payment"): FormValues {
  const now = new Date()
  return {
    kind,
    reason: "",
    member_id: "",
    loan_id: "",
    purpose: "contribution",
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    reference: "",
    amount: "",
    received_in: "bank",
    received_on: "",
    proof: "",
    savings: "",
    deposit: "",
    shares: "",
    bank_code: "",
    bank_name: "",
    bank_account: "",
    year: String(now.getFullYear() - 1),
    lines: [
      { account: "", debit: "", credit: "" },
      { account: "", debit: "", credit: "" },
    ],
  }
}

/** True when this form needs a loan to be chosen. */
export function needsLoan(v: FormValues): boolean {
  const fields = KIND_FIELDS[v.kind]
  return (
    fields.includes("loan") ||
    (fields.includes("purpose") && v.purpose === "loan_repayment")
  )
}

const num = (text: string): number | undefined =>
  text.trim() === "" ? undefined : Number(text)

/** The first thing still missing, in plain words, or null when complete. */
export function missing(v: FormValues): string | null {
  const fields = KIND_FIELDS[v.kind]
  if (fields.includes("reference") && !v.reference.trim())
    return "Enter the payment reference."
  if (fields.includes("member") && !v.member_id) return "Choose the member."
  if (needsLoan(v) && !v.loan_id) return "Choose the loan."
  if (fields.includes("purpose") && v.purpose === "contribution" && !v.month)
    return "Choose the month."
  if (fields.includes("amount") && !((num(v.amount) ?? 0) > 0))
    return "Enter the amount."
  if (fields.includes("received")) {
    if (!v.received_on) return "Enter the date the money came in."
    if (!v.proof.trim()) return "Enter the proof, such as a receipt number."
  }
  if (fields.includes("parts")) {
    const parts = [v.savings, v.deposit, v.shares].map((p) => num(p) ?? 0)
    if (parts.some((p) => !(p >= 0)) || parts.every((p) => p === 0))
      return "Enter how much to take out."
  }
  if (fields.includes("bank")) {
    if (!v.bank_code) return "Choose the bank."
    if (!/^\d{10}$/.test(v.bank_account))
      return "Enter the 10-digit account number."
  }
  if (fields.includes("lines")) {
    const used = v.lines.filter((l) => l.account.trim())
    const sum = (side: "debit" | "credit") =>
      used.reduce((t, l) => t + Math.round((num(l[side]) ?? 0) * 100), 0)
    if (used.length < 2) return "Enter at least two lines."
    if (sum("debit") === 0 || sum("debit") !== sum("credit"))
      return "Debits and credits must be equal."
  }
  if (fields.includes("year") && !/^\d{4}$/.test(v.year))
    return "Enter the year."
  if (v.reason.trim().length < 5) return "Say why (at least 5 letters)."
  return null
}

/** Only the fields this kind uses, so a leftover value is never sent. */
export function toRequest(v: FormValues): CreateRequestInput {
  const fields = KIND_FIELDS[v.kind]
  const has = (f: FieldName) => fields.includes(f)
  return {
    kind: v.kind,
    reason: v.reason.trim(),
    ...(has("member") && { member_id: v.member_id }),
    ...(needsLoan(v) && { loan_id: v.loan_id }),
    ...(has("purpose") && {
      purpose: v.purpose,
      ...(v.purpose === "contribution" && { month: v.month }),
    }),
    ...(has("reference") && { reference: v.reference.trim() }),
    ...(has("amount") && { amount: num(v.amount) }),
    ...(has("received") && {
      received_in: v.received_in,
      received_on: v.received_on,
      proof: v.proof.trim(),
    }),
    ...(has("parts") && {
      savings: num(v.savings),
      deposit: num(v.deposit),
      shares: num(v.shares),
    }),
    ...(has("bank") && {
      bank_code: v.bank_code,
      bank_name: v.bank_name,
      bank_account: v.bank_account,
    }),
    ...(has("lines") && {
      lines: v.lines
        .filter((l) => l.account.trim())
        .map((l) => ({
          account: l.account.trim(),
          debit: num(l.debit),
          credit: num(l.credit),
        })),
    }),
    ...(has("year") && { year: Number(v.year) }),
  }
}
