// The money screens: /v1/money on the server. Every `amount` is in naira; the
// `_kobo` columns that come along are the stored whole numbers.

export type PayoutStatus =
  | "created"
  | "sending"
  | "otp"
  | "sent"
  | "unknown"
  | "done"
  | "failed"
  | "reversed"

export const PAYOUT_LABELS: Record<PayoutStatus, string> = {
  created: "Ready to send",
  sending: "Sending",
  otp: "Needs the code",
  sent: "With the bank",
  unknown: "Not known yet",
  done: "Paid",
  failed: "Failed",
  reversed: "Sent back",
}

export interface Payout {
  id: string
  reference: string
  purpose: "loan" | "dividend" | "refund" | "withdrawal"
  member_id: string
  loan_id: string | null
  amount: number
  account_name: string
  bank_name: string | null
  bank_account: string
  status: PayoutStatus
  error: string | null
  created_at: string
  done_at: string | null
  member_name: string
  member_no: string | null
  requested_by_name: string | null
  approved_by_name: string | null
}

export type CaseKind =
  | "unmatched_payment"
  | "owed_back"
  | "dispute"
  | "refund"
  | "payout_problem"
  | "daily_check"

export const CASE_LABELS: Record<CaseKind, string> = {
  unmatched_payment: "Payment we could not place",
  owed_back: "Money to give back",
  dispute: "Dispute with the bank",
  refund: "Refund",
  payout_problem: "Payout problem",
  daily_check: "Daily check",
}

export interface MoneyCase {
  id: string
  kind: CaseKind
  reference: string | null
  member_id: string | null
  loan_id: string | null
  amount: number | null
  reason: string
  details: Record<string, unknown>
  status: "open" | "closed"
  opened_at: string
  closed_at: string | null
  resolution: string | null
  member_name: string | null
  member_no: string | null
}

export type RequestKind =
  | "manual_payment"
  | "place_payment"
  | "refund"
  | "refund_payer"
  | "withdrawal"
  | "bank_override"
  | "fee_waiver"
  | "reverse_payment"
  | "write_off"
  | "correction"
  | "close_year"

export const REQUEST_LABELS: Record<RequestKind, string> = {
  manual_payment: "Record cash or a bank payment",
  place_payment: "Place an unmatched payment",
  refund: "Give money back to a member",
  refund_payer: "Send an unmatched payment back",
  withdrawal: "Member withdrawal",
  bank_override: "Pay to a name that does not match",
  fee_waiver: "Waive the joining fee",
  reverse_payment: "Undo a payment",
  write_off: "Write off a loan",
  correction: "Correct the ledger",
  close_year: "Close the year",
}

export interface MoneyRequest {
  id: string
  kind: RequestKind
  member_id: string | null
  loan_id: string | null
  amount: number | null
  payload: Record<string, unknown>
  reason: string
  status: "pending" | "approved" | "rejected"
  requested_by: string
  requested_at: string
  decided_by: string | null
  decided_at: string | null
  result: Record<string, unknown> | null
  member_name: string | null
  member_no: string | null
  requested_by_name: string | null
  decided_by_name: string | null
}

/** POST /money/requests. Which fields are needed depends on the kind. */
export interface CreateRequestInput {
  kind: RequestKind
  reason: string
  member_id?: string
  loan_id?: string
  amount?: number
  reference?: string
  purpose?: "contribution" | "loan_repayment" | "registration"
  month?: string
  received_in?: "bank" | "cash"
  received_on?: string
  proof?: string
  bank_name?: string
  bank_account?: string
  bank_code?: string
  savings?: number
  deposit?: number
  shares?: number
  year?: number
  lines?: Array<{ account: string; debit?: number; credit?: number }>
}

export interface MoneySettings {
  loan_interest_rate: number
  loan_min_amount: number
  loan_max_amount: number
  loan_savings_multiple: number | null
  loan_min_months: number
  split_basis: "month" | "payment"
  allow_pending_contributions: boolean
  payer_must_not_sign: boolean
  bank_wait_hours: number
  office_wait_hours: number
  payouts_enabled: boolean
  payouts_stopped_reason: string | null
  dividends_enabled: boolean
  manual_settlement: boolean
  ledger_reads: boolean
  updated_at: string
  /** True when payouts are off here, or switched off on the server itself. */
  payouts_stopped_now: boolean
}

export type MoneySettingsInput = Partial<
  Omit<
    MoneySettings,
    "payouts_stopped_reason" | "updated_at" | "payouts_stopped_now"
  >
>

export interface DailyCheck {
  id: string
  started_at: string
  ended_at: string | null
  ok: boolean | null
  checks: Array<{
    name: string
    ok: boolean
    /** One plain sentence. */
    result: string
    problems?: Array<unknown>
    stops_payouts?: boolean
    skipped?: boolean
  }>
  error: string | null
}

export interface MoneySummary {
  open_cases: number
  unmatched: number
  pending_requests: number
  moving_payouts: number
  unfinished_events: number
  payouts_stopped: boolean
  last_check: DailyCheck | null
}

export interface TrialBalance {
  accounts: Array<{
    code: string
    name: string
    kind: string
    balance: number
    accounts: number
  }>
  total_debits: number
  total_credits: number
}

export interface LedgerEntry {
  id: string
  event_key: string
  kind: string
  happened_at: string
  note: string | null
  details: Record<string, unknown>
  actor: string
  lines: Array<{
    account: string
    name: string
    member: string | null
    debit: number
    credit: number
  }>
}

/** GET /money/members/:id — what the ledger says a member holds. Naira. */
export interface MemberBalances {
  shares: number
  savings: number
  deposit: number
  owed_back: number
  dividends: number
}

export interface Page<T> {
  data: Array<T>
  total: number
}
