import {
  Link,
  createFileRoute,
  redirect,
  useRouter,
} from "@tanstack/react-router"
import { useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  AlertCircleIcon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  KeyboardIcon,
  LockKeyIcon,
  Mail01Icon,
  RefreshIcon,
} from "@hugeicons/core-free-icons"
import { authApi } from "../lib/api/auth"
import { ApiError } from "../lib/http"
import { AuthField, AuthLayout, authInputCls } from "../components/auth-layout"
import { getStoredAuth } from "../lib/auth-storage"
import { confirmResetErrorMessage } from "../lib/reset-password"

interface ForgotPasswordSearch {
  email?: string
}

export const Route = createFileRoute("/forgot-password")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): ForgotPasswordSearch => ({
    email: typeof search.email === "string" ? search.email : undefined,
  }),
  beforeLoad: () => {
    if (getStoredAuth().isAuthenticated) {
      throw redirect({ to: "/dashboard" })
    }
  },
  component: ForgotPasswordPage,
})

const MIN_PASSWORD = 8

function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      <HugeiconsIcon
        icon={AlertCircleIcon}
        className="mt-0.5 h-4 w-4 shrink-0"
      />
      <span>{message}</span>
    </div>
  )
}

const submitCls =
  "flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#2f6be0] to-[#003d9a] py-3 text-sm font-semibold text-white shadow-lg shadow-[#2f6be0]/25 transition-all hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"

function ForgotPasswordPage() {
  const router = useRouter()
  const search = Route.useSearch()
  const [step, setStep] = useState<"request" | "confirm">("request")
  const [email, setEmail] = useState(search.email ?? "")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")

  // Confirm step
  const [otp, setOtp] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [confirming, setConfirming] = useState(false)
  const [resending, setResending] = useState(false)
  const [notice, setNotice] = useState("")

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setSending(true)
    try {
      await authApi.resetPassword({ email })
      setStep("confirm")
    } catch (err) {
      // Don't reveal whether the account exists — only surface real
      // connectivity failures; otherwise move on to the code step.
      if (err instanceof ApiError && err.status === 0) {
        setError("Couldn't reach the server. Check your connection and retry.")
      } else {
        setStep("confirm")
      }
    } finally {
      setSending(false)
    }
  }

  const handleResend = async () => {
    setError("")
    setNotice("")
    setResending(true)
    try {
      await authApi.resetPassword({ email })
      setOtp("")
      setNotice("A new code is on its way. It replaces the previous one.")
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setError("Couldn't reach the server. Check your connection and retry.")
      } else if (err instanceof ApiError && err.status === 429) {
        setError(err.message)
      } else {
        setNotice("A new code is on its way. It replaces the previous one.")
      }
    } finally {
      setResending(false)
    }
  }

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setNotice("")
    if (password.length < MIN_PASSWORD) {
      setError(`Passwords must be at least ${MIN_PASSWORD} characters.`)
      return
    }
    if (password !== confirm) {
      setError("The two passwords don't match.")
      return
    }
    setConfirming(true)
    try {
      await authApi.confirmReset({ email, otp, password })
      await router.navigate({ to: "/login", search: { reset: true } })
    } catch (err) {
      setError(confirmResetErrorMessage(err))
    } finally {
      setConfirming(false)
    }
  }

  const backToLogin = (
    <Link
      to="/login"
      className="inline-flex items-center gap-1.5 font-semibold text-[#2f6be0] hover:underline"
    >
      <HugeiconsIcon icon={ArrowLeft01Icon} className="h-4 w-4" />
      Back to sign in
    </Link>
  )

  if (step === "confirm") {
    return (
      <AuthLayout
        title="Enter your code"
        subtitle="Check your inbox for a 6-digit code. It expires in 5 minutes."
        footer={backToLogin}
      >
        <form onSubmit={handleConfirm} className="space-y-5">
          {error && <ErrorBanner message={error} />}
          {notice && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-[#e6a93b]/30 bg-[#e6a93b]/10 px-3 py-2.5 text-sm text-foreground"
            >
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                className="mt-0.5 h-4 w-4 shrink-0 text-[#b7801f] dark:text-[#e6a93b]"
              />
              <span>{notice}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-sm">
            <span className="min-w-0 truncate">
              <span className="text-muted-foreground">Code sent to </span>
              <span className="font-semibold text-foreground">{email}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setStep("request")
                setError("")
                setNotice("")
              }}
              className="shrink-0 text-xs font-semibold text-[#2f6be0] hover:underline"
            >
              Change
            </button>
          </div>

          <AuthField
            label="Reset code"
            htmlFor="otp"
            trailing={
              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="text-xs font-semibold text-[#2f6be0] hover:underline disabled:opacity-60"
              >
                {resending ? "Sending…" : "Send a new code"}
              </button>
            }
          >
            <div className="relative">
              <HugeiconsIcon
                icon={KeyboardIcon}
                className="absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit code"
                required
                className={`${authInputCls} tracking-[0.3em]`}
              />
            </div>
          </AuthField>

          <AuthField label="New password" htmlFor="new-password">
            <div className="relative">
              <HugeiconsIcon
                icon={LockKeyIcon}
                className="absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                className={authInputCls}
              />
            </div>
          </AuthField>

          <AuthField label="Confirm new password" htmlFor="confirm-password">
            <div className="relative">
              <HugeiconsIcon
                icon={LockKeyIcon}
                className="absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat the password"
                required
                className={authInputCls}
              />
            </div>
          </AuthField>

          <button type="submit" disabled={confirming} className={submitCls}>
            {confirming ? (
              <HugeiconsIcon
                icon={RefreshIcon}
                className="h-5 w-5 animate-spin"
              />
            ) : (
              <>
                Set password
                <HugeiconsIcon icon={ArrowRight01Icon} className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your admin email and we'll send a reset code."
      footer={backToLogin}
    >
      <form onSubmit={handleRequest} className="space-y-5">
        {error && <ErrorBanner message={error} />}

        <AuthField label="Email" htmlFor="email">
          <div className="relative">
            <HugeiconsIcon
              icon={Mail01Icon}
              className="absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@domicoop.com"
              required
              className={authInputCls}
            />
          </div>
        </AuthField>

        <button type="submit" disabled={sending} className={submitCls}>
          {sending ? (
            <HugeiconsIcon
              icon={RefreshIcon}
              className="h-5 w-5 animate-spin"
            />
          ) : (
            <>
              Send reset code
              <HugeiconsIcon icon={ArrowRight01Icon} className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  )
}
