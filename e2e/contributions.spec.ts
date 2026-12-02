import { readFileSync } from "node:fs"
import { api, apiLogin } from "./support/api"
import { db, profileIdByEmail } from "./support/db"
import { ACCOUNTS } from "./support/env"
import { SECRETARY_STATE, expect, test } from "./support/fixtures"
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
  const verified = await api<{
    verified: boolean
    contribution: { id: string }
  }>("/v1/contributions/verify", {
    method: "POST",
    token: member.access_token,
    body: { reference: `E2E-CHARGE-500000-${Date.now()}`, year, month },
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

async function setStatus(page: Page, id: string, next: "success" | "failed") {
  await page.goto("/contributions")
  const row = page.getByTestId(`contribution-row-${id}`)
  await row.getByRole("button", { name: "Review" }).click()
  const dialog = page.getByRole("dialog", { name: "Review contribution" })
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: next, exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`Contribution marked ${next}.`)).toBeVisible()
  await expect(row).toContainText(next)
  await expect.poll(() => contributionStatus(id)).toBe(next)
}

test("C3 a pending contribution is confirmed as success", async ({ page }) => {
  const id = await memberContributionId("pending", new Date().getFullYear())
  await setStatus(page, id, "success")
})

test("C4 a successful contribution is marked failed", async ({ page }) => {
  const id = await memberContributionId("success", new Date().getFullYear())
  await setStatus(page, id, "failed")
})

test("C5 the status and year filters show only matching rows", async ({
  page,
}) => {
  // C3 confirmed the only seeded pending row, so add another. C3 and C4 left
  // at least one success and one failed row.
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
