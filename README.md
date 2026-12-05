# TanStack Start + shadcn/ui

This is a template for a new TanStack Start project with React, TypeScript, and shadcn/ui.

## Adding components

To add components to your app, run the following command:

```bash
npx shadcn@latest add button
```

This will place the ui components in the `components` directory.

## Using components

To use the components in your app, import them as follows:

```tsx
import { Button } from "@/components/ui/button";
```

## Which API each build uses

| Where | `VITE_API_BASE_URL` | Set in |
| --- | --- | --- |
| Your computer (`pnpm dev`, `pnpm build`, `pnpm preview`) | `https://api-dev.domicoop.org` | `.env` (copy `.env.example`) |
| Vercel previews | `https://api-dev.domicoop.org` | Vercel, Preview |
| Vercel production (`main`) | `https://api.domicoop.org` | Vercel, Production |
| Playwright (`pnpm test:e2e`) | `http://localhost:3100` | `playwright.config.ts` |

Leave off `/v1`. `vite.config.ts` stops with an error if a production build
uses any other API, or if anything else uses the live one.

Sign-in on the dev API works only from `localhost:3000`, `localhost:3001` and
the `dev` branch preview. Other previews load but cannot sign in.
