import { defineConfig, loadEnv } from "vite"
import { devtools } from "@tanstack/devtools-vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import viteTsConfigPaths from "vite-tsconfig-paths"
import tailwindcss from "@tailwindcss/vite"
import { nitro } from "nitro/vite"
import { assertApiHost } from "./src/lib/api-host-guard"

const config = defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_")
  assertApiHost(process.env.VERCEL_ENV, env.VITE_API_BASE_URL)

  return {
    plugins: [
      devtools(),
      nitro(),
      // this is the plugin that enables path aliases
      viteTsConfigPaths({
        projects: ["./tsconfig.json"],
      }),
      tailwindcss(),
      tanstackStart({
        // Disable SSR — render as a client-side SPA.
        // The server only prerenders the root shell; all routes render on the client.
        spa: {
          enabled: true,
        },
      }),
      viteReact(),
    ],
  }
})

export default config
