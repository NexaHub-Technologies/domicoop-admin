import { createFileRoute } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { createColumnHelper } from "@tanstack/react-table"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  CalculatorIcon,
  CancelSquareIcon,
  CheckmarkCircle02Icon,
} from "@hugeicons/core-free-icons"
import { dividendsApi } from "../../lib/api/dividends"
import {
  useCancelDividendRun,
  useCreateDividendRun,
  useDividendRun,
  useDividendRuns,
  useDividendStatus,
  useDividends,
  usePayDividendRun,
  useSignDividendRun,
} from "../../lib/queries"
import { DataTable } from "../../components/data-table"
import { ApiError } from "../../lib/http"
import { formatNaira } from "../../lib/money"
import { useAuth } from "../../providers/auth-provider"
import type { dataTableFeatures } from "../../components/data-table";
import type {
  Dividend,
  DividendRun,
  PreviewDividendResponse,
} from "../../lib/types/dividends"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export const Route = createFileRoute("/_authenticated/dividends")({
  component: DividendsPage,
})

const statusStyles: Record<string, string> = {
  pending: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-400",
  processing:
    "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  success:
    "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  failed: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  draft: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  approved:
    "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  cancelled:
    "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-400",
}

const helper = createColumnHelper<typeof dataTableFeatures, Dividend>()

function useDividendColumns() {
  return useMemo(
    () =>
      helper.columns([
        helper.accessor((d) => d.profiles.full_name, {
          id: "member",
          header: "Member",
          cell: ({ row }) => (
            <div>
              <p className="text-sm font-bold text-[#191c1e] dark:text-white">
                {row.original.profiles.full_name}
              </p>
              <p className="text-xs text-slate-500">
                {row.original.profiles.member_no}
              </p>
            </div>
          ),
        }),
        helper.accessor("amount", {
          header: "Amount",
          cell: ({ getValue }) => (
            <span className="font-bold text-[#191c1e] dark:text-white">
              {formatNaira(Number(getValue()))}
            </span>
          ),
        }),
        helper.accessor("status", {
          header: "Status",
          cell: ({ getValue }) => (
            <div className="text-right">
              <Badge
                variant="outline"
                className={`text-[10px] font-black uppercase ${statusStyles[getValue() as string] ?? ""}`}
              >
                {getValue()}
              </Badge>
            </div>
          ),
        }),
      ]),
    []
  )
}

