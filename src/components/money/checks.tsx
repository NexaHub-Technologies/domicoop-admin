import { useMoneyChecks, useRunMoneyCheck } from "../../lib/queries"
import { ListState, errorText, when } from "./shared"
import type { Notify } from "./shared"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

/** The nightly check of our records against Paystack and the ledger. */
export function ChecksTab({ notify }: { notify: Notify }) {
  const checks = useMoneyChecks()
  const run = useRunMoneyCheck()
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-lg">Daily check</CardTitle>
          <p className="text-sm text-slate-500">
            Runs every night. It finds payments we missed, and stops payouts if
            something serious does not add up.
          </p>
        </div>
        <Button
          disabled={run.isPending}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: (r) =>
                notify(
                  r.ok
                    ? "Everything adds up."
                    : "Some checks failed. See below.",
                  r.ok ? "success" : "error"
                ),
              onError: (e) => notify(errorText(e, "Failed"), "error"),
            })
          }
        >
          {run.isPending ? "Checking…" : "Run now"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <ListState
          query={checks}
          count={checks.data?.length ?? 0}
          empty="The check has not run yet."
        />
        {checks.data?.map((c) => (
          <details
            key={c.id}
            className="rounded-lg border border-slate-200 p-4 dark:border-slate-700"
          >
            <summary className="cursor-pointer text-sm font-semibold">
              <span
                className={
                  c.ok === true
                    ? "text-green-600"
                    : c.ok === false
                      ? "text-red-600"
                      : "text-slate-500"
                }
              >
                {c.ok === true ? "OK" : c.ok === false ? "Problem" : "Running"}
              </span>{" "}
              · {when(c.started_at)}
            </summary>
            {c.error && <p className="mt-2 text-sm text-red-500">{c.error}</p>}
            <ul className="mt-3 space-y-2 text-sm">
              {c.checks.map((item) => (
                <li key={item.name}>
                  <span
                    className={
                      item.skipped
                        ? "text-slate-400"
                        : item.ok
                          ? "text-green-600"
                          : "text-red-600"
                    }
                  >
                    {item.skipped ? "Skipped" : item.ok ? "OK" : "Problem"}
                  </span>{" "}
                  · {item.name.replace(/_/g, " ")}: {item.result}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </CardContent>
    </Card>
  )
}
