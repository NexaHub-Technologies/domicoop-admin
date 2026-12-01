import { api, apiLogin } from "./support/api"
import { db, profileIdByEmail } from "./support/db"
import { ACCOUNTS } from "./support/env"
import { SECRETARY_STATE, expect, test } from "./support/fixtures"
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

async function editMember(
  page: Page,
  data: { status?: string; memberNo?: string }
) {
  const name = ACCOUNTS.member.name
  await page.getByRole("button", { name: `Edit ${name}` }).click()
  const dialog = page.getByRole("dialog", { name: `Edit ${name}` })
  await expect(dialog).toBeVisible()
  if (data.status) await dialog.getByLabel("Status").selectOption(data.status)
  if (data.memberNo) await dialog.getByLabel("Member No").fill(data.memberNo)
  await dialog.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Member updated.")).toBeVisible()
  await expect(dialog).toBeHidden()
}

test("P1 a pending applicant is approved", async ({ page }) => {
  const id = await profileIdByEmail(ACCOUNTS.pending.email)
  await openMembers(page)
  const row = page.getByTestId(`member-row-${id}`)
  await expect(row).toContainText("pending")
  await row.getByRole("button", { name: "Approve member" }).click()
  await expect(page.getByText(/Member approved/)).toBeVisible()
  await expect(row).toContainText("active")
  await expect
    .poll(async () => (await profile(ACCOUNTS.pending.email)).status)
    .toBe("active")

  await page.getByRole("button", { name: "Pending", exact: true }).click()
  await expect(page.getByTestId(`member-row-${id}`)).toHaveCount(0)
})

test("P2 an admin sets a member number", async ({ page }) => {
  const memberNo = `E2E-${Date.now()}`
  const id = await profileIdByEmail(ACCOUNTS.member.email)
  await openMembers(page)
  await editMember(page, { memberNo })

  await expect(page.getByTestId(`member-row-${id}`)).toContainText(memberNo)
  await expect
    .poll(async () => (await profile(ACCOUNTS.member.email)).member_no)
    .toBe(memberNo)

  await page.getByRole("link", { name: `View ${ACCOUNTS.member.name}` }).click()
  await expect(page).toHaveURL(new RegExp(`/members/${id}$`))
  await expect(page.getByText(memberNo)).toBeVisible()
})

test("P3 a suspended member cannot contribute until reactivated", async ({
  page,
}) => {
  const now = new Date()
  const body = {
    amount: 5000,
    year: now.getFullYear(),
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
  }
  await openMembers(page)
  await editMember(page, { status: "suspended" })
  await expect
    .poll(async () => (await profile(ACCOUNTS.member.email)).status)
    .toBe("suspended")

  const member = await apiLogin(ACCOUNTS.member.email)
  const blocked = await api("/v1/contributions", {
    method: "POST",
    token: member.access_token,
    body,
  })
  expect(blocked.status).toBe(403)

  await editMember(page, { status: "active" })
  await expect
    .poll(async () => (await profile(ACCOUNTS.member.email)).status)
    .toBe("active")

  const allowed = await api("/v1/contributions", {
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
