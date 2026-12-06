# 10IS

Tennis app by Hevini Sporting. React + Vite client (`client/src`), Express + Drizzle server (`server/`),
shared types and schema in `shared/`. README.md has the full stack and scripts.

## Commands
- `npm run dev`: app on http://localhost:5000 (PGlite in `.data/pglite` when DATABASE_URL is unset)
- `npm run check`: TypeScript, about 5 s. Must pass before you say you're done.
- `npm test`: vitest, about 30 s, in-memory PGlite, no network. One file: `npx vitest run tests/<name>.test.ts`
- `npm run build`: production bundle in `dist/`
- `npx tsx script/render-email-previews.ts`: every email as HTML in `.data/email-previews/`

## The database: read before touching `shared/schema.ts`
- Production runs `drizzle-kit push --force` on every deploy. It DROPS any table or column that isn't in
  `shared/schema.ts`. Never rename or remove a column in one step. Add the new one, migrate the data, and remove
  the old one in a later deploy.
- `user_sessions` belongs to connect-pg-simple and is excluded in `drizzle.config.ts`. Never add it to the schema.
- A new UNIQUE column on a table that already has rows makes the deploy stop. Use a unique index instead (see d11ae4a).
- After any schema change: `npm run db:generate` (local PGlite and tests build from `migrations/`), then `npm test`.
- What a deploy would drop: `railway run --service ai-racket-tech --environment production npm run predeploy:check`
  (read-only). Never run any other `railway` command against production without asking me.

## Email: never contact real people
- Test sends go only to contact@hevini.com, and only when RESEND_API_KEY is set.
- Every sender path keeps its dry-run default, ledger dedupe key and Resend idempotency key (`server/email/ledger.ts`).
- Marketing needs `email_marketing` opt-in, re-checked right before send, and COMPANY_POSTAL_ADDRESS (CAN-SPAM).
  Welcome and transactional emails are never blocked by a marketing opt-out.

## Payments
- Stripe test keys (`sk_test_…`) only outside production. The webhook in `server/routes/billing.ts` must verify the
  signature (`constructEvent`) and be safe to receive twice.

## Shared status log: two Claude accounts work on this repo
- Before starting, read `docs/status.md` to see what other sessions changed, left half-done or planned next.
- Before you finish, add an entry at the top of its Log and update "Now". Commit it with your work (or on its own
  branch if you made no code change). Never put secrets, customer emails or personal data in it.

## Working style
- Do at least three review passes on user-facing changes, and click through at phone width in the browser
  preview (`10is-dev` in `.claude/launch.json`).
- Never read or print `.env`. `.env.example` lists every key.
