import { test as base, expect } from "@playwright/test"
import { clearAuthRateLimits } from "./db"
import { AUTH_DIR, e2ePassword } from "./env"
import type { Page } from "@playwright/test"

export const SECRETARY_STATE = `${AUTH_DIR}/secretary.json`
export const PRESIDENT_STATE = `${AUTH_DIR}/president.json`
export const PAYER_STATE = `${AUTH_DIR}/payer.json`

/**
 * `/v1/auth/*` allows 10 successful calls per minute per IP, shared across
 * server instances. Every test may sign in (or refresh), so the counters are
 * cleared before each one.
 */
export const test = base.extend<{ resetAuthRateLimit: void }>({
  resetAuthRateLimit: [
    // eslint-disable-next-line no-empty-pattern -- Playwright fixtures must destructure.
    async ({}, use) => {
      await clearAuthRateLimits()
      await use()
    },
    { auto: true },
  ],
})

export { expect }

export async function signInThroughUi(
  page: Page,
  email: string,
  password: string
) {
  await page.goto("/login")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

/**
 * Answer the "Enter your password" prompt. Money actions open it unless the
 * same page answered it in the last 5 minutes.
 */
export async function enterPassword(page: Page, password = e2ePassword()) {
  const prompt = page.getByTestId("password-prompt")
  await expect(prompt).toBeVisible()
  await prompt.getByLabel("Password").fill(password)
  await prompt.getByRole("button", { name: "Confirm" }).click()
}

export async function storedTokens(page: Page) {
  return page.evaluate(() => ({
    access: localStorage.getItem("domicoop_access_token"),
    refresh: localStorage.getItem("domicoop_refresh_token"),
  }))
}
