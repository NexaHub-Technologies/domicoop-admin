import { useState } from "react"
import { useMoneySettings, useUpdateMoneySettings } from "../../lib/queries"
import { useAuth } from "../../providers/auth-provider"
import { Field, ListState, errorText, inputCls } from "./shared"
import type { MoneySettings, MoneySettingsInput } from "../../lib/types/money"
import type { Notify } from "./shared"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"

export function SettingsTab({ notify }: { notify: Notify }) {
  const settings = useMoneySettings()
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Money rules</CardTitle>
        <p className="text-sm text-slate-500">
          Only a super admin can change these, and every change is recorded.
        </p>
      </CardHeader>
      <CardContent>
        <ListState query={settings} count={1} empty="" />
        {settings.data && (
          // A saved change arrives with a new updated_at, which rebuilds the
          // form from what the server now holds.
          <SettingsForm
            key={settings.data.updated_at}
            current={settings.data}
            notify={notify}
          />
        )}
      </CardContent>
    </Card>
  )
}

const NUMBERS: Array<{
  key:
    | "loan_interest_rate"
    | "loan_min_amount"
    | "loan_max_amount"
    | "loan_min_months"
    | "bank_wait_hours"
    | "office_wait_hours"
  label: string
  hint?: string
}> = [
  { key: "loan_interest_rate", label: "Loan interest (%)" },
  { key: "loan_min_amount", label: "Smallest loan (₦)" },
  { key: "loan_max_amount", label: "Biggest loan (₦)" },
  {
    key: "loan_min_months",
    label: "Months of contributions before a loan",
    hint: "Different months, not payments",
  },
  {
    key: "bank_wait_hours",
    label: "Wait after a bank account change (hours)",
    hint: "No loan is paid to a new account before this",
  },
  {
    key: "office_wait_hours",
    label: "Wait before a new officer can sign (hours)",
  },
]

const SWITCHES: Array<{
  key:
    | "payouts_enabled"
    | "payer_must_not_sign"
    | "allow_pending_contributions"
    | "dividends_enabled"
    | "ledger_reads"
    | "manual_settlement"
  label: string
  hint: string
}> = [
  {
    key: "payouts_enabled",
    label: "Payouts",
    hint: "Off: no money can go out.",
  },
  {
    key: "payer_must_not_sign",
    label: "The payer must not have signed",
    hint: "On: a third person pays every loan and dividend list. Needs at least three admins.",
  },
  {
    key: "allow_pending_contributions",
    label: "Contributions before approval",
    hint: "On: members can pay contributions before they are approved.",
  },
  {
    key: "dividends_enabled",
    label: "Dividends",
    hint: "On: dividend lists can be made, signed and paid.",
  },
  {
    key: "ledger_reads",
    label: "The ledger is the official balance",
    hint: "Needed for withdrawals. Turn on once the old and new balances have agreed for a while.",
  },
  {
    key: "manual_settlement",
    label: "Paystack pays us only when we ask",
    hint: "On: the daily check also compares the Paystack balance.",
  },
]

function SettingsForm({
  current,
  notify,
}: {
  current: MoneySettings
  notify: Notify
}) {
  const { user } = useAuth()
  const [v, setV] = useState(current)
  // Number boxes keep their text, so an empty box is not read as zero.
  const [text, setText] = useState<Record<string, string>>({
    ...Object.fromEntries(NUMBERS.map((n) => [n.key, String(current[n.key])])),
    loan_savings_multiple: current.loan_savings_multiple?.toString() ?? "",
  })
  const update = useUpdateMoneySettings()
  const locked = !user?.is_super_admin

  const changes = (): MoneySettingsInput => {
    const out: Record<string, unknown> = {}
    for (const { key } of NUMBERS) {
      if (Number(text[key]) !== Number(current[key]))
        out[key] = Number(text[key])
    }
    const multiple =
      text.loan_savings_multiple.trim() === ""
        ? null
        : Number(text.loan_savings_multiple)
    if (multiple !== (current.loan_savings_multiple ?? null))
      out.loan_savings_multiple = multiple
    for (const { key } of SWITCHES)
      if (v[key] !== current[key]) out[key] = v[key]
    if (v.split_basis !== current.split_basis) out.split_basis = v.split_basis
    return out
  }
  const bad = NUMBERS.some(
    (n) => text[n.key].trim() === "" || !(Number(text[n.key]) >= 0)
  )
  const changed = changes()
  const nothing = Object.keys(changed).length === 0

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (bad || nothing || locked) return
    update.mutate(changed, {
      onSuccess: () => notify("Saved.", "success"),
      onError: (err) => notify(errorText(err, "Failed to save"), "error"),
    })
  }

  return (
    <form onSubmit={save} className="space-y-6">
      {current.payouts_stopped_now && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300"
        >
          Payouts are stopped.{" "}
          {current.payouts_stopped_reason ??
            "They are switched off on the server itself."}
        </p>
      )}
      <fieldset disabled={locked} className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {NUMBERS.map((n) => (
            <Field key={n.key} label={n.label} hint={n.hint}>
              <input
                type="number"
                min={0}
                step="any"
                value={text[n.key]}
                onChange={(e) =>
                  setText((prev) => ({ ...prev, [n.key]: e.target.value }))
                }
                className={inputCls}
              />
            </Field>
          ))}
          <Field
            label="Loan limit as a multiple of savings"
            hint="Empty: no such limit"
          >
            <input
              type="number"
              min={0}
              step="any"
              value={text.loan_savings_multiple}
              onChange={(e) =>
                setText((prev) => ({
                  ...prev,
                  loan_savings_multiple: e.target.value,
                }))
              }
              className={inputCls}
            />
          </Field>
          <Field
            label="Split contributions"
            hint="Per month: the shares and social parts are taken once a month, however many payments there are"
          >
            <select
              value={v.split_basis}
              onChange={(e) =>
                setV((prev) => ({
                  ...prev,
                  split_basis: e.target.value as "month" | "payment",
                }))
              }
              className={inputCls}
            >
              <option value="month">Per month</option>
              <option value="payment">Per payment</option>
            </select>
          </Field>
        </div>
        <div className="space-y-4">
          {SWITCHES.map((s) => (
            <div key={s.key} className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium" id={`setting-${s.key}`}>
                  {s.label}
                </p>
                <p className="text-xs text-slate-500">{s.hint}</p>
              </div>
              <Switch
                aria-labelledby={`setting-${s.key}`}
                checked={v[s.key]}
                disabled={locked}
                onCheckedChange={(on) =>
                  setV((prev) => ({ ...prev, [s.key]: on }))
                }
              />
            </div>
          ))}
        </div>
        <Button type="submit" disabled={bad || nothing || update.isPending}>
          {update.isPending ? "Saving…" : "Save changes"}
        </Button>
      </fieldset>
    </form>
  )
}
