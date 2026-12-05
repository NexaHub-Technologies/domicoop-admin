import { api, apiLogin, payAtPaystack } from "./support/api"
import { db, profileIdByEmail } from "./support/db"
import { ACCOUNTS } from "./support/env"
import {
  PAYER_STATE,
  SECRETARY_STATE,
  enterPassword,
  expect,
  test,
} from "./support/fixtures"
import type { Intent } from "./support/api"

test.describe.configure({ mode: "serial" })
test.use({ storageState: SECRETARY_STATE })

const now = new Date()
const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`

test("M1 the ledger shows every account, and both sides are equal", async ({
  page,
}) => {
  await page.goto("/money?tab=ledger")
  await expect(page.getByText("Both sides are equal.")).toBeVisible()
  await expect(
    page.getByRole("cell", { name: "Paystack balance" }).first()
  ).toBeVisible()
})

test("M2 a payment of the wrong amount is held, then placed by two people", async ({
  browser,
  page,
}) => {
  // The member was asked for ₦20,000 and ₦6,000 arrived.
  const memberId = await profileIdByEmail(ACCOUNTS.member.email)
  const member = await apiLogin(ACCOUNTS.member.email)
  const intent = await api<Intent>("/v1/payments/intents", {
    method: "POST",
    token: member.access_token,
    body: { purpose: "contribution", amount: 20000, month },
  })
  expect(intent.status, JSON.stringify(intent.body)).toBe(200)
  const { reference } = intent.body
  await payAtPaystack(intent.body, { amount: 600_000 })
  const verified = await api<{ credited: boolean }>("/v1/payments/verify", {
    method: "POST",
    token: member.access_token,
    body: { reference },
  })
  expect(verified.body.credited, JSON.stringify(verified.body)).toBe(false)

  // 1. It is in the list of things to look at. The payer asks to place it.
  const [found] = await db()<Array<{ id: string }>>`
    SELECT id FROM payment_cases WHERE reference = ${reference} AND status = 'open'`
  const payer = await browser.newContext({ storageState: PAYER_STATE })
  const asker = await payer.newPage()
  await asker.goto("/money")
  const row = asker.getByTestId(`case-${found.id}`)
  await expect(row).toContainText("₦6,000.00")
  await row.getByRole("button", { name: "Place it" }).click()
  const form = asker.getByRole("dialog", { name: "New request" })
  await expect(form.getByLabel("Payment reference")).toHaveValue(reference)
  await form.getByLabel(/^Member/).selectOption(memberId)
  await form.getByLabel("Why?").fill("E2E: member confirmed by phone")
  await form.getByRole("button", { name: "Send request" }).click()
  await expect(asker.getByText(/Request sent/)).toBeVisible()
  await payer.close()

  // 2. Nothing is credited yet.
  const credited = () =>
    db()`SELECT 1 FROM contributions WHERE transaction_ref = ${reference} AND payment_status = 'success'`
  expect(await credited()).toHaveLength(0)

  // 3. The secretary agrees. The money is credited and the case closes itself.
  const [request] = await db()<Array<{ id: string }>>`
    SELECT id FROM money_requests
     WHERE kind = 'place_payment' AND payload->>'reference' = ${reference}`
  await page.goto("/money?tab=requests")
  await page
    .getByTestId(`request-${request.id}`)
    .getByRole("button", { name: "Agree" })
    .click()
  await enterPassword(page)
  await expect(page.getByText("Agreed.")).toBeVisible()
  expect(await credited()).toHaveLength(1)
  const [closed] = await db()<Array<{ status: string }>>`
    SELECT status FROM payment_cases WHERE id = ${found.id}`
  expect(closed.status).toBe("closed")

  // 4. The member's page shows what the ledger holds for them.
  await page.goto(`/members/${memberId}`)
  await expect(page.getByText("Held by the cooperative")).toBeVisible()
})

test("M3 only a super admin changes money rules, with the password", async ({
  browser,
  page,
}) => {
  await page.goto("/money?tab=settings")
  await expect(page.getByLabel("Loan interest (%)")).toBeDisabled()

  const payer = await browser.newContext({ storageState: PAYER_STATE })
  const boss = await payer.newPage()
  await boss.goto("/money?tab=settings")
  await boss.getByLabel("Loan interest (%)").fill("12")
  await boss.getByRole("button", { name: "Save changes" }).click()
  // Not saved until the password is given.
  const rate = async () =>
    Number(
      (
        await db()<Array<{ r: string }>>`
          SELECT loan_interest_rate AS r FROM money_settings`
      )[0].r
    )
  expect(await rate()).toBe(10)
  await enterPassword(boss)
  await expect(boss.getByText("Saved.")).toBeVisible()
  expect(await rate()).toBe(12)

  await boss.getByLabel("Loan interest (%)").fill("10")
  await boss.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(rate).toBe(10)
  await payer.close()
})

test("M4 anyone can stop payouts at once; only a super admin starts them", async ({
  browser,
  page,
}) => {
  await page.goto("/money")
  await page.getByRole("button", { name: "Stop all payouts" }).click()
  const dialog = page.getByRole("dialog", { name: "Stop all payouts" })
  await dialog.getByLabel("Why?").fill("E2E: something looks wrong")
  await dialog.getByRole("button", { name: "Stop payouts" }).click()
  await expect(page.getByText("Payouts are stopped. No money")).toBeVisible()

  const payer = await browser.newContext({ storageState: PAYER_STATE })
  const boss = await payer.newPage()
  await boss.goto("/money?tab=settings")
  await expect(boss.getByText("E2E: something looks wrong")).toBeVisible()
  await boss.getByRole("switch", { name: "Payouts" }).click()
  await boss.getByRole("button", { name: "Save changes" }).click()
  await enterPassword(boss)
  await expect(boss.getByText("Saved.")).toBeVisible()
  await expect(boss.getByText("E2E: something looks wrong")).toBeHidden()
  await payer.close()
})

test("M5 the loan's payout is listed with who paid it", async ({ page }) => {
  await page.goto("/money?tab=payouts")
  const row = page
    .getByTestId(/^payout-/)
    .filter({ hasText: `₦50,000.00 to ${ACCOUNTS.member.name}` })
    .first()
  await expect(row).toContainText(ACCOUNTS.president.name)
  await page.getByRole("button", { name: "Paid", exact: true }).click()
  await expect(row).toContainText("Paid")
})
