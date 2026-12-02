// Paystack stand-in for the e2e suite. Node built-ins only.
//
// The API server's client (../domicoop-server/src/lib/paystack.ts) reads
// PAYSTACK_BASE_URL, so pointing it here answers transfers and charge
// verification locally. Transfer paths never reach Paystack, so no real
// transfer is ever attempted. Anything not handled here is proxied unchanged
// to https://api.paystack.co (test mode).

import { createServer } from "node:http"

const PORT = Number(process.env.PAYSTACK_STUB_PORT ?? 3199)
const UPSTREAM = "https://api.paystack.co"
const GOOD_OTP = "123456"

/** @type {Array<{ method: string, path: string, body: unknown, at: string }>} */
let calls = []
let failNextTransfer = false
let transferSeq = 0
/** reference -> { status, transfer_code, amount, reference } */
const transfers = new Map()
/** reference -> a successful payment, made by POST /__e2e/charge */
const charges = new Map()

const ok = (message, data) => ({ status: true, message, data })
const fail = (message) => ({ status: false, message })

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString("utf8")
  if (!raw) return { raw, json: undefined }
  try {
    return { raw, json: JSON.parse(raw) }
  } catch {
    return { raw, json: undefined }
  }
}

async function proxy(req, res, raw) {
  const headers = { ...req.headers }
  delete headers.host
  delete headers["content-length"]
  try {
    const upstream = await fetch(`${UPSTREAM}${req.url}`, {
      method: req.method,
      headers,
      body:
        raw && req.method !== "GET" && req.method !== "HEAD" ? raw : undefined,
    })
    const text = await upstream.text()
    res.writeHead(upstream.status, {
      "content-type":
        upstream.headers.get("content-type") ?? "application/json",
    })
    res.end(text)
  } catch (err) {
    send(res, 502, fail(`e2e stub: upstream unreachable (${err.message})`))
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`)
  const path = url.pathname
  const { raw, json: body } = await readBody(req)
  const method = req.method ?? "GET"

  // --- control endpoints (not logged) ---
  if (path === "/__e2e/calls" && method === "GET") return send(res, 200, calls)
  if (path === "/__e2e/reset" && method === "POST") {
    calls = []
    failNextTransfer = false
    return send(res, 200, { ok: true })
  }
  if (path === "/__e2e/fail-next-transfer" && method === "POST") {
    failNextTransfer = true
    return send(res, 200, { ok: true })
  }
  if (path === "/__e2e/charge" && method === "POST") {
    const now = new Date().toISOString()
    charges.set(body.reference, {
      id: Date.now(),
      reference: body.reference,
      status: "success",
      amount: body.amount,
      // Paystack's fee on a local card, close enough.
      fees: Math.round(body.amount * 0.015),
      currency: "NGN",
      channel: "card",
      gateway_response: "Approved",
      paid_at: now,
      created_at: now,
      customer: { email: body.email },
    })
    return send(res, 200, { ok: true })
  }
  if (path === "/__e2e/health") return send(res, 200, { ok: true })

  calls.push({ method, path, body: body ?? null, at: new Date().toISOString() })

  // GET /transaction/verify/E2E-CHARGE-<kobo>-<suffix>
  const charge = /^\/transaction\/verify\/(E2E-CHARGE-(\d+)-[^/]+)$/.exec(path)
  if (charge && method === "GET") {
    const reference = decodeURIComponent(charge[1])
    const now = new Date().toISOString()
    return send(
      res,
      200,
      ok("Verification successful", {
        id: Date.now(),
        reference,
        status: "success",
        amount: Number(charge[2]),
        currency: "NGN",
        channel: "card",
        gateway_response: "Approved",
        paid_at: now,
        paidAt: now,
        created_at: now,
        createdAt: now,
      })
    )
  }

  // A payment made here, or the server's own reference nobody has paid yet.
  const paid = /^\/transaction\/verify\/([^/]+)$/.exec(path)
  if (paid && method === "GET") {
    const reference = decodeURIComponent(paid[1])
    const found = charges.get(reference)
    if (found) return send(res, 200, ok("Verification successful", found))
    if (/^d[a-z]-[0-9a-f]{32}$/.test(reference)) {
      return send(res, 404, fail("Transaction reference not found."))
    }
  }

  // What the daily check reads.
  if (path === "/transaction" && method === "GET") {
    return send(res, 200, {
      ...ok("Transactions retrieved", [...charges.values()]),
      meta: { pageCount: 1 },
    })
  }
  if (path === "/settlement" && method === "GET") {
    return send(res, 200, {
      ...ok("Settlements retrieved", []),
      meta: { pageCount: 1 },
    })
  }
  if (path === "/transfer" && method === "GET") {
    return send(res, 200, {
      ...ok("Transfers retrieved", [...transfers.values()]),
      meta: { pageCount: 1 },
    })
  }
  if (path === "/balance" && method === "GET") {
    return send(
      res,
      200,
      ok("Balances retrieved", [{ currency: "NGN", balance: 1_000_000_000 }])
    )
  }

  if (path === "/bank/resolve" && method === "GET") {
    return send(
      res,
      200,
      ok("Account number resolved", {
        account_name: "E2E MEMBER",
        account_number: url.searchParams.get("account_number"),
      })
    )
  }

  if (path === "/transferrecipient" && method === "POST") {
    return send(
      res,
      200,
      ok("Transfer recipient created", { recipient_code: "RCP_e2e" })
    )
  }

  if (path === "/transfer" && method === "POST") {
    if (failNextTransfer) {
      failNextTransfer = false
      return send(res, 400, fail("e2e: bank rejected"))
    }
    transferSeq += 1
    const transfer = {
      status: "otp",
      transfer_code: `TRF_e2e_${transferSeq}`,
      reference: body?.reference,
      amount: body?.amount,
      currency: "NGN",
      fee_charged: 5000,
    }
    transfers.set(transfer.reference, transfer)
    return send(
      res,
      200,
      ok("Transfer requires OTP to continue", { ...transfer })
    )
  }

  if (path === "/transfer/finalize_transfer" && method === "POST") {
    if (body?.otp !== GOOD_OTP) return send(res, 400, fail("Invalid OTP"))
    const t = [...transfers.values()].find(
      (x) => x.transfer_code === body?.transfer_code
    )
    if (!t) return send(res, 404, fail("Transfer not found"))
    t.status = "success"
    return send(res, 200, ok("Transfer has been queued", { ...t }))
  }

  if (path === "/transfer/resend_otp" && method === "POST") {
    return send(res, 200, ok("OTP has been resent", {}))
  }

  const verify = /^\/transfer\/verify\/(.+)$/.exec(path)
  if (verify && method === "GET") {
    const t = transfers.get(decodeURIComponent(verify[1]))
    if (!t) return send(res, 404, fail("Transfer not found"))
    return send(res, 200, ok("Transfer retrieved", { ...t }))
  }

  return proxy(req, res, raw)
})

server.listen(PORT, () => {
  console.log(`[paystack-stub] listening on http://localhost:${PORT}`)
})
