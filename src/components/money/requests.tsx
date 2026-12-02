import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { authedRequest } from "../../lib/http"
import { formatNaira } from "../../lib/money"
import {
  useCreateMoneyRequest,
  useDecideMoneyRequest,
  useMemberStatement,
  useMoneyRequests,
} from "../../lib/queries"
import { REQUEST_LABELS } from "../../lib/types/money"
import { useAuth } from "../../providers/auth-provider"
import { NoteDialog } from "./attention"
import {
  KIND_FIELDS,
  KIND_HELP,
  emptyForm,
  missing,
  needsLoan,
  toRequest,
} from "./request-form"
import {
  Field,
  FilterButtons,
  ListState,
  MemberSelect,
  PAGE_SIZE,
  Pager,
  errorText,
  inputCls,
  when,
} from "./shared"
import type { FormValues } from "./request-form"
import type { MoneyRequest, RequestKind } from "../../lib/types/money"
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

/** A request to start filling in, from a case or a member's page. */
export type NewRequest = Partial<FormValues> & { kind: RequestKind }

const statusCls: Record<MoneyRequest["status"], string> = {
  pending:
    "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  approved:
    "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  rejected: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
}

const PURPOSE_LABELS = {
  contribution: "Contribution",
  loan_repayment: "Loan repayment",
  registration: "Joining fee",
} as const

