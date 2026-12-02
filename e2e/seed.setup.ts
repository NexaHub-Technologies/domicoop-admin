import { execFileSync } from "node:child_process"
import { mkdirSync } from "node:fs"
import { expect, test as setup } from "@playwright/test"
import { api, apiLogin, stub } from "./support/api"
import { clearAuthRateLimits, closeDb, db } from "./support/db"
import {
  ACCOUNTS,
  AUTH_DIR,
  SERVER_DIR,
  e2ePassword,
  serverE2eEnv,
} from "./support/env"
import {
  PAYER_STATE,
  PRESIDENT_STATE,
  SECRETARY_STATE,
  signInThroughUi,
} from "./support/fixtures"

setup.describe.configure({ mode: "serial" })

const ADMINS = [
  ACCOUNTS.secretary,
  ACCOUNTS.president,
  ACCOUNTS.payer,
  ACCOUNTS.reset,
]

async function ensureAdmins() {
  const sql = db()
  for (const admin of ADMINS) {
    const row = (
      await sql`SELECT id FROM admin_profiles WHERE email = ${admin.email}`
    ).at(0)
    if (row) continue
    execFileSync(
      "bun",
      [
        "--env-file=.env",
        "--env-file=.env.e2e",
        "scripts/create-admin.ts",
        admin.email,
        e2ePassword(),
        admin.name,
      ],
      { cwd: SERVER_DIR, stdio: "inherit" }
    )
  }
}

