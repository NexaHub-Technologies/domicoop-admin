import { TINY_PNG, api, apiLogin, stub } from "./support/api"
import { db, profileIdByEmail } from "./support/db"
import { ACCOUNTS } from "./support/env"
import {
  PRESIDENT_STATE,
  SECRETARY_STATE,
  expect,
  storedTokens,
  test,
} from "./support/fixtures"
import type { Page } from "@playwright/test"

test.describe.configure({ mode: "serial" })
test.use({ storageState: SECRETARY_STATE })

const TENURE = 6
const AMOUNT = 50_000
const PURPOSE = "E2E working capital for the shop"
const GUARANTORS = [1, 2, 3].map((n) => ({
  full_name: `E2E Guarantor ${n}`,
  bank_name: "Test Bank",
  bank_account: `012345678${n}`,
  phone: `0800000010${n}`,
  signature: TINY_PNG,
}))

let loanId = ""

async function loanRow(id: string) {
  const [row] = await db()<
    Array<{
      status: string
      disbursed_at: Date | null
      admin_notes: string | null
    }>
  >`SELECT status, disbursed_at, admin_notes FROM loans WHERE id = ${id}`
  return row
}

async function openLoans(page: Page) {
  await page.goto("/loans")
  await expect(page.getByTestId(/^loan-row-/).first()).toBeVisible()
}

async function openReview(page: Page, id: string) {
  await page
    .getByTestId(`loan-row-${id}`)
    .getByRole("button", { name: "Review" })
    .click()
  const dialog = page.getByRole("dialog", { name: /^Loan Application/ })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText("Part C — Officer sign-off")).toBeVisible()
  return dialog
}

async function insertLoan(status: "approved" | "pending"): Promise<string> {
  const memberId = await profileIdByEmail(ACCOUNTS.member.email)
  const [row] = await db()<Array<{ id: string }>>`
    INSERT INTO loans ${db()({
      member_id: memberId,
      amount_requested: 20_000,
      amount_approved: status === "approved" ? 20_000 : null,
      purpose: `E2E ${status} loan inserted by SQL`,
      type: "personal",
      status,
      tenure_months: 3,
      applicant_address: ACCOUNTS.member.address,
      applicant_bank_name: ACCOUNTS.member.bank_name,
      applicant_bank_account: ACCOUNTS.member.bank_account,
      applicant_phone: ACCOUNTS.member.phone,
      approved_at: status === "approved" ? new Date() : null,
    })}
    RETURNING id`
  return row.id
}

test("N1 a member's application shows Parts A and B with loadable signatures", async ({
  page,
}) => {
  const member = await apiLogin(ACCOUNTS.member.email)
  const applied = await api<{ id: string }>("/v1/loans/apply", {
    method: "POST",
    token: member.access_token,
    body: {
      amount: AMOUNT,
      purpose: PURPOSE,
      type: "business",
      tenure_months: TENURE,
      applicant_address: ACCOUNTS.member.address,
      applicant_bank_name: ACCOUNTS.member.bank_name,
      applicant_bank_account: ACCOUNTS.member.bank_account,
      applicant_phone: ACCOUNTS.member.phone,
      borrower_signature: TINY_PNG,
      guarantors: GUARANTORS,
    },
  })
  expect(applied.status, JSON.stringify(applied.body)).toBe(200)
  loanId = applied.body.id

  await openLoans(page)
  const dialog = await openReview(page, loanId)
  await expect(dialog.getByText("₦50,000").first()).toBeVisible()
  await expect(dialog.getByText(PURPOSE)).toBeVisible()
  await expect(
    dialog.getByText(ACCOUNTS.member.bank_name).first()
  ).toBeVisible()
  await expect(dialog.getByText("Part B — Guarantors (3/3)")).toBeVisible()
  for (const g of GUARANTORS) {
    await expect(dialog.getByText(g.full_name)).toBeVisible()
  }

  // Signature images are presigned Neon storage URLs: each must actually load.
  const images = dialog.getByRole("img", { name: /^Signature of / })
  await expect(images).toHaveCount(3)
  for (const img of await images.all()) {
    await expect
      .poll(() =>
        img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)
      )
      .toBeGreaterThan(0)
  }
})

