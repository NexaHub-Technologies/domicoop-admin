import { useQuery } from "@tanstack/react-query"
import { membersApi } from "../../lib/api/members"
import { ApiError } from "../../lib/http"
import type { Member } from "../../lib/types/auth"
import { Button } from "@/components/ui/button"

export type Notify = (message: string, type: "success" | "error") => void

export const PAGE_SIZE = 20

export const inputCls =
  "w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"

export function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError || err instanceof Error
    ? err.message || fallback
    : fallback
}

export function when(iso: string | null | undefined): string {
  return iso
    ? new Date(iso).toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—"
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-500">
        {label}
      </span>
      {children}
      {hint && (
        <span className="mt-1 block text-xs text-slate-400">{hint}</span>
      )}
    </label>
  )
}

/** Loading, error and empty states for a list, in one place. */
export function ListState({
  query,
  count,
  empty,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown }
  count: number
  empty: string
}) {
  if (query.isPending) {
    return <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
  }
  if (query.isError) {
    return (
      <p role="alert" className="py-6 text-center text-sm text-red-500">
        {errorText(query.error, "Could not load this.")}
      </p>
    )
  }
  if (count === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>
  }
  return null
}

export function Pager({
  page,
  total,
  onPage,
}: {
  page: number
  total: number
  onPage: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (pages === 1) return null
  return (
    <div className="flex items-center justify-between pt-2">
      <p className="text-sm text-slate-500">
        Page {page} of {pages} · {total} total
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  )
}

export function FilterButtons<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm ${
            value === o.value
              ? "bg-[#003d9a] text-white"
              : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Every member, for the picker. The list endpoint gives 100 at a time. */
export function useAllMembers(enabled: boolean) {
  return useQuery({
    queryKey: ["members", "all"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const all: Array<Member> = []
      for (let page = 1; ; page++) {
        const res = await membersApi.list({ page, limit: 100 })
        all.push(...res.data)
        if (res.data.length < 100) return all
      }
    },
  })
}

export function MemberSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (id: string) => void
}) {
  const query = useAllMembers(true)
  const members = [...(query.data ?? [])].sort((a, b) =>
    a.full_name.localeCompare(b.full_name)
  )
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={query.isPending}
      className={inputCls}
    >
      <option value="">
        {query.isPending
          ? "Loading members…"
          : query.isError
            ? "Could not load members"
            : "Choose a member"}
      </option>
      {members.map((m) => (
        <option key={m.id} value={m.id}>
          {m.full_name} · {m.member_no ?? m.status}
        </option>
      ))}
    </select>
  )
}
