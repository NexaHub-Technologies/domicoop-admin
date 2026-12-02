import { readFileSync } from "node:fs"
import { api, apiLogin, payAtPaystack } from "./support/api"
import { db, profileIdByEmail } from "./support/db"
import { ACCOUNTS } from "./support/env"
import { SECRETARY_STATE, expect, storedTokens, test } from "./support/fixtures"
import type { Intent } from "./support/api"
import type { Page } from "@playwright/test"

test.use({ storageState: SECRETARY_STATE })

const rows = (page: Page) => page.getByTestId(/^contribution-row-/)

async function unreadCount(page: Page): Promise<number> {
  const label = await page
    .getByRole("button", { name: /^Notifications, \d+ unread$/ })
    .getAttribute("aria-label")
  return Number(/(\d+) unread/.exec(label ?? "")?.[1] ?? NaN)
}

async function contributionStatus(id: string): Promise<string> {
  const [row] = await db()<Array<{ payment_status: string }>>`
    SELECT payment_status FROM contributions WHERE id = ${id}`
  return row.payment_status
}

async function memberContributionId(
  status: string,
  year: number
): Promise<string> {
  const memberId = await profileIdByEmail(ACCOUNTS.member.email)
  const row = (
    await db()<Array<{ id: string }>>`
    SELECT id FROM contributions
     WHERE member_id = ${memberId} AND payment_status = ${status} AND year = ${year}
     ORDER BY created_at LIMIT 1`
  ).at(0)
  if (!row) throw new Error(`No ${status} contribution for ${year}`)
  return row.id
}

test("C1 a verified payment reaches the bell live and lists as success", async ({
  page,
}) => {
  await page.goto("/dashboard")
  const bell = page.getByRole("button", { name: /^Notifications, \d+ unread$/ })
  await expect(bell).toBeVisible()
  // Let the inbox load before taking the baseline.
  await page.waitForLoadState("networkidle")
  const before = await unreadCount(page)

  const member = await apiLogin(ACCOUNTS.member.email)
  const year = new Date().getFullYear()
  const month = `${year}-${String(new Date().getMonth() + 1).padStart(2, "0")}`
  // As the app does: ask first, pay with the reference we were given, verify.
  const intent = await api<Intent>("/v1/payments/intents", {
    method: "POST",
    token: member.access_token,
    body: { purpose: "contribution", amount: 5000, month },
  })
  expect(intent.status, JSON.stringify(intent.body)).toBe(200)
  await payAtPaystack(intent.body)
  const verified = await api<{
    verified: boolean
    contribution: { id: string }
  }>("/v1/contributions/verify", {
    method: "POST",
    token: member.access_token,
    body: { reference: intent.body.reference, year, month },
  })
  expect(verified.status, JSON.stringify(verified.body)).toBe(200)
  expect(verified.body.verified).toBe(true)

  // No reload: the notification arrives over the socket.
  await expect.poll(() => unreadCount(page)).toBeGreaterThan(before)

  // A fresh load: the dashboard may already hold a cached contributions page.
  await page.goto("/contributions")
  const row = page.getByTestId(
    `contribution-row-${verified.body.contribution.id}`
  )
  await expect(row).toContainText(ACCOUNTS.member.name)
  await expect(row).toContainText("success")
})

test("C2 searching a member lists only their contributions", async ({
  page,
}) => {
  await page.goto("/contributions")
  await expect(rows(page).first()).toBeVisible()
  await page.getByLabel("Search member").fill(ACCOUNTS.member.name)
  await expect(rows(page).first()).toBeVisible()
  const texts = await rows(page).allInnerTexts()
  expect(texts.length).toBeGreaterThanOrEqual(4)
  for (const t of texts) expect(t).toContain(ACCOUNTS.member.name)
})

