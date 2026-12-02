import { useState } from "react"
import { formatNaira } from "../../lib/money"
import {
  useCheckPayout,
  useMoneyPayouts,
  usePayoutCode,
  useResendPayoutCode,
} from "../../lib/queries"
import { PAYOUT_LABELS } from "../../lib/types/money"
import {
  FilterButtons,
  ListState,
  PAGE_SIZE,
  Pager,
  errorText,
  inputCls,
  when,
} from "./shared"
import type { Payout, PayoutStatus } from "../../lib/types/money"
import type { Notify } from "./shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const statusCls: Record<PayoutStatus, string> = {
  created: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  sending:
    "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  otp: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  sent: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  unknown: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  done: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  failed: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  reversed: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
}

const PURPOSES: Record<Payout["purpose"], string> = {
  loan: "Loan",
  dividend: "Dividend",
  refund: "Refund",
  withdrawal: "Withdrawal",
}

type Filter = "all" | PayoutStatus

/** Every payment out of the cooperative, and what happened to it. */
export function PayoutsTab({ notify }: { notify: Notify }) {
  const [filter, setFilter] = useState<Filter>("all")
  const [page, setPage] = useState(1)
  const [coding, setCoding] = useState<Payout | null>(null)
  const payouts = useMoneyPayouts(
    filter === "all" ? "" : filter,
    page,
    PAGE_SIZE
  )
  const check = useCheckPayout()
  const code = usePayoutCode()
  const resend = useResendPayoutCode()

  const tell = (p: Payout) =>
    notify(
      p.status === "failed" && p.error
        ? `Failed: ${p.error}`
        : `Payout: ${PAYOUT_LABELS[p.status].toLowerCase()}.`,
      p.status === "failed" ? "error" : "success"
    )
  const fail = (e: unknown) => notify(errorText(e, "Failed"), "error")

  return (
    <Card>
      <CardHeader className="space-y-3">
        <CardTitle className="text-lg">Payouts</CardTitle>
        <FilterButtons<Filter>
          value={filter}
          options={[
            { value: "all", label: "All" },
            { value: "otp", label: PAYOUT_LABELS.otp },
            { value: "sent", label: PAYOUT_LABELS.sent },
            { value: "unknown", label: PAYOUT_LABELS.unknown },
            { value: "done", label: PAYOUT_LABELS.done },
            { value: "failed", label: PAYOUT_LABELS.failed },
            { value: "reversed", label: PAYOUT_LABELS.reversed },
          ]}
          onChange={(v) => {
            setFilter(v)
            setPage(1)
          }}
        />
      </CardHeader>
      <CardContent className="space-y-3">
        <ListState
          query={payouts}
          count={payouts.data?.data.length ?? 0}
          empty="No payouts."
        />
        {payouts.data?.data.map((p) => (
          <div
            key={p.id}
            data-testid={`payout-${p.id}`}
            className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-700"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-[#191c1e] dark:text-white">
                  {formatNaira(Number(p.amount))} to {p.member_name}
                </p>
                <p className="text-xs text-slate-500">
                  {PURPOSES[p.purpose]} · {p.bank_name ?? "Bank"}{" "}
                  {p.bank_account} · {p.account_name}
                </p>
              </div>
              <Badge variant="outline" className={statusCls[p.status]}>
                {PAYOUT_LABELS[p.status]}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              {when(p.created_at)} · by {p.requested_by_name ?? "—"}
              {p.approved_by_name
                ? `, agreed by ${p.approved_by_name}`
                : ""} · {p.reference}
            </p>
            {p.error && <p className="text-xs text-red-500">{p.error}</p>}
            {p.status === "unknown" && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                We did not get an answer, so the money may have gone. Check it.
                It cannot be paid again until we know.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {p.status === "otp" && (
                <Button size="sm" onClick={() => setCoding(p)}>
                  Enter code
                </Button>
              )}
              {["created", "sending", "otp", "sent", "unknown"].includes(
                p.status
              ) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={check.isPending}
                  onClick={() =>
                    check.mutate(p.id, { onSuccess: tell, onError: fail })
                  }
                >
                  {check.isPending && check.variables === p.id
                    ? "Checking…"
                    : "Check with Paystack"}
                </Button>
              )}
            </div>
          </div>
        ))}
        <Pager page={page} total={payouts.data?.total ?? 0} onPage={setPage} />
      </CardContent>

      {coding && (
        <CodeDialog
          payout={coding}
          busy={code.isPending}
          resending={resend.isPending}
          onCancel={() => setCoding(null)}
          onResend={() =>
            resend.mutate(coding.id, {
              onSuccess: () => notify("A new code was sent.", "success"),
              onError: fail,
            })
          }
          onSubmit={(otp) =>
            code.mutate(
              { id: coding.id, otp },
              {
                onSuccess: (p) => {
                  setCoding(null)
                  tell(p)
                },
                onError: fail,
              }
            )
          }
        />
      )}
    </Card>
  )
}

function CodeDialog({
  payout,
  busy,
  resending,
  onCancel,
  onResend,
  onSubmit,
}: {
  payout: Payout
  busy: boolean
  resending: boolean
  onCancel: () => void
  onResend: () => void
  onSubmit: (otp: string) => void
}) {
  const [otp, setOtp] = useState("")
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Enter the transfer code</DialogTitle>
          <DialogDescription>
            Paystack sent a code to the business phone for{" "}
            {formatNaira(Number(payout.amount))} to {payout.member_name}.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (otp && !busy) onSubmit(otp)
          }}
        >
          <input
            aria-label="Transfer code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={otp}
            onChange={(e) =>
              setOtp(e.target.value.replace(/\D/g, "").slice(0, 10))
            }
            className={`${inputCls} text-center text-lg tracking-[0.3em]`}
          />
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="link"
              disabled={busy || resending}
              onClick={onResend}
            >
              {resending ? "Sending…" : "Send a new code"}
            </Button>
            <Button type="submit" disabled={busy || !otp}>
              {busy ? "Confirming…" : "Confirm"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
