import { authedRequest } from "../http"
import type {
  DividendRun,
  DividendRunDetail,
  DividendStatus,
  DividendsListResponse,
  GetDividendsParams,
  PayRunResponse,
  PreviewDividendInput,
  PreviewDividendResponse,
} from "../types/dividends"

export const dividendsApi = {
  list: async (params?: GetDividendsParams): Promise<DividendsListResponse> => {
    const queryParams = new URLSearchParams()

    if (params?.year) queryParams.append("year", params.year.toString())

    const query = queryParams.toString() ? `?${queryParams.toString()}` : ""

    return authedRequest<DividendsListResponse>(`/v1/dividends/${query}`)
  },

  status: () => authedRequest<DividendStatus>("/v1/dividends/status"),

  preview: async (
    data: PreviewDividendInput
  ): Promise<PreviewDividendResponse> => {
    return authedRequest<PreviewDividendResponse>("/v1/dividends/preview", {
      method: "POST",
      body: data,
    })
  },

  runs: () => authedRequest<Array<DividendRun>>("/v1/dividends/runs"),

  run: (id: string) =>
    authedRequest<DividendRunDetail>(`/v1/dividends/runs/${id}`),

  /** Freeze a list. The server works it out; amounts are never sent. */
  createRun: (data: PreviewDividendInput) =>
    authedRequest<DividendRun>("/v1/dividends/runs", {
      method: "POST",
      body: data,
    }),

  signRun: (id: string) =>
    authedRequest<DividendRun>(`/v1/dividends/runs/${id}/sign`, {
      method: "POST",
    }),

  payRun: (id: string) =>
    authedRequest<PayRunResponse>(`/v1/dividends/runs/${id}/pay`, {
      method: "POST",
    }),

  cancelRun: (id: string) =>
    authedRequest<DividendRun>(`/v1/dividends/runs/${id}/cancel`, {
      method: "POST",
    }),
}
