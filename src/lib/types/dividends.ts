export interface Dividend {
  id: string
  member_id: string
  amount: number // naira
  year: number
  paystack_transfer_ref: string | null
  /**
   * Per the CHECK constraint in 20240601_initial_schema.sql. `pending` is the
   * column default: approved, and not paid yet.
   */
  status: "pending" | "processing" | "success" | "failed"
  created_at: string
  profiles: {
    full_name: string
    member_no: string | null
  }
}

export interface DividendsListResponse {
  data: Array<Dividend>
  total: null
}

export interface PreviewDividendInput {
  year: number
  total_amount: number // pool to share, in NAIRA
}

// POST /dividends/preview. Worked out by the server; nothing is saved.
export interface DividendPreviewEntry {
  member_id: string
  full_name: string
  member_no: string | null
  /** Shares and savings held at the end of the year. Naira. */
  contribution_amount: number
  dividend_amount: number // naira
}

export interface PreviewDividendResponse {
  year: number
  total_amount: number // naira
  available_surplus: number // naira
  total_members: number
  grand_total_contributions: number // naira
  preview: Array<DividendPreviewEntry>
}

export interface DividendStatus {
  enabled: boolean
  available_surplus: number // naira
}

/**
 * A frozen dividend list. The secretary and the president both sign it before
 * anything can be paid, and nobody can change it after it is made.
 */
export interface DividendRun {
  id: string
  year: number
  total_amount: number // naira
  status: "draft" | "approved" | "cancelled"
  created_by: string
  created_at: string
  secretary_id: string | null
  president_id: string | null
  secretary_name: string | null
  president_name: string | null
  approved_at: string | null
  members: number
  paid: number
}

export interface DividendRunItem {
  id: string
  member_id: string
  full_name: string
  member_no: string | null
  held: number // naira
  amount: number // naira
  status: "not approved" | Dividend["status"]
}

export interface DividendRunDetail extends Omit<
  DividendRun,
  "secretary_name" | "president_name" | "members" | "paid"
> {
  items: Array<DividendRunItem>
}

/** POST /dividends/runs/:id/pay — one line per member. Safe to press again. */
export interface PayRunResponse {
  results: Array<{
    member_id: string
    status: string
    error?: string
  }>
  /** Members not reached in time. Press pay again for them. */
  remaining: number
}

export interface GetDividendsParams {
  year?: number
}
