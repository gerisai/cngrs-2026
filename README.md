# CNGRS 2026

## Local environment

Requires Docker and Node 22.

```bash
npm install
cp env.local.example .env.local
./scripts/setup-local.sh
node --env-file=.env.local scripts/create-admin.mjs
node --env-file=.env.local scripts/create-admin.mjs --user
npm run dev
```

- **Reset a password:** `node --env-file=.env.local scripts/create-admin.mjs --reset`
- **Carta Responsiva:** upload a test PDF from the admin panel.
- **Stripe:** put test keys in `.env.local` and run
  `stripe listen --forward-to http://localhost:3000/api/webhook/stripe`.
- **Production data:** `./scripts/copy-prod-db.sh` replaces the local database.
  It includes personal and health data; delete it when you're done with
  `docker compose down -v`. Files are not copied: they still link to
  production.
