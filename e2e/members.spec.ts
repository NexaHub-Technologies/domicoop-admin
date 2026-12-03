import { api, apiLogin } from "./support/api"
import { db, profileIdByEmail } from "./support/db"
import { ACCOUNTS } from "./support/env"
import {
  PAYER_STATE,
  SECRETARY_STATE,
  enterPassword,
  expect,
  storedTokens,
  test,
} from "./support/fixtures"
import type { Page } from "@playwright/test"

test.use({ storageState: SECRETARY_STATE })

async function profile(email: string) {
  const [row] = await db()<
    Array<{
      id: string
      status: string
      member_no: string | null
      phone: string
      address: string
    }>
  >`SELECT id, status, member_no, phone, address FROM profiles WHERE email = ${email}`
  return row
}

async function openMembers(page: Page) {
  await page.goto("/members")
  await expect(page.getByTestId(/^member-row-/).first()).toBeVisible()
}

async function editMember(page: Page, data: { status: string }) {
  const name = ACCOUNTS.member.name
  await page.getByRole("button", { name: `Edit ${name}` }).click()
  const dialog = page.getByRole("dialog", { name: `Edit ${name}` })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel("Status").selectOption(data.status)
  await dialog.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Member updated.")).toBeVisible()
  await expect(dialog).toBeHidden()
}

test("P1 an applicant is approved only after the fee is paid or waived by two people", async ({
  browser,
  page,
}) => {
  const id = await profileIdByEmail(ACCOUNTS.pending.email)
  await openMembers(page)
  const row = page.getByTestId(`member-row-${id}`)
  await expect(row).toContainText("pending")

  // 1. No fee: refused, and still pending.
  await row.getByRole("button", { name: "Approve member" }).click()
  await expect(
    page.getByText(/registration fee has not been paid/)
  ).toBeVisible()
  expect((await profile(ACCOUNTS.pending.email)).status).toBe("pending")

  // 2. One admin asks to waive it, from the member's page.
  const payer = await browser.newContext({ storageState: PAYER_STATE })
  const asker = await payer.newPage()
  await asker.goto(`/members/${id}`)
  await asker.getByRole("link", { name: "Ask to waive the fee" }).click()
  const form = asker.getByRole("dialog", { name: "New request" })
  await expect(form.getByLabel(/^Member/)).toHaveValue(id)
  await form.getByLabel("Why?").fill("E2E: agreed at the meeting")
  await form.getByRole("button", { name: "Send request" }).click()
  await expect(asker.getByText(/Request sent/)).toBeVisible()

  // 3. They cannot agree to their own request.
  const [request] = await db()<Array<{ id: string }>>`
    SELECT id FROM money_requests WHERE member_id = ${id} AND status = 'pending'`
  await expect(asker.getByTestId(`request-${request.id}`)).toContainText(
    "someone else must decide"
  )
  await payer.close()

  // 4. An officer agrees, with the password.
  await page.goto("/money?tab=requests")
  await page
    .getByTestId(`request-${request.id}`)
    .getByRole("button", { name: "Agree" })
    .click()
  await enterPassword(page)
  await expect(page.getByText("Agreed.")).toBeVisible()

  // 5. Now they can be approved, and the server gives the number.
  await openMembers(page)
  await page
    .getByTestId(`member-row-${id}`)
    .getByRole("button", { name: "Approve member" })
    .click()
  await expect(page.getByText(/Member approved/)).toBeVisible()
  await expect(page.getByTestId(`member-row-${id}`)).toContainText("active")
  const approved = await profile(ACCOUNTS.pending.email)
  expect(approved.status).toBe("active")
  expect(approved.member_no).toBeTruthy()

  await page.getByRole("button", { name: "Pending", exact: true }).click()
  await expect(page.getByTestId(`member-row-${id}`)).toHaveCount(0)
})

test("P2 an admin cannot change a member number", async ({ page }) => {
  const id = await profileIdByEmail(ACCOUNTS.member.email)
  const name = ACCOUNTS.member.name
  await openMembers(page)
  await page.getByRole("button", { name: `Edit ${name}` }).click()
  const dialog = page.getByRole("dialog", { name: `Edit ${name}` })
  await expect(dialog).toContainText(ACCOUNTS.member.member_no)
  await expect(dialog.getByRole("textbox")).toHaveCount(0)

  const { access } = await storedTokens(page)
  await api(`/v1/members/${id}`, {
    method: "PATCH",
    token: access!,
    body: { member_no: "E2E-HACKED" },
  })
  expect((await profile(ACCOUNTS.member.email)).member_no).toBe(
    ACCOUNTS.member.member_no
  )
})

test("P3 a suspended member cannot contribute until reactivated", async ({
  page,
}) => {
  const now = new Date()
  const body = {
    purpose: "contribution",
    amount: 5000,
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
  }
  await openMembers(page)
  await editMember(page, { status: "suspended" })
  await expect
    .poll(async () => (await profile(ACCOUNTS.member.email)).status)
    .toBe("suspended")

  const member = await apiLogin(ACCOUNTS.member.email)
  const blocked = await api("/v1/payments/intents", {
    method: "POST",
    token: member.access_token,
    body,
  })
  expect(blocked.status).toBe(403)

  await editMember(page, { status: "active" })
  await expect
    .poll(async () => (await profile(ACCOUNTS.member.email)).status)
    .toBe("active")

  const allowed = await api("/v1/payments/intents", {
    method: "POST",
    token: member.access_token,
    body,
  })
  expect(allowed.status, JSON.stringify(allowed.body)).toBe(200)
})

test("P4 a member's own profile edit shows on the admin detail page", async ({
  page,
}) => {
  const stamp = Date.now()
  const phone = `0809${String(stamp).slice(-7)}`
  const address = `${stamp % 1000} Updated Road, Testville`
  const member = await apiLogin(ACCOUNTS.member.email)
  const res = await api("/v1/members/me", {
    method: "PATCH",
    token: member.access_token,
    body: { phone, address },
  })
  expect(res.status, JSON.stringify(res.body)).toBe(200)

  const id = await profileIdByEmail(ACCOUNTS.member.email)
  await page.goto(`/members/${id}`)
  await page.reload()
  await expect(page.getByText(phone)).toBeVisible()
  await expect(page.getByText(address)).toBeVisible()
})
