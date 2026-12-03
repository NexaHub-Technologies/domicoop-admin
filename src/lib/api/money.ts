import { authedRequest } from "../http"
import type {
  CreateRequestInput,
  DailyCheck,
  LedgerEntry,
  MemberBalances,
  MoneyCase,
  MoneyRequest,
  MoneySettings,
  MoneySettingsInput,
  MoneySummary,
  Page,
  Payout,
  TrialBalance,
} from "../types/money"

function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") q.set(key, String(value))
  }
  const text = q.toString()
  return text ? `?${text}` : ""
}

interface ListParams {
  status?: string
  page?: number
  limit?: number
}

export const moneyApi = {
  summary: () => authedRequest<MoneySummary>("/v1/money/summary"),

  settings: () => authedRequest<MoneySettings>("/v1/money/settings"),
  /** Super admins only, with the password. */
  updateSettings: (data: MoneySettingsInput) =>
    authedRequest<MoneySettings>("/v1/money/settings", {
      method: "PATCH",
      body: data,
    }),
  /** Anyone on the team, at once, with no password. */
  stopPayouts: (reason: string) =>
    authedRequest<MoneySettings>("/v1/money/stop-payouts", {
      method: "POST",
      body: { reason },
    }),

  cases: (params: ListParams) =>
    authedRequest<Page<MoneyCase>>(`/v1/money/cases${query({ ...params })}`),
  closeCase: (id: string, resolution: string) =>
    authedRequest<MoneyCase>(`/v1/money/cases/${id}/close`, {
      method: "POST",
      body: { resolution },
    }),

  payouts: (params: ListParams) =>
    authedRequest<Page<Payout>>(`/v1/money/payouts${query({ ...params })}`),
  checkPayout: (id: string) =>
    authedRequest<Payout>(`/v1/money/payouts/${id}/check`, { method: "POST" }),
  payoutCode: (id: string, otp: string) =>
    authedRequest<Payout>(`/v1/money/payouts/${id}/otp`, {
      method: "POST",
      body: { otp },
    }),
  resendPayoutCode: (id: string) =>
    authedRequest<Payout>(`/v1/money/payouts/${id}/otp/resend`, {
      method: "POST",
    }),

  requests: (params: ListParams) =>
    authedRequest<Page<MoneyRequest>>(
      `/v1/money/requests${query({ ...params })}`
    ),
  createRequest: (data: CreateRequestInput) =>
    authedRequest<MoneyRequest>("/v1/money/requests", {
      method: "POST",
      body: data,
    }),
  /** Someone else, who is an officer or a super admin, with the password. */
  approveRequest: (id: string) =>
    authedRequest<MoneyRequest>(`/v1/money/requests/${id}/approve`, {
      method: "POST",
    }),
  rejectRequest: (id: string, note: string) =>
    authedRequest<MoneyRequest>(`/v1/money/requests/${id}/reject`, {
      method: "POST",
      body: { note },
    }),

  trialBalance: () =>
    authedRequest<TrialBalance>("/v1/money/ledger/trial-balance"),
  entries: (params: {
    page?: number
    limit?: number
    member_id?: string
    code?: string
    from?: string
    to?: string
  }) =>
    authedRequest<Page<LedgerEntry>>(
      `/v1/money/ledger/entries${query(params)}`
    ),
  memberBalances: (id: string) =>
    authedRequest<MemberBalances>(`/v1/money/members/${id}`),

  checks: () => authedRequest<Array<DailyCheck>>("/v1/money/checks"),
  runCheck: () =>
    authedRequest<DailyCheck>("/v1/money/checks", { method: "POST" }),
  retryEvents: () =>
    authedRequest<{ done: number; failed: number }>("/v1/money/events/retry", {
      method: "POST",
    }),
}
