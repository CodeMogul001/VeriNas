# Data providers and coverage

- **Direct RPC (X Layer public RPC):** balances, USDT0 balance, tx, receipts, ERC-20 `Transfer` logs. Public RPCs rate-limit and cap `eth_getLogs` ranges; the app chunks scans (20k blocks), retries with backoff and reports failed ranges.
- **Explorer API (OKLink, optional, `OKLINK_API_KEY`):** native-transaction history. **The endpoint and response shape in `lib/chain/data.ts` were written from memory of OKLink's v5 API and have NOT been tested against the live service** — verify against current OKLink docs (including rate limits and plan coverage) before relying on it. Malformed rows are dropped; failures are reported as limitations.
- **Coverage limits that appear in every report:** token transfers cover only a recent block window (default 200k blocks ≈ 55h at 1s blocks); only USDT0 balance is queried (no token discovery); native OKB transfers are not traced in fund flow; no labels/sanctions data.
- Cache: in-memory TTL (30–60 s for chain data, 1 h for token metadata). Per-instance only.