test("N2 the loan is moved to under review", async ({ page }) => {
  await openLoans(page)
  const dialog = await openReview(page, loanId)
  await dialog.getByRole("button", { name: "Mark under review" }).click()
  await expect(page.getByText("Loan under review.")).toBeVisible()
  await expect
    .poll(async () => (await loanRow(loanId)).status)
    .toBe("under_review")
})

test("N3 the secretary signs and proposes terms", async ({ page }) => {
  await openLoans(page)
  const dialog = await openReview(page, loanId)
  await expect(dialog.getByLabel("Tenure (months)")).toHaveValue(String(TENURE))
  const rate = dialog.getByLabel("Interest Rate (%)")
  if ((await rate.inputValue()) === "") await rate.fill("5")
  await dialog.getByRole("button", { name: "Sign & propose terms" }).click()
  await expect(
    page.getByText("Signed. Awaiting the president's signature.")
  ).toBeVisible()

  await expect
    .poll(
      async () =>
        (await db()`SELECT 1 FROM loan_approvals WHERE loan_id = ${loanId}`)
          .length
    )
    .toBe(1)
})

test("N4 the secretary cannot sign twice", async ({ page }) => {
  await openLoans(page)
  const dialog = await openReview(page, loanId)
  await expect(
    dialog.getByRole("button", { name: "You have signed" })
  ).toBeDisabled()

  // The button is disabled, so prove the server refuses too, with the
  // secretary's own session.
  const { access } = await storedTokens(page)
  const res = await api<{ error: string; reason: string }>(
    `/v1/loans/${loanId}/sign`,
    {
      method: "POST",
      token: access!,
      // With terms, so the server gets past "the first signer sets the terms".
      body: {
        action: "approve",
        amount_approved: AMOUNT,
        interest_rate: 5,
        tenure_months: TENURE,
      },
    }
  )
  expect(res.status).toBe(409)
  expect(res.body.reason).toBe("already_signed")
  expect(res.body.error).toBe("The secretary has already signed this loan.")
})

test("N5 the president countersigns and the loan is approved", async ({
  browser,
  page,
}) => {
  const president = await browser.newContext({ storageState: PRESIDENT_STATE })
  const pp = await president.newPage()
  await openLoans(pp)
  const dialog = await openReview(pp, loanId)
  await dialog.getByRole("button", { name: "Countersign & approve" }).click()
  await expect(dialog).toBeHidden()
  await expect(pp.getByTestId(`loan-row-${loanId}`)).toContainText("approved")
  await president.close()

  await expect.poll(async () => (await loanRow(loanId)).status).toBe("approved")

  // One month of grace, then tenure - 1 installments.
  const [{ count }] = await db()<Array<{ count: number }>>`
    SELECT count(*)::int AS count FROM loan_installments WHERE loan_id = ${loanId}`
  expect(count).toBe(TENURE - 1)

  await openLoans(page)
  await page
    .getByTestId(`loan-row-${loanId}`)
    .getByRole("button", { name: "View" })
    .click()
  await expect(page.getByText(`Repayments (${TENURE - 1})`)).toBeVisible()
  await page.keyboard.press("Escape")

  const { access } = await storedTokens(page)
  const detail = await api<{ bond_url: string | null }>(`/v1/loans/${loanId}`, {
    token: access!,
  })
  expect(detail.status).toBe(200)
  expect(detail.body.bond_url).toBeTruthy()
  const pdf = await fetch(detail.body.bond_url!)
  expect(pdf.status).toBe(200)
  const head = Buffer.from(await pdf.arrayBuffer())
    .subarray(0, 5)
    .toString("latin1")
  expect(head).toBe("%PDF-")
})

