# VeriNas

AI-assisted on-chain investigations for **X Layer mainnet (chain 196)**, paid per investigation in USDT0.

```
npm install && cd contracts && npm install && cd ..
cp .env.example .env     # fill in per docs/ENVIRONMENT.md
npm run db:up            # local Postgres (or point DATABASE_URL at your own)
# DATABASE_URL=postgres://verinas:verinas@localhost:5432/verinas
npm run migrate
npm run dev
npm test                 # unit + (with DATABASE_URL on a TEST db) DB integration tests
cd contracts && npx hardhat test
```

Status: payments stay disabled (`/api/investigations` returns 503 with a list of blockers) until the operator deploys the
contract and sets env vars. See `docs/DEPLOYMENT_CHECKLIST.md`, `docs/SECURITY.md`, `docs/DATA_PROVIDERS.md`.
Layout: `app/` pages + API, `lib/chain` data layer, `lib/agents` analysis + Gemini report, `lib/payments` verification, `contracts/` Solidity.