function DividendsPage() {
  const { user } = useAuth()
  const [year, setYear] = useState(new Date().getFullYear())

  const [poolAmount, setPoolAmount] = useState<number>(0)
  const [preview, setPreview] = useState<PreviewDividendResponse | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [openRun, setOpenRun] = useState<DividendRun | null>(null)
  const [toast, setToast] = useState<{
    message: string
    type: "success" | "error"
  } | null>(null)

  const showToast = (message: string, type: "success" | "error") => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 5000)
  }

  const columns = useDividendColumns()
  const dividendsQuery = useDividends(year)
  const dividends = dividendsQuery.data?.data ?? []
  const loading = dividendsQuery.isPending
  const error = dividendsQuery.error
    ? dividendsQuery.error instanceof Error
      ? dividendsQuery.error.message
      : "Failed to load dividends"
    : null
  const status = useDividendStatus().data ?? null
  const runsQuery = useDividendRuns()
  const runs = runsQuery.data ?? []
  const createRun = useCreateDividendRun()
  const signRun = useSignDividendRun()
  const payRun = usePayDividendRun()
  const cancelRun = useCancelDividendRun()
  const busy =
    createRun.isPending ||
    signRun.isPending ||
    payRun.isPending ||
    cancelRun.isPending

  const handlePreview = async () => {
    if (poolAmount <= 0) return
    setPreviewing(true)
    setPreview(null)
    try {
      const res = await dividendsApi.preview({ year, total_amount: poolAmount })
      setPreview(res)
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : "Failed to compute preview",
        "error"
      )
    } finally {
      setPreviewing(false)
    }
  }

  /** Run one step and say what happened. */
  const attempt = async (step: () => Promise<string>, fallback: string) => {
    try {
      showToast(await step(), "success")
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : fallback, "error")
    }
  }

  const handleCreate = () => {
    if (!preview) return
    void attempt(async () => {
      // Only the year and the pool go to the server. It works out the list
      // again and freezes that, so nothing on this screen can change amounts.
      await createRun.mutateAsync({
        year: preview.year,
        total_amount: preview.total_amount,
      })
      setPreview(null)
      setPoolAmount(0)
      return "List made. The secretary and the president must both sign it."
    }, "Failed to make the list")
  }

  const handleSign = (run: DividendRun) =>
    void attempt(async () => {
      const signed = await signRun.mutateAsync(run.id)
      return signed.status === "approved"
        ? "Both have signed. The list can now be paid by someone else."
        : "Signed. Waiting for the other office."
    }, "Failed to sign")

  const handlePay = async (run: DividendRun) => {
    try {
      const res = await payRun.mutateAsync(run.id)
      const failed = res.results.filter(
        (r) => r.status === "failed" || r.status === "skipped"
      )
      const started = res.results.length - failed.length
      showToast(
        [
          `${started} on the way or paid.`,
          failed.length > 0 &&
            `${failed.length} not paid: ${failed[0].error ?? "see the list"}.`,
          res.remaining > 0 && `${res.remaining} left: press Pay again.`,
        ]
          .filter(Boolean)
          .join(" "),
        failed.length > 0 ? "error" : "success"
      )
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to pay", "error")
    }
  }

  const handleCancel = (run: DividendRun) =>
    void attempt(async () => {
      await cancelRun.mutateAsync(run.id)
      return "List cancelled. Nothing was paid."
    }, "Failed to cancel")

  const years = Array.from(
    { length: 5 },
    (_, i) => new Date().getFullYear() - i
  )

  return (
    <div className="space-y-6 sm:space-y-8">
      {toast && (
        <div
          className={`fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-2 rounded-lg px-4 py-3 shadow-lg ${
            toast.type === "success"
              ? "bg-green-600 text-white"
              : "bg-red-600 text-white"
          }`}
        >
          {toast.type === "success" ? (
            <HugeiconsIcon
              icon={CheckmarkCircle02Icon}
              className="h-5 w-5 shrink-0"
            />
          ) : (
            <HugeiconsIcon
              icon={CancelSquareIcon}
              className="h-5 w-5 shrink-0"
            />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="mb-2 block text-xs font-bold tracking-[0.2em] text-[#003d9a] uppercase dark:text-[#b2c5ff]">
            Distributions
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#191c1e] sm:text-3xl dark:text-white">
            Dividends
          </h2>
        </div>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Distribution engine */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <HugeiconsIcon
                icon={CalculatorIcon}
                className="h-5 w-5 text-[#1e55be] dark:text-[#b2c5ff]"
              />
              <CardTitle className="text-lg sm:text-xl">
                New dividend list
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {status && !status.enabled && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
                Dividends are switched off. You can preview, but not make a
                list. A super admin can switch them on in Money → Settings.
              </p>
            )}
            {status && (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Surplus you can share:{" "}
                <span className="font-bold text-[#191c1e] dark:text-white">
                  {formatNaira(status.available_surplus)}
                </span>
              </p>
            )}
            <div>
              <label
                htmlFor="dividend-pool"
                className="mb-1 block text-sm font-medium"
              >
                Total Dividend Pool (₦, naira)
              </label>
              <input
                id="dividend-pool"
                type="number"
                value={poolAmount || ""}
                onChange={(e) => setPoolAmount(Number(e.target.value))}
                min={0}
                placeholder="100000"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <Button
              onClick={handlePreview}
              disabled={previewing || poolAmount <= 0}
              className="w-full bg-gradient-to-br from-[#1e55be] to-[#003d9a] disabled:opacity-50"
            >
              <HugeiconsIcon icon={CalculatorIcon} className="mr-2 h-4 w-4" />
              {previewing ? "Calculating…" : "Preview Distribution"}
            </Button>

            {preview && (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
                  <span className="text-slate-500">
                    {preview.total_members} members ·{" "}
                    {formatNaira(preview.total_amount)} pool
                  </span>
                  <span className="text-xs text-slate-400">
                    held at year end{" "}
                    {formatNaira(preview.grand_total_contributions)}
                  </span>
                </div>
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {preview.preview.map((p) => (
                    <div
                      key={p.member_id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#191c1e] dark:text-white">
                          {p.full_name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {p.member_no} · held{" "}
                          {formatNaira(p.contribution_amount)}
                        </p>
                      </div>
                      <p className="text-sm font-bold text-green-600">
                        {formatNaira(p.dividend_amount)}
                      </p>
                    </div>
                  ))}
                </div>
                <Button
                  onClick={handleCreate}
                  disabled={busy || !status?.enabled}
                  className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50"
                >
                  {createRun.isPending
                    ? "Making the list…"
                    : `Make a list for ${preview.total_members} members`}
                </Button>
                <p className="text-center text-xs text-slate-400">
                  This pays nobody. The secretary and the president sign the
                  list first, and then someone else pays it.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Lists: sign, then pay */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg sm:text-xl">
              Lists to sign and pay
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {runsQuery.isError && (
              <p className="text-sm text-red-500">
                {runsQuery.error instanceof Error
                  ? runsQuery.error.message
                  : "Failed to load the lists"}
              </p>
            )}
            {!runsQuery.isPending && !runsQuery.isError && runs.length === 0 && (
              <p className="text-sm text-slate-500">No lists yet.</p>
            )}
            {runs.map((run) => {
              const signed =
                run.secretary_id === user?.id || run.president_id === user?.id
              const myOfficeSigned =
                user?.officer_role === "secretary"
                  ? !!run.secretary_id
                  : !!run.president_id
              return (
                <div
                  key={run.id}
                  data-testid={`dividend-run-${run.id}`}
                  className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#191c1e] dark:text-white">
                        {run.year} · {formatNaira(Number(run.total_amount))}
                      </p>
                      <p className="text-xs text-slate-500">
                        {run.paid} of {run.members} members paid
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-black uppercase ${statusStyles[run.status] ?? ""}`}
                    >
                      {run.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    Secretary: {run.secretary_name ?? "not signed"} · President:{" "}
                    {run.president_name ?? "not signed"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setOpenRun(run)}
                    >
                      View list
                    </Button>
                    {run.status === "draft" && (
                      <>
                        {user?.officer_role && (
                          <Button
                            size="sm"
                            disabled={busy || signed || myOfficeSigned}
                            onClick={() => handleSign(run)}
                          >
                            {signed ? "You have signed" : "Sign"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => handleCancel(run)}
                        >
                          Cancel list
                        </Button>
                      </>
                    )}
                    {run.status === "approved" && run.paid < run.members && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void handlePay(run)}
                        className="bg-green-600 hover:bg-green-700"
                      >
                        {payRun.isPending ? "Paying…" : "Pay"}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        {/* Dividends history */}
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle className="text-lg sm:text-xl">
              Dividends — {year}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <DataTable
                columns={columns}
                data={dividends}
                loading={loading}
                error={error}
                emptyMessage={`No dividends recorded for ${year}.`}
                skeletonWidths={["h-8 w-40", "h-4 w-24", "h-5 w-20"]}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {openRun && (
        <DividendRunDialog run={openRun} onClose={() => setOpenRun(null)} />
      )}
    </div>
  )
}

/** Everyone on a list, so an officer reads what they sign. */
function DividendRunDialog({
  run,
  onClose,
}: {
  run: DividendRun
  onClose: () => void
}) {
  const query = useDividendRun(run.id)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Dividend list — {run.year}</DialogTitle>
          <DialogDescription>
            {formatNaira(Number(run.total_amount))} for {run.members} members,
            by the shares and savings each held at the end of {run.year}.
          </DialogDescription>
        </DialogHeader>
        {query.isPending && <p className="text-sm">Loading…</p>}
        {query.isError && (
          <p className="text-sm text-red-500">Failed to load the list.</p>
        )}
        {query.data && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1 pr-3">Member</th>
                  <th className="py-1 pr-3 text-right">Held</th>
                  <th className="py-1 pr-3 text-right">Dividend</th>
                  <th className="py-1">Status</th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((i) => (
                  <tr
                    key={i.id}
                    className="border-t border-slate-100 dark:border-slate-800"
                  >
                    <td className="py-1.5 pr-3">
                      {i.full_name}
                      <span className="block text-xs text-slate-400">
                        {i.member_no}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">
                      {formatNaira(Number(i.held))}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-semibold tabular-nums">
                      {formatNaira(Number(i.amount))}
                    </td>
                    <td className="py-1.5 capitalize">{i.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
