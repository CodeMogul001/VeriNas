# VeriNas

**AI-assisted on-chain investigations for X Layer mainnet (chain 196).**

> Understand the activity. Follow the money. Discover the connections.

**Website:** https://verinas-eight.vercel.app

> **Note:** the website is currently a **simulated product walkthrough**. Wallet connection and payment approval are simulated, and no funds or blockchain transactions are used. The application in this repository is the full build, which reads real X Layer data once you configure and run it.

VeriNas takes a wallet address or transaction hash and produces an evidence-backed report. Code computes the facts from chain data, AI interpretations are labelled separately, and every report lists what it could not see.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Free and paid modes](#free-and-paid-modes)
- [API reference](#api-reference)
- [Smart contract](#smart-contract)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security](#security)
- [Limitations and status](#limitations-and-status)
- [Troubleshooting](#troubleshooting)

## Features

| Investigation type | Input | What you get |
|---|---|---|
| Wallet Intelligence | Address | OKB and USDT0 balances, account type, frequent token counterparties |
| Transaction Analysis | Tx hash | Sender, recipient, value, status, call selector, ERC-20 transfers |
| Fund Flow Tracing | Address, depth 1–4 (default 2) | Outgoing ERC-20 paths, up to 12 addresses |
| Wallet Relationship Analysis | Address | Repeated two-way and high-frequency counterparties |
| Suspicious Activity Investigation | Address | Pass-through, many-counterparty and zero-value transfer indicators, plus relationships |

Also included:

- Wallet-signature sign-in (no passwords, no private keys)
- Dashboard, investigation history, settings and an admin page
- Reports on screen and as PDF
- Free mode, or fixed-price payment in USDT0
- An optional objective (up to 500 characters) for each investigation

## How it works

1. Connect a wallet on X Layer and sign a login message. The signature moves no funds.
2. Choose an investigation type and enter an address or transaction hash.
3. In paid mode, approve the exact price and pay through the payments contract. The server verifies the receipt and event on-chain. Free mode skips this step.
4. Start the investigation. Deterministic agents analyse data from X Layer.
5. Gemini writes the executive summary and up to four extra interpretations.
6. Read the report or download the PDF.

### The agents

| Agent | Method | Role |
|---|---|---|
| Wallet Intelligence | Code | Balances, account type, counterparties |
| Transaction Investigation | Code | Execution details and transfer events |
| Fund Flow | Code | Breadth-first trace of outgoing token transfers |
| Wallet Relationship | Heuristics | Interaction patterns; never claims common ownership |
| Risk Intelligence | Heuristics | Explainable indicators with confidence levels; never accusations |
| Intelligence Report | Gemini | Summary and interpretations |

### AI guardrails

- A report is rejected if the AI summary cites a transaction hash or address that is not in the retrieved evidence.
- AI interpretations that cite unknown hashes or addresses are dropped, and the report says how many.
- The checks cover hashes and addresses. They do not verify amounts or the reasoning in AI text, so read it critically.
- If the model call fails, the investigation is marked `failed`. No substitute report is generated.

## Architecture

**Stack:** Next.js 15 (App Router), React 19, TypeScript, PostgreSQL, viem, Zod, PDFKit, Google Gemini, Solidity 0.8.24 with Hardhat and OpenZeppelin 5.

```
Browser ──> Next.js pages and API routes ──> PostgreSQL
  │                    │
  │                    ├──> X Layer RPC (balances, transactions, logs)
  │                    ├──> OKLink explorer API (optional history)
  │                    └──> Gemini (report writing)
  │
  └──> Wallet ──> VeriNasPayments contract ──> treasury   (paid mode only)
```

```
app/            Pages and API routes
components/     Navigation and shared UI
lib/agents/     Analysis agents, engine, AI guard, report builder
lib/chain/      RPC client, data retrieval, input validation
lib/payments/   On-chain payment verification
lib/client/     Browser wallet functions
contracts/      Solidity contract, tests, deploy script
migrations/     SQL schema
scripts/        Migration runner
tests/          Vitest tests
docs/           Detailed notes
```

**Investigation lifecycle:** `awaiting_payment` → `queued` → `processing` → `completed` or `failed`. Free investigations start at `queued`.

**Database tables:** `users`, `auth_nonces`, `investigations`, `reports`, `audit_log`, `rate_limits`.

## Quick start

### Prerequisites

- Node.js 22.9 or later, and npm
- PostgreSQL 16 (or Docker, to use the included `docker-compose.yml`)
- A Gemini API key and a model name you have access to
- A browser wallet extension that supports X Layer

### Install and run (free mode)

```bash
git clone https://github.com/CodeMogul001/VeriNas.git
cd VeriNas
npm install
cp .env.example .env
```

Set at least these in `.env`:

```bash
VERINAS_SESSION_SECRET=   # generate with: openssl rand -hex 32
DATABASE_URL=postgres://verinas:verinas@localhost:5432/verinas
GEMINI_API_KEY=
GEMINI_MODEL=
VERINAS_FIXED_PRICE_USDT0=0
```

Then:

```bash
npm run db:up      # start local Postgres with Docker
npm run migrate    # create the tables
npm run dev        # http://localhost:3000
```

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm test` | Vitest tests |
| `npm run db:up` | Local Postgres in Docker |
| `npm run migrate` | Apply SQL migrations |

## Configuration

All variables are server-side. Never prefix secrets with `NEXT_PUBLIC_`.

| Variable | Required | Notes |
|---|---|---|
| `VERINAS_SESSION_SECRET` | Yes | At least 32 random characters. Changing it signs everyone out. |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Yes | New investigations are blocked while either is missing |
| `OKLINK_API_KEY` | No | Native transaction history |
| `XLAYER_CHAIN_ID` | No | Must be `196` |
| `XLAYER_RPC_URL` | No | Defaults to `https://rpc.xlayer.tech`; use a dedicated provider in production |
| `XLAYER_EXPLORER_URL` | No | Defaults to the OKX explorer |
| `USDT0_CONTRACT_ADDRESS` | No | Defaults to `0x779Ded0c9e1022225f8E0630b35a9b54bE713736`; other values are rejected |
| `USDT0_DECIMALS` | Paid mode | Confirm on-chain yourself before setting |
| `VERINAS_FIXED_PRICE_USDT0` | Yes | `0` for free, or a price such as `5`. Unset does not mean free. |
| `VERINAS_FREE_DAILY_LIMIT` | No | Free runs per wallet per 24 hours (default 5) |
| `VERINAS_PAYMENTS_CONTRACT` | Paid mode | Address of your deployed contract |
| `VERINAS_TREASURY_ADDRESS` | Paid mode | Must match the contract's treasury |
| `VERINAS_ADMIN_ADDRESS` | No | Comma-separated wallets allowed on `/admin` |
| `VERINAS_CONFIRMATIONS` | No | Blocks before a payment is accepted (default 3) |
| `VERINAS_REGISTRY_CONTRACT` | No | Unused |

See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md).

## Free and paid modes

**Free mode** (`VERINAS_FIXED_PRICE_USDT0=0`, the value in `.env.example`): users sign in, but no payment or wallet transaction is requested. Each wallet has a daily limit and one active run at a time. You carry the Gemini and RPC costs. Anyone can create new wallets, so add stronger abuse controls before opening it to the public.

**Paid mode:** requires a deployed contract, treasury, price and token decimals. Users approve the exact price and then call `pay`. Both transactions need OKB for gas. The server checks chain, contract, token, payer, investigation ID, amount, treasury and confirmations, and re-checks before running.

> **Important:** the code has a helper that compares `USDT0_DECIMALS` with the token's on-chain `decimals()`, but nothing currently calls it. Check the value yourself before charging anyone.

## API reference

Routes marked "Session" need the sign-in cookie.

| Method and path | Auth | Purpose |
|---|---|---|
| `POST /api/auth/nonce` | Public | Get a login message |
| `POST /api/auth/verify` | Public | Verify the signature and start a session |
| `POST /api/auth/logout` | Public | End the session |
| `GET /api/me` | Public | Current address and admin flag |
| `GET /api/config` | Public | Network, price and readiness blockers |
| `GET /api/health` | Public | Database, RPC and readiness status |
| `POST /api/investigations` | Session | Create an investigation |
| `GET /api/investigations` | Session | List yours (`q`, `status` filters) |
| `GET /api/investigations/:id` | Session | Get one |
| `POST /api/investigations/:id/execute` | Session | Start a queued investigation |
| `POST /api/payments/verify` | Session | Submit a payment transaction hash |
| `GET /api/payments/:id` | Session | Payment status for an investigation |
| `GET /api/reports/:id` | Session | Report as JSON, or PDF with `?format=pdf` |
| `GET /api/wallet/:address` | Session | Raw wallet data |
| `GET /api/transactions/:hash` | Session | Raw transaction data |
| `GET /api/admin/stats` | Admin | Counts, queue, payment events, health |

Example request body for `POST /api/investigations`:

```json
{ "type": "fund_flow", "address": "0x…", "maxDepth": 2, "objective": "Where did the funds go?" }
```

`type` is one of `wallet_intelligence`, `transaction_analysis`, `fund_flow`, `wallet_relationship` or `suspicious_activity`. Transaction analysis takes `txHash` instead of `address`.

## Smart contract

`contracts/contracts/VeriNasPayments.sol` takes fixed-price, one-time payments per investigation. Funds go directly from payer to treasury, so the contract holds no balance. There is no escrow or refund.

| Function | Who | Purpose |
|---|---|---|
| `pay(investigationId, expectedPrice)` | Anyone | Pay once; reverts if the price has changed |
| `setPrice`, `setTreasury` | Owner | Update settings |
| `pause`, `unpause` | Owner | Stop or resume payments |

It uses `Ownable2Step`, `Pausable`, `ReentrancyGuard` and `SafeERC20`. **It has not been audited.**

## Testing

```bash
npm test             # auth, validation, heuristics, AI guard, payment verification
npm run typecheck

cd contracts
npm install
npx hardhat test     # contract tests
```

- Database integration tests run only when `DATABASE_URL` is exported in your shell. Point it at a migrated **test** database, because they insert rows.
- If the Solidity compiler cannot be downloaded, use `USE_SOLCJS=1 npx hardhat test`.

## Deployment

### Web app

1. Provision PostgreSQL and run `npm run migrate`.
2. Set the environment variables on your host.
3. `npm run build`, then `npm start`, behind HTTPS.
4. Check `/api/health`.

Investigations run inside the web process. On serverless hosts such as Vercel, a run may be cut off and stay in `processing`. Use a long-running server, or add a job queue first.

### Contract (paid mode)

Follow [docs/DEPLOYMENT_CHECKLIST.md](docs/DEPLOYMENT_CHECKLIST.md). The deploy script is a dry run unless `CONFIRM_MAINNET_DEPLOY=I_APPROVE` is set:

```bash
cd contracts
XLAYER_RPC_URL=… DEPLOYER_PRIVATE_KEY=… USDT0_CONTRACT_ADDRESS=… \
VERINAS_TREASURY_ADDRESS=… VERINAS_OWNER_ADDRESS=… PRICE_BASE_UNITS=… \
npx hardhat run scripts/deploy.js --network xlayer
```

This is mainnet and involves real funds. Use a dedicated deployer wallet, and never commit private keys.

## Security

- Single-use login nonces and HMAC-signed, httpOnly, SameSite=strict session cookies (8 hours)
- Users can only read their own investigations and reports
- Input validation and database-backed rate limits
- One payment transaction can fund only one investigation
- Audit log for sign-ins, payments and investigation events
- The web app never handles private keys

This is a self-review, not an audit. See [docs/SECURITY.md](docs/SECURITY.md).

## Limitations and status

VeriNas is an early build (v0.1.0).

**Not yet verified**

- The project documentation records no contract deployment
- Live Gemini, OKLink, X Layer RPC and real-wallet flows are recorded as untested
- The OKLink request format must be checked against current OKLink docs

**Data coverage**

- Token transfers cover recent blocks only: 200,000 for the main subject, 100,000 for traced addresses
- Transfer scans stop after about 400 events
- Only the USDT0 balance is queried
- Native OKB transfers are not traced in fund flow
- No sanctions, label or external risk data

**Operations**

- No automatic refunds for paid investigations that fail
- No durable job queue

Reports describe observed activity. They are not legal, financial or compliance determinations, and the absence of risk indicators is not evidence of safety.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `503 Database unavailable` | Set `DATABASE_URL`, start Postgres, run `npm run migrate` |
| `503` mentioning the session secret | Set `VERINAS_SESSION_SECRET` (32+ characters) |
| `503` with a `blockers` list | Configure each listed item |
| `429 Daily limit reached` | Wait, or raise `VERINAS_FREE_DAILY_LIMIT` |
| Payment stays `pending` | Wait for confirmations |
| Investigation stuck in `processing` | The server probably restarted mid-run; handle it manually |

## Further reading

- [Environment variables](docs/ENVIRONMENT.md)
- [Data providers and coverage](docs/DATA_PROVIDERS.md)
- [Security notes](docs/SECURITY.md)
- [Mainnet deployment checklist](docs/DEPLOYMENT_CHECKLIST.md)
- [Verified network values](docs/VERIFIED_VALUES.md)
