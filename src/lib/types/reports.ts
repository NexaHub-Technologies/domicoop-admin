// GET /reports/summary — nested aggregate per the API contract (§11).
// Every amount is in naira.
export interface ReportSummary {
  year: number
  summary: {
    total_members: number
    active_members: number
    pending_members: number
  }
  contributions: {
    total: number // naira
    count: number
    pending: number
  }
  loans: {
    total_requested: number // naira
    total_approved: number // naira
    total_outstanding: number // naira
    count: number
    active: number
  }
  transactions: {
    total_revenue: number // naira
    contributions: number // naira
    loan_repayments: number // naira
    registration_fees: number // naira
    count: number
  }
  dividends: {
    total_paid: number // naira
    count: number
  }
}

export interface GetReportParams {
  year?: number
}
