import { useState } from "react"
import { formatNaira } from "../../lib/money"
import {
  useCloseCase,
  useMoneyCases,
  useMoneySummary,
  useRetryPaymentEvents,
  useStopPayouts,
} from "../../lib/queries"
import { CASE_LABELS } from "../../lib/types/money"
import {
  FilterButtons,
  ListState,
  PAGE_SIZE,
  Pager,
  errorText,
  inputCls,
  when,
} from "./shared"
import type { NewRequest } from "./requests"
import type { MoneyCase } from "../../lib/types/money"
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

/** The first tab: what a person has to look at, and the stop button. */
export function AttentionTab({
  notify,
  onNewRequest,
}: {
  notify: Notify
  onNewRequest: (request: NewRequest) => void
}) {
  const [status, setStatus] = useState<"open" | "closed">("open")
  const [page, setPage] = useState(1)
  const [closing, setClosing] = useState<MoneyCase | null>(null)
  const [stopping, setStopping] = useState(false)
  const summary = useMoneySummary()
  const cases = useMoneyCases(status, page, PAGE_SIZE)
  const closeCase = useCloseCase()
  const stop = useStopPayouts()
  const retry = useRetryPaymentEvents()
  const s = summary.data

  return (
    <div className="space-y-6">
      {s?.payouts_stopped && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 dark:bg-red-900/20 dark:text-red-300"
        >
          Payouts are stopped. No money can go out until a super admin turns
          them back on in Settings.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Tile label="Open cases" value={s?.open_cases} bad />
        <Tile label="Payments not placed" value={s?.unmatched} bad />
        <Tile label="Requests to decide" value={s?.pending_requests} bad />
        <Tile label="Payouts on the way" value={s?.moving_payouts} />
        <Tile label="Events not handled" value={s?.unfinished_events} bad />
      </div>
      {summary.isError && (
        <p role="alert" className="text-sm text-red-500">
          {errorText(summary.error, "Could not load the summary.")}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {s && s.unfinished_events > 0 && (
          <Button
            variant="outline"
            disabled={retry.isPending}
            onClick={() =>
              retry.mutate(undefined, {
                onSuccess: (r) =>
                  notify(
                    `${r.done} handled, ${r.failed} still not handled.`,
                    r.failed ? "error" : "success"
                  ),
                onError: (e) => notify(errorText(e, "Failed"), "error"),
              })
            }
          >
            {retry.isPending ? "Trying…" : "Try the events again"}
          </Button>
        )}
        {s && !s.payouts_stopped && (
          <Button variant="destructive" onClick={() => setStopping(true)}>
            Stop all payouts
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <CardTitle className="text-lg">Cases</CardTitle>
          <FilterButtons
            value={status}
            options={[
              { value: "open", label: "Open" },
              { value: "closed", label: "Closed" },
            ]}
            onChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
          />
        </CardHeader>
        <CardContent className="space-y-3">
          <ListState
            query={cases}
            count={cases.data?.data.length ?? 0}
            empty={status === "open" ? "Nothing needs attention." : "No cases."}
          />
          {cases.data?.data.map((c) => (
            <CaseRow
              key={c.id}
              money={c}
              onClose={() => setClosing(c)}
              onNewRequest={onNewRequest}
            />
          ))}
          <Pager page={page} total={cases.data?.total ?? 0} onPage={setPage} />
        </CardContent>
      </Card>

      {closing && (
        <NoteDialog
          title="Close this case"
          description={closing.reason}
          label="What was done about it?"
          action="Close case"
          busy={closeCase.isPending}
          onCancel={() => setClosing(null)}
          onSubmit={(resolution) =>
            closeCase.mutate(
              { id: closing.id, resolution },
              {
                onSuccess: () => {
                  setClosing(null)
                  notify("Case closed.", "success")
                },
                onError: (e) => notify(errorText(e, "Failed"), "error"),
              }
            )
          }
        />
      )}
      {stopping && (
        <NoteDialog
          title="Stop all payouts"
          description="No loan, dividend, refund or withdrawal can be sent until a super admin turns payouts back on. Money already sent is not affected."
          label="Why?"
          action="Stop payouts"
          busy={stop.isPending}
          onCancel={() => setStopping(false)}
          onSubmit={(reason) =>
            stop.mutate(reason, {
              onSuccess: () => {
                setStopping(false)
                notify("Payouts are stopped.", "success")
              },
              onError: (e) => notify(errorText(e, "Failed"), "error"),
            })
          }
        />
      )}
    </div>
  )
}

function Tile({
  label,
  value,
  bad = false,
}: {
  label: string
  value: number | undefined
  /** Anything above zero needs a person. */
  bad?: boolean
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-slate-500">{label}</p>
        <p
          className={`text-2xl font-bold ${
            bad && value ? "text-amber-600" : "text-[#191c1e] dark:text-white"
          }`}
        >
          {value ?? "—"}
        </p>
      </CardContent>
    </Card>
  )
}

function CaseRow({
  money: c,
  onClose,
  onNewRequest,
}: {
  money: MoneyCase
  onClose: () => void
  onNewRequest: (request: NewRequest) => void
}) {
  const open = c.status === "open"
  // Money we hold closes by itself when it is placed or sent back.
  const held = c.kind === "unmatched_payment" && c.details.currency === "NGN"
  return (
    <div
      data-testid={`case-${c.id}`}
      className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-700"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Badge variant="outline">{CASE_LABELS[c.kind]}</Badge>
          <p className="mt-2 text-sm font-medium text-[#191c1e] dark:text-white">
            {c.reason}
          </p>
        </div>
        {c.amount != null && (
          <p className="font-bold text-[#191c1e] dark:text-white">
            {formatNaira(Number(c.amount))}
          </p>
        )}
      </div>
      <p className="text-xs text-slate-500">
        {c.member_name ? `${c.member_name} · ` : ""}
        {when(c.opened_at)}
        {c.reference ? ` · ${c.reference}` : ""}
      </p>
      {c.resolution && (
        <p className="text-xs text-slate-500">Closed: {c.resolution}</p>
      )}
      {open && (
        <div className="flex flex-wrap gap-2">
          {held && c.reference && (
            <>
              <Button
                size="sm"
                onClick={() =>
                  onNewRequest({
                    kind: "place_payment",
                    reference: c.reference ?? "",
                    member_id: c.member_id ?? "",
                  })
                }
              >
                Place it
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onNewRequest({
                    kind: "refund_payer",
                    reference: c.reference ?? "",
                  })
                }
              >
                Send it back
              </Button>
            </>
          )}
          {c.kind === "owed_back" && c.member_id && (
            <Button
              size="sm"
              onClick={() =>
                onNewRequest({
                  kind: "refund",
                  member_id: c.member_id ?? "",
                  amount: c.amount != null ? String(c.amount) : "",
                })
              }
            >
              Give it back
            </Button>
          )}
          {!held && (
            <Button size="sm" variant="outline" onClick={onClose}>
              Close case
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** A dialog with one text box. The server wants at least 5 letters. */
export function NoteDialog({
  title,
  description,
  label,
  action,
  busy,
  onCancel,
  onSubmit,
}: {
  title: string
  description: string
  label: string
  action: string
  busy: boolean
  onCancel: () => void
  onSubmit: (text: string) => void
}) {
  const [text, setText] = useState("")
  const ready = text.trim().length >= 5
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !busy) onSubmit(text.trim())
          }}
        >
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-500">
              {label}
            </span>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className={inputCls}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || busy}>
              {busy ? "Saving…" : action}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
