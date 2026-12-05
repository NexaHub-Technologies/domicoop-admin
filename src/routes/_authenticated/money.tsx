import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { AttentionTab } from "../../components/money/attention"
import { ChecksTab } from "../../components/money/checks"
import { LedgerTab } from "../../components/money/ledger"
import { PayoutsTab } from "../../components/money/payouts"
import { NewRequestDialog, RequestsTab } from "../../components/money/requests"
import { SettingsTab } from "../../components/money/settings"
import { REQUEST_LABELS } from "../../lib/types/money"
import type { NewRequest } from "../../components/money/requests"
import type { Notify } from "../../components/money/shared"
import type { RequestKind } from "../../lib/types/money"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

const TABS = {
  attention: "Needs attention",
  payouts: "Payouts",
  requests: "Requests",
  ledger: "Ledger",
  checks: "Daily check",
  settings: "Settings",
} as const

type Tab = keyof typeof TABS

interface Search {
  tab?: Tab
  /** Open the new-request form, filled in as far as a link can. */
  request?: RequestKind
  member?: string
}

export const Route = createFileRoute("/_authenticated/money")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    tab: String(search.tab) in TABS ? (search.tab as Tab) : undefined,
    request:
      String(search.request) in REQUEST_LABELS
        ? (search.request as RequestKind)
        : undefined,
    member: typeof search.member === "string" ? search.member : undefined,
  }),
  component: MoneyPage,
})

function MoneyPage() {
  const { tab = "attention", request, member } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [starting, setStarting] = useState<NewRequest | null>(
    request ? { kind: request, member_id: member ?? "" } : null
  )
  const [toast, setToast] = useState<{
    message: string
    type: "success" | "error"
  } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const notify: Notify = (message, type) => {
    clearTimeout(timer.current)
    setToast({ message, type })
    timer.current = setTimeout(() => setToast(null), 6000)
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className={`fixed right-4 bottom-4 z-[80] max-w-sm rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg ${
            toast.type === "success" ? "bg-green-600" : "bg-red-600"
          }`}
        >
          {toast.message}
        </div>
      )}
      <div>
        <span className="mb-2 block text-xs font-bold tracking-[0.2em] text-[#003d9a] uppercase dark:text-[#b2c5ff]">
          Money
        </span>
        <h2 className="text-2xl font-extrabold tracking-tight text-[#191c1e] sm:text-3xl dark:text-white">
          Money and ledger
        </h2>
      </div>
      <Tabs
        value={tab}
        onValueChange={(next) =>
          navigate({ search: { tab: next as Tab }, replace: true })
        }
      >
        <div className="overflow-x-auto">
          <TabsList>
            {Object.entries(TABS).map(([value, label]) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="attention">
          <AttentionTab notify={notify} onNewRequest={setStarting} />
        </TabsContent>
        <TabsContent value="payouts">
          <PayoutsTab notify={notify} />
        </TabsContent>
        <TabsContent value="requests">
          <RequestsTab notify={notify} onNewRequest={setStarting} />
        </TabsContent>
        <TabsContent value="ledger">
          <LedgerTab />
        </TabsContent>
        <TabsContent value="checks">
          <ChecksTab notify={notify} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsTab notify={notify} />
        </TabsContent>
      </Tabs>

      {starting && (
        <NewRequestDialog
          start={starting}
          notify={notify}
          onClose={() => setStarting(null)}
        />
      )}
    </div>
  )
}
