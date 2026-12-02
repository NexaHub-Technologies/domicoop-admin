import { describe, expect, it } from "vitest"
import { assertApiHost } from "./api-host-guard"

const PROD = "https://api.domicoop.org"
const DEV = "https://api-dev.domicoop.org"

describe("assertApiHost", () => {
  it.each([
    ["production", PROD],
    ["production", `${PROD}/`],
    ["production", "HTTPS://API.DOMICOOP.ORG"],
    ["preview", DEV],
    ["development", DEV],
    [undefined, DEV],
    // The Playwright suite's address.
    [undefined, "http://localhost:3100"],
    [undefined, undefined],
  ])("allows VERCEL_ENV=%s with %s", (vercelEnv, url) => {
    expect(() => assertApiHost(vercelEnv, url)).not.toThrow()
  })

  it.each([
    ["production", DEV],
    ["production", undefined],
    ["production", "not a url"],
    ["production", "https://api.domicoop.org.evil.example"],
  ])("stops VERCEL_ENV=%s with %s", (vercelEnv, url) => {
    expect(() => assertApiHost(vercelEnv, url)).toThrow(
      "Production builds must use"
    )
  })

  it.each([
    ["preview", PROD],
    ["preview", `${PROD}/`],
    ["development", PROD],
    [undefined, PROD],
    [undefined, "http://API.domicoop.org:443/v1"],
    [undefined, "https://api.domicoop.org./"],
  ])("keeps VERCEL_ENV=%s off the live API (%s)", (vercelEnv, url) => {
    expect(() => assertApiHost(vercelEnv, url)).toThrow(
      "Only production builds may use the live API"
    )
  })
})
