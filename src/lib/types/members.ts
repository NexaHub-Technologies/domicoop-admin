import type { Member } from "./auth"

// Per the API contract (§4), PATCH /members/:id intentionally does NOT accept
// `role`. Granting admin is done via POST /admins, never by editing a member.
// It does not accept `member_no` either: the server gives out the numbers.
export interface AdminUpdateMemberInput {
  status?: "pending" | "active" | "suspended"
}

export interface CreateMemberInput {
  email: string
  password: string
  full_name: string
  phone: string
  address: string
  next_of_kin?: string
}

export interface PaginatedMembersResponse {
  data: Array<Member>
  total: number | null
  page: number
  limit: number
}

/**
 * GET /members/:id/statement — the member's year at a glance. Amounts are in
 * naira. `contributions.total` sums only the year's successful rows.
 */
export interface MemberStatement {
  year: number
  member: Pick<
    Member,
    | "id"
    | "full_name"
    | "member_no"
    | "phone"
    | "address"
    | "status"
    | "created_at"
  >
  contributions: {
    total: number
    items: Array<{
      id: string
      amount: number | string
      month: string
      year: number
      payment_status: string
      created_at: string
    }>
  }
  loans: {
    total: number
    active: number
    outstanding_balance: number
    items: Array<{
      id: string
      amount_requested: number | string
      amount_approved: number | string | null
      type: string
      status: string
      created_at: string
    }>
  }
  transactions: { total: number; items: Array<Record<string, unknown>> }
}

/** One line of the member's activity feed, derived from the statement. */
export interface StatementEntry {
  id: string
  type: "contribution" | "loan"
  description: string
  amount: number
  date: string
  status: string
}
