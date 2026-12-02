//  @ts-check

import { tanstackConfig } from "@tanstack/eslint-config"

export default [
  // Build and test output, not source.
  {
    ignores: [
      ".output/**",
      ".vercel/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  ...tanstackConfig,
]
