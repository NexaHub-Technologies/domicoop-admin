import { formatNaira } from "../src/lib/money"
import { api } from "./support/api"
import { SECRETARY_STATE, expect, storedTokens, test } from "./support/fixtures"
import type { ReportSummary } from "../src/lib/types/reports"

test.use({ storageState: SECRETARY_STATE })

test("D1 the dashboard splits the money received this year by type", async ({
  page,
}) => {
  await page.goto("/dashboard")
  const section = page.getByTestId("money-received")
  await expect(section).toBeVisible()

  const { access } = await storedTokens(page)
  const res = await api<ReportSummary>("/v1/reports/summary", {
    token: access!,
  })
  expect(res.status, JSON.stringify(res.body)).toBe(200)
  const { year, transactions: t } = res.body

  await expect(section).toContainText(`Money received in ${year}`)
  for (const [label, amount] of [
    ["Contributions", t.contributions],
    ["Loan repayments", t.loan_repayments],
    ["Registration fees", t.registration_fees],
    ["Total", t.total_revenue],
  ] as const) {
    // A missing field would show as ₦0.00, so check it is really there.
    expect(typeof amount, label).toBe("number")
    const row = section.getByText(label, { exact: true }).locator("xpath=..")
    await expect(row.getByRole("definition")).toHaveText(formatNaira(amount))
  }
  expect(t.contributions + t.loan_repayments + t.registration_fees).toBeCloseTo(
    t.total_revenue,
    2
  )
})