test("N6 disbursement goes through the OTP prompt", async ({ page }) => {
  await stub("/__e2e/reset", "POST")
  await openLoans(page)
  const row = page.getByTestId(`loan-row-${loanId}`)
  await row.getByRole("button", { name: "Disburse" }).click()
  const otp = page.getByRole("dialog", { name: "Enter transfer OTP" })
  await expect(otp).toBeVisible()

  // 1. A wrong OTP shows an error.
  await otp.getByLabel("OTP").fill("000000")
  await otp.getByRole("button", { name: "Confirm transfer" }).click()
  await expect(page.getByText(/Invalid OTP/)).toBeVisible()

  // 2. Resend succeeds.
  await otp.getByRole("button", { name: "Resend code" }).click()
  await expect(page.getByText(/OTP has been resent|fresh OTP/)).toBeVisible()

  // 3. The right code disburses.
  await otp.getByLabel("OTP").fill("123456")
  await otp.getByRole("button", { name: "Confirm transfer" }).click()
  await expect(page.getByText("Loan disbursed successfully.")).toBeVisible()
  await expect(otp).toBeHidden()

  await expect
    .poll(async () => (await loanRow(loanId)).status)
    .toBe("disbursed")
  expect((await loanRow(loanId)).disbursed_at).not.toBeNull()

  const calls =
    await stub<Array<{ method: string; path: string }>>("/__e2e/calls")
  const paths = calls.filter((c) => c.method === "POST").map((c) => c.path)
  expect(paths).toContain("/transferrecipient")
  expect(paths).toContain("/transfer")
  expect(paths).toContain("/transfer/finalize_transfer")
})

test("N7 a rejected transfer marks the loan disbursement_failed", async ({
  page,
}) => {
  const id = await insertLoan("approved")
  await stub("/__e2e/fail-next-transfer", "POST")
  await openLoans(page)
  const row = page.getByTestId(`loan-row-${id}`)
  await row.getByRole("button", { name: "Disburse" }).click()
  await expect(
    page.getByText(/e2e: bank rejected|Disbursement failed/)
  ).toBeVisible()
  await expect(row).toContainText("disbursement failed")
  await expect(row.getByRole("button", { name: "Disburse" })).toBeVisible()
  await expect
    .poll(async () => (await loanRow(id)).status)
    .toBe("disbursement_failed")
})

test("N8 a pending loan is rejected with notes", async ({ page }) => {
  const id = await insertLoan("pending")
  const notes = `E2E rejected at ${Date.now()}`
  await openLoans(page)
  const dialog = await openReview(page, id)
  await dialog.getByLabel("Admin Notes").fill(notes)
  await dialog.getByRole("button", { name: "Reject", exact: true }).click()
  await expect(page.getByText("Loan rejected.")).toBeVisible()
  await expect(page.getByTestId(`loan-row-${id}`)).toContainText("rejected")
  await expect.poll(async () => (await loanRow(id)).status).toBe("rejected")
  expect((await loanRow(id)).admin_notes).toBe(notes)
})

test("N9 a signature that loses the race shows the other officer's", async ({
  page,
}) => {
  const id = await insertLoan("pending")
  await openLoans(page)
  const dialog = await openReview(page, id)
  await expect(dialog.getByText("Awaiting signature")).toHaveCount(2)
  const rate = dialog.getByLabel("Interest Rate (%)")
  if ((await rate.inputValue()) === "") await rate.fill("5")

  // A real race, made repeatable: hold the loan's row lock so the server stops
  // after reading "no signatures yet", record the president's signature, then
  // let go.
  const refused = page.waitForResponse((r) => r.url().endsWith(`/${id}/sign`))
  await db().begin(async (tx) => {
    const [{ pid }] = await tx<Array<{ pid: number }>>`
      SELECT pg_backend_pid() AS pid FROM loans WHERE id = ${id} FOR UPDATE`
    await dialog.getByRole("button", { name: "Sign & propose terms" }).click()
    await expect
      .poll(
        async () =>
          (
            await tx`SELECT 1 FROM pg_stat_activity
                      WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`
          ).length
      )
      .toBeGreaterThan(0)
    await tx`
      INSERT INTO loan_approvals
        (loan_id, officer_id, officer_role, action, amount_approved, interest_rate, tenure_months)
      SELECT ${id}, id, 'president', 'approve', 20000, 5, 3
        FROM admin_profiles WHERE email = ${ACCOUNTS.president.email}`
  })

  const res = await refused
  expect(res.status()).toBe(409)
  expect((await res.json()).reason).toBe("concurrent_signature")
  await expect(page.getByText(/The loan changed while you were/)).toBeVisible()
  // No reload: the open dialog now shows the president's signature.
  await expect(dialog.getByText("Awaiting signature")).toHaveCount(1)
  await expect(
    dialog.getByRole("button", { name: "Countersign & approve" })
  ).toBeVisible()
})
