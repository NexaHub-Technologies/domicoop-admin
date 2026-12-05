import { useState } from "react"
import { formatNaira } from "../../lib/money"
import { useLedgerEntries, useTrialBalance } from "../../lib/queries"
import {
  Field,
  ListState,
  MemberSelect,
  PAGE_SIZE,
  Pager,
  inputCls,
  when,
} from "./shared"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

/** Every account's balance, and every entry behind them. Read only. */
export function LedgerTab() {
  const [page, setPage] = useState(1)
  const [memberId, setMemberId] = useState("")
  const [code, setCode] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const balance = useTrialBalance()
  const entries = useLedgerEntries({
    page,
    limit: PAGE_SIZE,
    member_id: memberId || undefined,
    code: code.trim() || undefined,
    from: from || undefined,
    to: to || undefined,
  })
  const b = balance.data
  const equal = b && Number(b.total_debits) === Number(b.total_credits)
  const filter = (apply: () => void) => {
    apply()
    setPage(1)
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Account balances</CardTitle>
        </CardHeader>
        <CardContent>
          <ListState
            query={balance}
            count={b?.accounts.length ?? 0}
            empty="The ledger is empty."
          />
          {b && b.accounts.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">Code</th>
                    <th className="py-1 pr-3">Account</th>
                    <th className="py-1 pr-3">Kind</th>
                    <th className="py-1 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {b.accounts.map((a) => (
                    <tr
                      key={`${a.code}-${a.name}`}
                      className="border-t border-slate-100 dark:border-slate-800"
                    >
                      <td className="py-1.5 pr-3 font-mono text-xs">
                        {a.code}
                      </td>
                      <td className="py-1.5 pr-3">
                        {a.name}
                        {a.accounts > 1 && (
                          <span className="text-xs text-slate-400">
                            {" "}
                            ({a.accounts} accounts)
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3 text-slate-500 capitalize">
                        {a.kind}
                      </td>
                      <td className="py-1.5 text-right font-semibold tabular-nums">
                        {formatNaira(Number(a.balance))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p
                className={`mt-3 text-sm font-semibold ${equal ? "text-green-600" : "text-red-600"}`}
              >
                Debits {formatNaira(Number(b.total_debits))} · Credits{" "}
                {formatNaira(Number(b.total_credits))} ·{" "}
                {equal ? "Both sides are equal." : "The sides are NOT equal."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-3">
          <CardTitle className="text-lg">Entries</CardTitle>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Member">
              <MemberSelect
                value={memberId}
                onChange={(id) => filter(() => setMemberId(id))}
              />
            </Field>
            <Field label="Account code">
              <input
                value={code}
                onChange={(e) => filter(() => setCode(e.target.value))}
                placeholder="1000"
                className={inputCls}
              />
            </Field>
            <Field label="From">
              <input
                type="date"
                value={from}
                onChange={(e) => filter(() => setFrom(e.target.value))}
                className={inputCls}
              />
            </Field>
            <Field label="Before">
              <input
                type="date"
                value={to}
                onChange={(e) => filter(() => setTo(e.target.value))}
                className={inputCls}
              />
            </Field>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <ListState
            query={entries}
            count={entries.data?.data.length ?? 0}
            empty="No entries."
          />
          {entries.data?.data.map((e) => (
            <div
              key={e.id}
              className="rounded-lg border border-slate-200 p-4 dark:border-slate-700"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <p className="text-sm font-bold text-[#191c1e] capitalize dark:text-white">
                  {e.kind.replace(/_/g, " ")}
                </p>
                <p className="text-xs text-slate-500">{when(e.happened_at)}</p>
              </div>
              {e.note && <p className="text-xs text-slate-500">{e.note}</p>}
              <table className="mt-2 w-full text-xs">
                <tbody>
                  {e.lines.map((l, i) => (
                    <tr key={i}>
                      <td className="py-0.5 pr-3">
                        {l.name}
                        {l.member ? ` — ${l.member}` : ""}
                      </td>
                      <td className="py-0.5 pr-3 text-right tabular-nums">
                        {Number(l.debit) ? formatNaira(Number(l.debit)) : ""}
                      </td>
                      <td className="py-0.5 text-right tabular-nums">
                        {Number(l.credit) ? formatNaira(Number(l.credit)) : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <Pager
            page={page}
            total={entries.data?.total ?? 0}
            onPage={setPage}
          />
        </CardContent>
      </Card>
    </div>
  )
}