test("C3 a payment that never came is marked failed", async ({ page }) => {
  const id = await memberContributionId("pending", new Date().getFullYear())
  await page.goto("/contributions")
  const row = page.getByTestId(`contribution-row-${id}`)
  await row.getByRole("button", { name: "Review" }).click()
  const dialog = page.getByRole("dialog", { name: "Review contribution" })
  // Nobody can mark it paid by hand.
  await expect(dialog.getByRole("button", { name: /success/i })).toHaveCount(0)
  await dialog.getByRole("button", { name: "Mark failed" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText("Contribution marked failed.")).toBeVisible()
  await expect(row).toContainText("failed")
  await expect.poll(() => contributionStatus(id)).toBe("failed")
})

test("C4 a paid contribution cannot be changed by hand", async ({ page }) => {
  const id = await memberContributionId("success", new Date().getFullYear())
  await page.goto("/contributions")
  await page
    .getByTestId(`contribution-row-${id}`)
    .getByRole("button", { name: "Review" })
    .click()
  const dialog = page.getByRole("dialog", { name: "Review contribution" })
  await expect(dialog.getByText("This money is in the ledger.")).toBeVisible()
  await expect(dialog.getByRole("button", { name: /^Mark / })).toHaveCount(0)

  // The buttons are gone, so prove the server refuses too.
  const { access } = await storedTokens(page)
  for (const status of ["failed", "pending", "success"]) {
    const res = await api(`/v1/contributions/${id}/status`, {
      method: "PATCH",
      token: access!,
      body: { status },
    })
    expect(
      res.status,
      `${status}: ${JSON.stringify(res.body)}`
    ).toBeGreaterThanOrEqual(400)
  }
  expect(await contributionStatus(id)).toBe("success")
})

test("C5 the status and year filters show only matching rows", async ({
  page,
}) => {
  // C3 gave up on the only seeded pending row, so add another.
  const year = new Date().getFullYear()
  const memberId = await profileIdByEmail(ACCOUNTS.member.email)
  await db()`
    INSERT INTO contributions ${db()({
      member_id: memberId,
      amount: 5000,
      month: `${year}-04`,
      year,
      member_no: ACCOUNTS.member.member_no,
      member_email: ACCOUNTS.member.email,
      payment_method: "card",
      payment_status: "pending",
      // Not E2E-SEED-*: the mobile suite resets every row with that prefix.
      transaction_ref: `E2E-ADMIN-SEED-C5-${Date.now()}`,
    })}`

  await page.goto("/contributions")
  await expect(rows(page).first()).toBeVisible()

  for (const status of ["success", "failed", "pending"] as const) {
    await page.getByRole("button", { name: status, exact: true }).click()
    await expect(rows(page).first()).toBeVisible()
    // Status column is the fifth cell.
    const statuses = await rows(page).evaluateAll((trs) =>
      trs.map(
        (tr) => tr.querySelector("td:nth-child(5)")?.textContent.trim() ?? ""
      )
    )
    expect(statuses.length).toBeGreaterThan(0)
    for (const s of statuses) expect(s.toLowerCase()).toBe(status)
  }

  await page.getByRole("button", { name: "all", exact: true }).click()
  const lastYear = new Date().getFullYear() - 1
  await page.getByLabel("Year").selectOption(String(lastYear))
  await expect(rows(page).first()).toBeVisible()
  // Period column reads "<YYYY-MM> <year>".
  const periods = await rows(page).evaluateAll((trs) =>
    trs.map(
      (tr) => tr.querySelector("td:nth-child(3)")?.textContent.trim() ?? ""
    )
  )
  expect(periods.length).toBeGreaterThan(0)
  for (const p of periods) expect(p.endsWith(` ${lastYear}`)).toBe(true)
})

test("C6 Export Report downloads the member's rows as CSV", async ({
  page,
}) => {
  await page.goto("/contributions")
  await expect(rows(page).first()).toBeVisible()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Export Report" }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe("contributions.csv")
  const csv = readFileSync(await file.path(), "utf8")
  expect(csv.split("\n")[0]).toContain("Member No")
  expect(csv).toContain(`"${ACCOUNTS.member.name}"`)
})
