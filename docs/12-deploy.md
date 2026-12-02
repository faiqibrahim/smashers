# Deploying to Netlify

The app is hosted on **Netlify** — chosen for a free tier that permits
**commercial** use, first-class GitHub auto-deploy (production on merge to
`main`, a preview URL per PR), free custom domains + TLS, and serverless
functions for the future Google Sheets backend. (Vercel has slightly better
Next.js DX but its free Hobby tier is non-commercial only.)

Netlify runs the official Next.js runtime, so SSR, server components, API routes
and server actions all work — no static-export limitations.

## Repo configuration (already committed)

| File | Purpose |
|---|---|
| [`netlify.toml`](../netlify.toml) | Build command + Node version + the `@netlify/plugin-nextjs` runtime (auto-installed). |
| [`.nvmrc`](../.nvmrc) | Pins the **build** Node to 22 (Next 16 needs ≥ 20). Local dev: `nvm use`. CI uses the same file. |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | GitHub Actions CI: lint, typecheck, unit tests, build on every PR + push to `main`. |
| [`.github/dependabot.yml`](../.github/dependabot.yml) | Weekly dependency + Actions update PRs. |
| [`.env.example`](../.env.example) | Placeholder env vars for the future Firebase / Sheets backend. |

Nothing else is needed — Netlify auto-detects Next.js.

## First-time connect (one-time, ~3 min, in the Netlify UI)

1. Sign in to Netlify with GitHub.
2. **Add new site → Import an existing project →** pick the `smashers` repo.
3. Netlify reads `netlify.toml`, so the build command (`npm run build`) and
   plugin are prefilled. Confirm the **production branch is `main`** and deploy.
4. You get a live `https://<random-name>.netlify.app` URL to share immediately.
   Rename it under **Site configuration → Site details** if you want a nicer slug.

After this, every push to `main` deploys to production and every PR gets its own
**Deploy Preview** URL automatically. GitHub Actions CI runs alongside as a
separate PR check; Netlify's own build also runs the unit tests first
(`npm test && npm run build`), so a red test can never ship to production.

## Custom domain

1. **Domain management → Add a domain** → enter your domain.
2. Either:
   - **Easiest:** point your registrar's nameservers at Netlify DNS, or
   - **Keep your DNS:** add the records Netlify shows (an `A`/`ALIAS` for the
     apex and a `CNAME` for `www`).
3. TLS (Let's Encrypt) is provisioned automatically once DNS resolves.

## Environment variables (when the backend lands)

Set these under **Site configuration → Environment variables** (mirror them in
`.env.local` for local dev — gitignored). See [`.env.example`](../.env.example).

- **Firebase** — the `NEXT_PUBLIC_FIREBASE_*` config is public by design (it ships
  to the browser); safe to set as normal env vars.
- **Google Sheets** — `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` and friends are
  **secrets**: keep them server-only (no `NEXT_PUBLIC_` prefix). They are read by
  a Next.js API route / server action that proxies the sheet — which is exactly
  where the `restAdapter` will attach to our data seam (see
  [10-port-plan.md](./10-port-plan.md) Phase 7). Never commit the key.

## Notes / gotchas

- **Free tier is for commercial use** — unlike Vercel Hobby. Limits (bandwidth /
  build minutes) are generous for a single low-traffic site; revisit if traffic
  grows.
- The build must stay green (`npm run build`) — Netlify fails the deploy
  otherwise, which also blocks the PR preview. Keep `test` + `typecheck` green
  too (CLAUDE.md).
- Node is pinned to 22 on the host and in CI; use the same locally (`nvm use`). If a build ever behaves differently from local, suspect the
  Node gap first.
