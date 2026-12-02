# Security review notes and known limitations

Self-review only — **not an audit**. Passing tests do not establish production security.

Implemented: wallet-signature login with single-use expiring nonces; HMAC-signed httpOnly/SameSite=strict session cookie (8 h); per-user ownership checks (non-owners get 404); zod validation; Postgres-backed rate limits; payment verification against receipt + event (chain, contract, token, payer, investigation id, exact amount, treasury, confirmations, one tx → one investigation via unique index); execution endpoint re-verifies payment on-chain and claims atomically (`queued→processing`); failed runs are never marked completed; AI output filtered against the retrieved evidence set; audit log for sensitive actions; no private keys handled anywhere in the web app.

Known limitations
- **Execution is in-process** (`void runClaimedInvestigation`). If the server restarts mid-run the investigation stays `processing`. Use a durable worker/queue and a reaper before production.
- **No automatic refunds.** Paid-but-failed investigations need manual handling; the contract has no escrow/refund.
- Rate limiting keys on `x-forwarded-for` for unauthenticated endpoints; configure your proxy so that header is trustworthy.
- Login messages bind to the request host; there is no CSRF token beyond SameSite=strict.
- Payments cannot be re-attributed: payer must equal the signed-in wallet.
- Heuristics are simple and will produce false positives/negatives; no label or sanctions data; fund flow is ERC-20 only and window-limited.
- Gemini integration and OKLink adapter have not been exercised against the live services; the frontend wallet flow has not been tested with a real wallet; nothing was run against live X Layer RPC (blocked in the build sandbox).
- No static analysis (Slither) or fuzzing was run on the contract; no gas measurements.
- Contract compiled in tests with the npm `solc` (solcjs) because the compiler download was blocked.

## Free mode
Waived investigations bypass payment verification by design (operator setting). Abuse controls: wallet signature required, per-wallet daily cap, one concurrent run, per-endpoint rate limits. A wallet is free to create many addresses, so the cap is a speed bump, not a guarantee; add IP/captcha/allowlist controls before opening to the public.