async function ensureMembers() {
  const sql = db()
  const missing = []
  for (const m of [ACCOUNTS.member, ACCOUNTS.pending]) {
    const row = (
      await sql`SELECT id FROM profiles WHERE email = ${m.email}`
    ).at(0)
    if (!row) missing.push(m)
  }
  if (missing.length === 0) return

  const { access_token } = await apiLogin(ACCOUNTS.secretary.email)
  for (const m of missing) {
    const created = await api<{ id: string }>("/v1/members", {
      method: "POST",
      token: access_token,
      body: {
        email: m.email,
        password: e2ePassword(),
        full_name: m.name,
        phone: m.phone,
        address: m.address,
      },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(200)
    if (m.email === ACCOUNTS.member.email) {
      await sql`
        UPDATE profiles SET registration_fee_waived_at = now() WHERE id = ${created.body.id}`
      const approved = await api(`/v1/members/${created.body.id}/approve`, {
        method: "POST",
        token: access_token,
      })
      expect(approved.status).toBe(200)
    }
  }
}

async function resetState() {
  const sql = db()
  const year = new Date().getFullYear()
  const m = ACCOUNTS.member
  const p = ACCOUNTS.pending

  await sql.begin(async (tx) => {
    // Money records are never deleted in normal use. This owner-only switch
    // lets the suite clean up after itself, and lasts for this transaction.
    await tx`SET LOCAL domicoop.maintenance = 'on'`

    // Offices: only the two e2e officers hold one, given long enough ago to
    // sign. The payer is a super admin.
    await tx`UPDATE admin_profiles SET officer_role = NULL WHERE officer_role IS NOT NULL`
    await tx`UPDATE admin_profiles SET officer_role = 'secretary' WHERE email = ${ACCOUNTS.secretary.email}`
    await tx`UPDATE admin_profiles SET officer_role = 'president' WHERE email = ${ACCOUNTS.president.email}`

    await tx`
      UPDATE admin_profiles SET office_assigned_at = now() - interval '7 days'
       WHERE officer_role IS NOT NULL`
    await tx`
      UPDATE admin_profiles SET is_super_admin = (email = ${ACCOUNTS.payer.email})
       WHERE email LIKE 'e2e-%@example.com'`
    await tx`DELETE FROM money_settings`
    await tx`INSERT INTO money_settings DEFAULT VALUES`

    const members = await tx<Array<{ id: string; email: string }>>`
      SELECT id, email FROM profiles WHERE email IN (${m.email}, ${p.email})`
    const ids = members.map((r) => r.id)
    const memberId = members.find((r) => r.email === m.email)!.id

    // Everything these two members' money touched, children first.
    const refs = (
      await tx<Array<{ ref: string }>>`
        SELECT reference AS ref FROM payment_intents WHERE member_id = ANY(${ids}::uuid[])
        UNION
        SELECT paystack_ref FROM transactions
         WHERE member_id = ANY(${ids}::uuid[]) AND paystack_ref IS NOT NULL`
    ).map((r) => r.ref)
    const entries = (
      await tx<Array<{ id: string }>>`
        SELECT DISTINCT e.id
          FROM ledger_entries e
          JOIN ledger_lines l ON l.entry_id = e.id
          JOIN ledger_accounts a ON a.id = l.account_id
          LEFT JOIN loans o ON o.id = a.loan_id
         WHERE a.member_id = ANY(${ids}::uuid[]) OR o.member_id = ANY(${ids}::uuid[])
            OR e.details->>'reference' = ANY(${refs}::text[])`
    ).map((r) => r.id)
    await tx`DELETE FROM ledger_lines WHERE entry_id = ANY(${entries}::uuid[])`
    await tx`DELETE FROM ledger_entries WHERE id = ANY(${entries}::uuid[])`
    await tx`
      DELETE FROM ledger_accounts
       WHERE member_id = ANY(${ids}::uuid[])
          OR loan_id IN (SELECT id FROM loans WHERE member_id = ANY(${ids}::uuid[]))`
    await tx`DELETE FROM payment_cases WHERE member_id = ANY(${ids}::uuid[]) OR reference = ANY(${refs}::text[])`
    await tx`DELETE FROM payouts WHERE member_id = ANY(${ids}::uuid[])`
    await tx`DELETE FROM bank_account_changes WHERE member_id = ANY(${ids}::uuid[])`
    await tx`DELETE FROM transactions WHERE member_id = ANY(${ids}::uuid[])`
    await tx`DELETE FROM payment_intents WHERE member_id = ANY(${ids}::uuid[])`
    // Loans cascade to guarantors, installments and approvals.
    await tx`DELETE FROM loans WHERE member_id = ANY(${ids}::uuid[])`
    await tx`DELETE FROM contributions WHERE member_id = ANY(${ids}::uuid[])`
    await tx`DELETE FROM money_requests WHERE member_id = ANY(${ids}::uuid[])`

    // created_at = now() keeps both on the first page of /members, which the
    // portal searches client-side.
    await tx`
      UPDATE profiles SET
        full_name = ${m.name}, phone = ${m.phone}, address = ${m.address},
        bank_name = ${m.bank_name}, bank_account = ${m.bank_account}, bank_code = ${m.bank_code},
        member_no = ${m.member_no}, status = 'active',
        created_at = now(), updated_at = now()
      WHERE id = ${memberId}`
    await tx`
      UPDATE profiles SET
        full_name = ${p.name}, phone = ${p.phone}, address = ${p.address},
        member_no = NULL, status = 'pending',
        registration_fee_paid = false, registration_fee_waived_at = NULL,
        created_at = now(), updated_at = now()
      WHERE email = ${p.email}`

    // 3 success (one last year, so the year filter has something to drop)
    // and 1 pending. Success rows carry the allocation of a ₦5,000 payment.
    const rows = [
      { year: year - 1, month: `${year - 1}-12`, status: "success" },
      { year, month: `${year}-01`, status: "success" },
      { year, month: `${year}-02`, status: "success" },
      { year, month: `${year}-03`, status: "pending" },
    ]
    for (const r of rows) {
      const success = r.status === "success"
      await tx`
        INSERT INTO contributions ${tx({
          member_id: memberId,
          amount: 5000,
          month: r.month,
          year: r.year,
          member_no: m.member_no,
          member_email: m.email,
          payment_method: "card",
          payment_status: r.status,
          // Not E2E-SEED-*: the mobile suite resets every row with that prefix.
          transaction_ref: `E2E-ADMIN-SEED-${r.month}`,
          shares: success ? 4000 : null,
          social: success ? 1000 : null,
          savings: success ? 0 : null,
          deposit: success ? 0 : null,
        })}`
    }

    // Never push to a real person's phone from a test run.
    await tx`
      DELETE FROM notification_devices
       WHERE member_id IN (SELECT id FROM profiles WHERE email IS NULL OR email NOT LIKE 'e2e-%@example.com')`
    await tx`
      UPDATE profiles SET expo_push_token = NULL
       WHERE expo_push_token IS NOT NULL
         AND (email IS NULL OR email NOT LIKE 'e2e-%@example.com')`

    await tx`DELETE FROM rate_limits WHERE key LIKE 'auth:%'`
  })
}

setup("seed the e2e branch", async () => {
  setup.setTimeout(180_000)
  serverE2eEnv()
  await stub("/__e2e/reset", "POST")
  await ensureAdmins()
  await ensureMembers()
  await resetState()
})

setup("save officer sessions", async ({ browser }) => {
  mkdirSync(AUTH_DIR, { recursive: true })
  for (const [account, file] of [
    [ACCOUNTS.secretary, SECRETARY_STATE],
    [ACCOUNTS.president, PRESIDENT_STATE],
    [ACCOUNTS.payer, PAYER_STATE],
  ] as const) {
    await clearAuthRateLimits()
    const context = await browser.newContext()
    const page = await context.newPage()
    // Warm the dev server first: Vite's first-visit dependency optimisation
    // can reload the page mid-login and drop the admin-profile lookup.
    await page.goto("/login")
    await page.waitForLoadState("networkidle")
    await signInThroughUi(page, account.email, e2ePassword())
    await expect(page).toHaveURL(/\/dashboard$/)
    // The office is cached at sign-in and gates the Sign button.
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("domicoop_auth") ?? "{}")
    )
    expect(stored.user?.officer_role ?? null).toBe(
      account === ACCOUNTS.secretary
        ? "secretary"
        : account === ACCOUNTS.president
          ? "president"
          : null
    )
    await context.storageState({ path: file })
    await context.close()
  }
})

setup.afterAll(async () => {
  await closeDb()
})