/** Actions that need two people: one asks, another agrees. */
export function RequestsTab({
  notify,
  onNewRequest,
}: {
  notify: Notify
  onNewRequest: (request: NewRequest) => void
}) {
  const { user } = useAuth()
  const [status, setStatus] = useState<MoneyRequest["status"]>("pending")
  const [page, setPage] = useState(1)
  const [rejecting, setRejecting] = useState<MoneyRequest | null>(null)
  const requests = useMoneyRequests(status, page, PAGE_SIZE)
  const decide = useDecideMoneyRequest()
  const mayDecide = !!user?.officer_role || !!user?.is_super_admin

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">Requests</CardTitle>
          <Button onClick={() => onNewRequest({ kind: "manual_payment" })}>
            New request
          </Button>
        </div>
        <p className="text-sm text-slate-500">
          One admin asks. Another, who is an officer or a super admin, agrees.
          Nothing happens before that.
        </p>
        <FilterButtons
          value={status}
          options={[
            { value: "pending", label: "Waiting" },
            { value: "approved", label: "Agreed" },
            { value: "rejected", label: "Refused" },
          ]}
          onChange={(v) => {
            setStatus(v)
            setPage(1)
          }}
        />
      </CardHeader>
      <CardContent className="space-y-3">
        <ListState
          query={requests}
          count={requests.data?.data.length ?? 0}
          empty="No requests."
        />
        {requests.data?.data.map((r) => {
          const mine = r.requested_by === user?.id
          return (
            <div
              key={r.id}
              data-testid={`request-${r.id}`}
              className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-700"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-[#191c1e] dark:text-white">
                    {REQUEST_LABELS[r.kind]}
                    {r.amount != null && ` · ${formatNaira(Number(r.amount))}`}
                  </p>
                  {r.member_name && (
                    <p className="text-sm text-slate-500">
                      {r.member_name}
                      {r.member_no ? ` · ${r.member_no}` : ""}
                    </p>
                  )}
                </div>
                <Badge variant="outline" className={statusCls[r.status]}>
                  {r.status === "pending"
                    ? "Waiting"
                    : r.status === "approved"
                      ? "Agreed"
                      : "Refused"}
                </Badge>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {r.reason}
              </p>
              <PayloadList payload={r.payload} />
              <p className="text-xs text-slate-500">
                Asked by {r.requested_by_name ?? "—"} · {when(r.requested_at)}
                {r.decided_at
                  ? ` · Decided by ${r.decided_by_name ?? "—"} · ${when(r.decided_at)}`
                  : ""}
              </p>
              {r.status === "pending" && (
                <div className="flex flex-wrap items-center gap-2">
                  {mine || !mayDecide ? (
                    <p className="text-xs text-slate-400">
                      {mine
                        ? "You asked for this, so someone else must decide."
                        : "Only an officer or a super admin can decide."}
                    </p>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        disabled={decide.isPending}
                        onClick={() =>
                          decide.mutate(
                            { id: r.id, approve: true },
                            {
                              onSuccess: () => notify("Agreed.", "success"),
                              onError: (e) =>
                                notify(errorText(e, "Failed"), "error"),
                            }
                          )
                        }
                      >
                        {decide.isPending && decide.variables.id === r.id
                          ? "Working…"
                          : "Agree"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={decide.isPending}
                        onClick={() => setRejecting(r)}
                      >
                        Refuse
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
        <Pager page={page} total={requests.data?.total ?? 0} onPage={setPage} />
      </CardContent>

      {rejecting && (
        <NoteDialog
          title="Refuse this request"
          description={`${REQUEST_LABELS[rejecting.kind]}: ${rejecting.reason}`}
          label="Why?"
          action="Refuse"
          busy={decide.isPending}
          onCancel={() => setRejecting(null)}
          onSubmit={(note) =>
            decide.mutate(
              { id: rejecting.id, approve: false, note },
              {
                onSuccess: () => {
                  setRejecting(null)
                  notify("Refused.", "success")
                },
                onError: (e) => notify(errorText(e, "Failed"), "error"),
              }
            )
          }
        />
      )}
    </Card>
  )
}

const PAYLOAD_LABELS: Record<string, string> = {
  purpose: "For",
  month: "Month",
  received_in: "Kept in",
  received_on: "Received on",
  proof: "Proof",
  reference: "Reference",
  bank_name: "Bank",
  bank_account: "Account",
  account_name_at_bank: "Name at the bank",
  year: "Year",
}

/** The details the second person has to read before agreeing. */
function PayloadList({ payload }: { payload: Record<string, unknown> }) {
  const rows: Array<[string, string]> = []
  for (const [key, label] of Object.entries(PAYLOAD_LABELS)) {
    const value = payload[key]
    if (value === undefined || value === "") continue
    if (value === null) {
      if (key === "account_name_at_bank")
        rows.push([label, "The bank did not give a name"])
      continue
    }
    const text = String(value)
    rows.push([
      label,
      key === "purpose" && text in PURPOSE_LABELS
        ? PURPOSE_LABELS[text as keyof typeof PURPOSE_LABELS]
        : text,
    ])
  }
  if (Array.isArray(payload.from)) {
    for (const p of payload.from as Array<{ account: string; kobo: number }>) {
      rows.push([`From ${accountName(p.account)}`, formatNaira(p.kobo / 100)])
    }
  }
  if (Array.isArray(payload.lines)) {
    for (const l of payload.lines as Array<{
      account: string
      debit: number
      credit: number
    }>) {
      rows.push([
        `${l.debit ? "Debit" : "Credit"} ${l.account}`,
        formatNaira((l.debit || l.credit) / 100),
      ])
    }
  }
  if (rows.length === 0) return null
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-2">
          <dt className="text-slate-500">{label}:</dt>
          <dd className="font-medium break-all">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function accountName(code: string): string {
  const names: Record<string, string> = {
    "2000": "savings",
    "2010": "deposit",
    "2110": "money owed back",
    "3000": "shares",
  }
  return names[code.split(":")[0]] ?? code
}

/** Fill in and send a request. */
export function NewRequestDialog({
  start,
  notify,
  onClose,
}: {
  start: NewRequest
  notify: Notify
  onClose: () => void
}) {
  const [v, setV] = useState<FormValues>({ ...emptyForm(start.kind), ...start })
  const [touched, setTouched] = useState(false)
  const create = useCreateMoneyRequest()
  const set = <TKey extends keyof FormValues>(
    key: TKey,
    value: FormValues[TKey]
  ) => setV((prev) => ({ ...prev, [key]: value }))
  const fields = KIND_FIELDS[v.kind]
  const problem = missing(v)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (problem || create.isPending) return
    create.mutate(toRequest(v), {
      onSuccess: () => {
        notify("Request sent. Someone else must agree to it.", "success")
        onClose()
      },
      onError: (err) => notify(errorText(err, "Failed"), "error"),
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New request</DialogTitle>
          <DialogDescription>{KIND_HELP[v.kind]}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="What do you want to do?">
            <select
              value={v.kind}
              onChange={(e) => set("kind", e.target.value as RequestKind)}
              className={inputCls}
            >
              {Object.entries(REQUEST_LABELS).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </Field>

          {fields.includes("reference") && (
            <Field label="Payment reference">
              <input
                value={v.reference}
                onChange={(e) => set("reference", e.target.value)}
                className={inputCls}
              />
            </Field>
          )}

          {fields.includes("member") && (
            <Field label="Member">
              <MemberSelect
                value={v.member_id}
                onChange={(id) =>
                  setV((prev) => ({ ...prev, member_id: id, loan_id: "" }))
                }
              />
            </Field>
          )}

          {fields.includes("purpose") && (
            <Field label="What is the money for?">
              <select
                value={v.purpose}
                onChange={(e) =>
                  set("purpose", e.target.value as FormValues["purpose"])
                }
                className={inputCls}
              >
                {Object.entries(PURPOSE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {fields.includes("purpose") && v.purpose === "contribution" && (
            <Field label="Month">
              <input
                type="month"
                value={v.month}
                onChange={(e) => set("month", e.target.value)}
                className={inputCls}
              />
            </Field>
          )}
          {needsLoan(v) && (
            <LoanSelect
              key={v.member_id}
              memberId={v.member_id}
              value={v.loan_id}
              onChange={(id) => set("loan_id", id)}
            />
          )}

          {fields.includes("amount") && (
            <Field label="Amount (₦)">
              <input
                type="number"
                min={0}
                step="0.01"
                value={v.amount}
                onChange={(e) => set("amount", e.target.value)}
                className={inputCls}
              />
            </Field>
          )}

          {fields.includes("received") && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Where is the money?">
                  <select
                    value={v.received_in}
                    onChange={(e) =>
                      set("received_in", e.target.value as "bank" | "cash")
                    }
                    className={inputCls}
                  >
                    <option value="bank">In the bank</option>
                    <option value="cash">In cash</option>
                  </select>
                </Field>
                <Field label="Date it came in">
                  <input
                    type="date"
                    value={v.received_on}
                    onChange={(e) => set("received_on", e.target.value)}
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="Proof" hint="Receipt number or bank reference">
                <input
                  value={v.proof}
                  onChange={(e) => set("proof", e.target.value)}
                  className={inputCls}
                />
              </Field>
            </>
          )}

          {fields.includes("parts") && (
            <div className="grid grid-cols-3 gap-4">
              {(["savings", "deposit", "shares"] as const).map((part) => (
                <Field key={part} label={`From ${part} (₦)`}>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={v[part]}
                    onChange={(e) => set(part, e.target.value)}
                    className={inputCls}
                  />
                </Field>
              ))}
            </div>
          )}

          {fields.includes("bank") && (
            <>
              <BankSelect
                value={v.bank_code}
                onChange={(code, name) =>
                  setV((prev) => ({
                    ...prev,
                    bank_code: code,
                    bank_name: name,
                  }))
                }
              />
              <Field label="Account number">
                <input
                  inputMode="numeric"
                  value={v.bank_account}
                  onChange={(e) =>
                    set(
                      "bank_account",
                      e.target.value.replace(/\D/g, "").slice(0, 10)
                    )
                  }
                  className={inputCls}
                />
              </Field>
            </>
          )}

          {fields.includes("lines") && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                Use the account codes from the Ledger tab.
              </p>
              {v.lines.map((line, i) => (
                <div key={i} className="grid grid-cols-3 gap-2">
                  {(["account", "debit", "credit"] as const).map((part) => (
                    <input
                      key={part}
                      aria-label={`Line ${i + 1} ${part}`}
                      placeholder={part}
                      type={part === "account" ? "text" : "number"}
                      min={0}
                      step="0.01"
                      value={line[part]}
                      onChange={(e) =>
                        set(
                          "lines",
                          v.lines.map((l, j) =>
                            j === i ? { ...l, [part]: e.target.value } : l
                          )
                        )
                      }
                      className={inputCls}
                    />
                  ))}
                </div>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={v.lines.length >= 20}
                onClick={() =>
                  set("lines", [
                    ...v.lines,
                    { account: "", debit: "", credit: "" },
                  ])
                }
              >
                Add a line
              </Button>
            </div>
          )}

          {fields.includes("year") && (
            <Field label="Year">
              <input
                type="number"
                value={v.year}
                onChange={(e) => set("year", e.target.value)}
                className={inputCls}
              />
            </Field>
          )}

          <Field label="Why?">
            <textarea
              rows={2}
              value={v.reason}
              onChange={(e) => set("reason", e.target.value)}
              className={inputCls}
            />
          </Field>

          {touched && problem && (
            <p role="alert" className="text-sm text-red-500">
              {problem}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Sending…" : "Send request"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function LoanSelect({
  memberId,
  value,
  onChange,
}: {
  memberId: string
  value: string
  onChange: (id: string) => void
}) {
  const statement = useMemberStatement(memberId, new Date().getFullYear())
  const loans = statement.data?.loans.items ?? []
  return (
    <Field label="Loan">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!memberId || statement.isPending}
        className={inputCls}
      >
        <option value="">
          {!memberId
            ? "Choose the member first"
            : statement.isPending
              ? "Loading loans…"
              : statement.isError
                ? "Could not load loans"
                : loans.length === 0
                  ? "This member has no loans"
                  : "Choose a loan"}
        </option>
        {loans.map((l) => (
          <option key={l.id} value={l.id}>
            {formatNaira(Number(l.amount_approved ?? l.amount_requested))} ·{" "}
            {l.status.replace("_", " ")} ·{" "}
            {new Date(l.created_at).toLocaleDateString()}
          </option>
        ))}
      </select>
    </Field>
  )
}

function BankSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (code: string, name: string) => void
}) {
  const banks = useQuery({
    queryKey: ["banks"],
    staleTime: 60 * 60_000,
    queryFn: () =>
      authedRequest<{
        data: Array<{ id: number; name: string; code: string }>
      }>("/v1/banks/"),
  })
  const list = banks.data?.data ?? []
  return (
    <Field label="Bank">
      <select
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value,
            list.find((b) => b.code === e.target.value)?.name ?? ""
          )
        }
        disabled={banks.isPending}
        className={inputCls}
      >
        <option value="">
          {banks.isPending
            ? "Loading banks…"
            : banks.isError
              ? "Could not load banks"
              : "Choose the bank"}
        </option>
        {list.map((b) => (
          <option key={b.id} value={b.code}>
            {b.name}
          </option>
        ))}
      </select>
    </Field>
  )
}
