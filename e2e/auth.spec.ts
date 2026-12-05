import { api } from "./support/api"
import { plantResetCode } from "./support/db"
import { ACCOUNTS, e2ePassword } from "./support/env"
import { expect, signInThroughUi, storedTokens, test } from "./support/fixtures"

const WRONG_CODE_COPY =
  "That code is wrong or has expired. Check it, or send a new code."
const TOO_MANY_COPY = "Too many wrong codes. Send a new code to try again."

test("L1 an officer signs in", async ({ page }) => {
  await signInThroughUi(page, ACCOUNTS.secretary.email, e2ePassword())
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(
    page.getByText(ACCOUNTS.secretary.name, { exact: true })
  ).toBeVisible()
})

test("L2 a wrong password shows the first sign-in hint", async ({ page }) => {
  await signInThroughUi(page, ACCOUNTS.secretary.email, "definitely-wrong-pw")
  const alert = page.getByRole("alert")
  await expect(alert).toContainText("Invalid email or password")
  await expect(alert).toContainText("First sign-in since the system upgrade?")

  await alert.getByRole("link", { name: "Set your password" }).click()
  await expect(page).toHaveURL(/\/forgot-password\?email=/)
  await expect(page.getByLabel("Email")).toHaveValue(ACCOUNTS.secretary.email)
})

test("L3 a member is refused admin access", async ({ page }) => {
  await signInThroughUi(page, ACCOUNTS.member.email, e2ePassword())
  await expect(page.getByRole("alert")).toContainText(
    "This account does not have admin access."
  )
  await expect(page).toHaveURL(/\/login/)
  const tokens = await storedTokens(page)
  expect(tokens.access).toBeNull()
  expect(tokens.refresh).toBeNull()
})

test("L4 a signed-out visitor is sent to login", async ({ page }) => {
  await page.goto("/loans")
  await expect(page).toHaveURL(/\/login/)
})

test("L5 an admin resets their password with an emailed code", async ({
  page,
}) => {
  const email = ACCOUNTS.reset.email
  const confirm = () =>
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/v1/auth/confirm-reset") &&
        r.request().method() === "POST"
    )

  await page.goto("/forgot-password")
  await page.getByLabel("Email").fill(email)
  await page.getByRole("button", { name: "Send reset code" }).click()
  await expect(
    page.getByRole("heading", { name: "Enter your code" })
  ).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()

  // Replace the emailed code with a known one.
  await plantResetCode(email, "424242")
  await page.getByLabel("Reset code").fill("111111")
  await page.getByLabel("New password", { exact: true }).fill(e2ePassword())
  await page.getByLabel("Confirm new password").fill(e2ePassword())

  // 1. A wrong code shows the wrong-code copy.
  let res = confirm()
  await page.getByRole("button", { name: "Set password" }).click()
  expect((await res).status()).toBe(400)
  await expect(page.getByRole("alert")).toHaveText(WRONG_CODE_COPY)

  // 2. Two more wrong codes kill it; the right one then hits the limit.
  for (const wrong of ["222222", "333333"]) {
    await page.getByLabel("Reset code").fill(wrong)
    res = confirm()
    await page.getByRole("button", { name: "Set password" }).click()
    expect((await res).status()).toBe(400)
  }
  await page.getByLabel("Reset code").fill("424242")
  res = confirm()
  await page.getByRole("button", { name: "Set password" }).click()
  expect((await res).status()).toBe(400)
  await expect(page.getByRole("alert")).toHaveText(TOO_MANY_COPY)

  // 3. Send a new code, then plant a known one again.
  await page.getByRole("button", { name: "Send a new code" }).click()
  await expect(page.getByRole("status")).toContainText(
    "A new code is on its way"
  )
  await plantResetCode(email, "565656")

  // 4. Set the password, then sign in with it.
  await page.getByLabel("Reset code").fill("565656")
  res = confirm()
  await page.getByRole("button", { name: "Set password" }).click()
  expect((await res).status()).toBe(200)
  await expect(page).toHaveURL(/\/login\?reset=true/)
  await expect(page.getByRole("status")).toHaveText(
    "Password set. Sign in with your new password."
  )

  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(e2ePassword())
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
})

// L6 and L7 use their own sign-in (not a saved officer session): L7's sign-out
// ends the account's sessions on every device.
test("L6 an invalid access token is refreshed transparently", async ({
  page,
}) => {
  await signInThroughUi(page, ACCOUNTS.reset.email, e2ePassword())
  await expect(page).toHaveURL(/\/dashboard$/)

  await page.evaluate(() =>
    localStorage.setItem("domicoop_access_token", "garbage")
  )
  await page.goto("/members")
  await expect(
    page.getByRole("heading", { name: "Member Management" })
  ).toBeVisible()
  await expect(page.getByTestId(/^member-row-/).first()).toBeVisible()

  await expect
    .poll(async () => (await storedTokens(page)).access)
    .not.toBe("garbage")
  expect((await storedTokens(page)).access).toBeTruthy()
})

test("L8 the socket reconnects first time with a refreshed token", async ({
  page,
}) => {
  // Each entry is one connection attempt; the proxy lets the test drop it.
  const attempts: Array<{ token: string; connected: boolean }> = []
  let drop = async () => {}
  await page.routeWebSocket(/\/v1\/ws\/notifications/, (ws) => {
    const attempt = {
      token: new URL(ws.url()).searchParams.get("token") ?? "",
      connected: false,
    }
    attempts.push(attempt)
    const server = ws.connectToServer()
    server.onMessage((message) => {
      if (JSON.parse(String(message)).type === "connected") {
        attempt.connected = true
      }
      ws.send(message)
    })
    drop = async () => {
      await server.close()
      await ws.close()
    }
  })

  await signInThroughUi(page, ACCOUNTS.reset.email, e2ePassword())
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect.poll(() => attempts.at(-1)?.connected).toBe(true)
  await page.waitForLoadState("networkidle")

  // What 16 idle minutes leave behind: a stored token past its `exp`.
  const payload = Buffer.from(JSON.stringify({ exp: 1 })).toString("base64url")
  const expired = `e30.${payload}.x`
  await page.evaluate(
    (t) => localStorage.setItem("domicoop_access_token", t),
    expired
  )
  const before = attempts.length
  await drop()

  await expect.poll(() => attempts.length).toBeGreaterThan(before)
  await expect.poll(() => attempts.at(-1)?.connected).toBe(true)
  // Exactly one attempt, and it did not carry the expired token.
  expect(attempts).toHaveLength(before + 1)
  expect(attempts[before].token).not.toBe(expired)
  expect((await storedTokens(page)).access).toBe(attempts[before].token)
})

test("L7 signing out revokes the refresh token", async ({ page }) => {
  await signInThroughUi(page, ACCOUNTS.reset.email, e2ePassword())
  await expect(page).toHaveURL(/\/dashboard$/)
  const { refresh } = await storedTokens(page)
  expect(refresh).toBeTruthy()

  await page.getByRole("button", { name: "Sign Out" }).click()
  await expect(page).toHaveURL(/\/login/)

  const res = await api("/v1/auth/refresh", {
    method: "POST",
    body: { refresh_token: refresh },
  })
  expect(res.status).toBe(401)
})
