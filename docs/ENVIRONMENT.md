# Environment variables (all server-side; nothing is exposed to the browser)

| Variable | Required | Notes |
|---|---|---|
| VERINAS_SESSION_SECRET | yes | >= 32 random chars (`openssl rand -hex 32`). Rotating it signs everyone out. |
| DATABASE_URL | yes | PostgreSQL. Run `npm run migrate`. |
| XLAYER_CHAIN_ID | no | Must be 196; app refuses anything else. |
| XLAYER_RPC_URL | no | Defaults to the official public RPC. A dedicated RPC provider is recommended for production. |
| XLAYER_EXPLORER_URL | no | Defaults to the official explorer. |
| USDT0_CONTRACT_ADDRESS | no | Defaults to the verified address; any other value is rejected. |
| USDT0_DECIMALS | yes for payments | Confirm on-chain first (`decimals()`); the app cross-checks. |
| VERINAS_FIXED_PRICE_USDT0 | yes for payments | Human units, e.g. `5`. You choose the price. |
| VERINAS_PAYMENTS_CONTRACT | yes for payments | Set ONLY to the address from a real, approved deployment. |
| VERINAS_TREASURY_ADDRESS | yes for payments | Must equal the treasury the contract was deployed with. |
| VERINAS_REGISTRY_CONTRACT | no | Unused: the DB is the registry; no registry contract exists in this MVP. |
| VERINAS_ADMIN_ADDRESS | for admin | Comma-separated wallet addresses. |
| VERINAS_CONFIRMATIONS | no | Default 3 blocks before a payment is accepted. |
| GEMINI_API_KEY, GEMINI_MODEL | yes | Investigations cannot be created while missing, so users never pay for a run that cannot complete. |
| OKLINK_API_KEY | recommended | Enables native transaction history. Without it reports say so. |

Contract deployment only (never in the web app's environment): DEPLOYER_PRIVATE_KEY, VERINAS_OWNER_ADDRESS, PRICE_BASE_UNITS, CONFIRM_MAINNET_DEPLOY.
Use a dedicated deployer wallet with a small OKB balance; use a hardware wallet or multisig as owner and treasury.

## Free mode ($0 investigations)
Set `VERINAS_FIXED_PRICE_USDT0=0` (explicitly; unset is NOT free). Users still sign in with their wallet, data is still read from X Layer mainnet, and no payment contract, treasury or USDT0 decimals are needed. No wallet transaction is ever requested. Limits: `VERINAS_FREE_DAILY_LIMIT` per wallet per 24h and one active run at a time. Rows are stored with payment status `waived` and execution refuses waived rows unless free mode is still on. Costs (Gemini, RPC/indexer quota) fall on you; set the limit accordingly. Run `npm run migrate` (migration 002).
