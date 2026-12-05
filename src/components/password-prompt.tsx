import { useEffect, useState } from "react"
import { registerPasswordPrompt } from "../lib/confirm"
import { ApiError } from "../lib/http"
import type { PasswordPrompt as Prompt } from "../lib/confirm"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/**
 * Asks for the admin's password before a money action. Mounted once, in the
 * signed-in layout; `authedRequest` opens it whenever the server asks.
 */
export function PasswordPrompt() {
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reset = () => {
    setPrompt(null)
    setPassword("")
    setError(null)
    setBusy(false)
  }

  useEffect(
    () =>
      registerPasswordPrompt((next) => {
        reset()
        setPrompt(next)
      }),
    []
  )

  // Signing out while the prompt is open must not leave the request waiting.
  useEffect(() => () => prompt?.cancel(), [prompt])

  const close = () => {
    prompt?.cancel()
    reset()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!prompt || busy || !password) return
    setBusy(true)
    setError(null)
    try {
      await prompt.submit(password)
      reset()
    } catch (err) {
      setBusy(false)
      setPassword("")
      setError(
        err instanceof ApiError ? err.message : "Could not check the password."
      )
    }
  }

  return (
    <Dialog
      open={!!prompt}
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className="z-[70] sm:max-w-sm"
        overlayClassName="z-[60]"
        data-testid="password-prompt"
      >
        <DialogHeader>
          <DialogTitle>Enter your password</DialogTitle>
          <DialogDescription>
            This action involves money, so we need to be sure it is you. You
            will not be asked again for 5 minutes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? "confirm-password-error" : undefined}
            />
            {error && (
              <p
                id="confirm-password-error"
                role="alert"
                className="text-sm text-red-500"
              >
                {error}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !password}>
              {busy ? "Checking…" : "Confirm"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
