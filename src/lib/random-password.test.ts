import { describe, expect, it } from "vitest"
import { randomPassword } from "./random-password"

describe("randomPassword", () => {
  it("is 32 letters, numbers, - and _", () => {
    for (let i = 0; i < 100; i++) {
      expect(randomPassword()).toMatch(/^[A-Za-z0-9_-]{32}$/)
    }
  })

  it("is different every time", () => {
    const made = new Set(Array.from({ length: 1000 }, () => randomPassword()))
    expect(made.size).toBe(1000)
  })
})
