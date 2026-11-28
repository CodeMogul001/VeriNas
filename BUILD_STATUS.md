# VeriNas Build Status (X Layer Testnet)

## Completed Modules
- **Smart Contracts (`contracts/`)**:
  - `VeriNasTestUSD.sol`: Dedicated X Layer Testnet ERC-20 test stablecoin (`VeriNas Test USD`, `vUSDT`, 6 decimals) with controlled `MINTER_ROLE` minting and cooldown-protected self-service `faucet()` (`10.00 vUSDT`).
  - `VeriNasPayments.sol`: OpenZeppelin `Ownable`, `SafeERC20`, `AccessControl`, `Pausable`, `ReentrancyGuard`, fixed **`5.00 vUSDT`** (`5_000_000` raw 6-decimal units), direct treasury settlement by default (`directTreasurySettlement = true`, toggleable for escrow/refund mode), explicit `investigationId` + `investigationRef` binding, `TREASURER_ROLE` + `owner()` updates for `setTreasury()`/`setPrice()`, `REGISTRY_ROLE` consumption (`markPaymentConsumed()`), and backend verification functions (`verifyPayment()`, `verifyInvestigationPayment()`, `isPaymentConfirmed()`, `isInvestigationPaid()`).
  - `VeriNasRegistry.sol`: Connected directly to `VeriNasPayments` (`paymentsContract` constructor + `setPaymentsContract()`), requiring on-chain confirmed payment (`PaymentStatus.Paid`) before `authorizeInvestigation()`, `publishReport()`, or `publishReportWithPayment()` can proceed, and consuming payment atomically on publication.
  - Solidity compiler, preflight check & X Layer Testnet deployment workflow (`contracts/script/compile-contracts.ts`, `contracts/script/deploy-xlayer-testnet.ts`, `contracts/script/DeployVeriNas.s.sol`) and Foundry unit tests (`VeriNasTestUSD.t.sol`, `VeriNasPayments.t.sol`, `VeriNasRegistry.t.sol`).
- **Backend & Database (`server/`, `server.ts`)**:
  - SQLite relational schema & migrations (`users`, `auth_nonces`, `investigations`, `claims`, `evidence`, `findings`, `agent_runs`, `report_versions`, `onchain_records`, `payment_intents`, `payments`, `refunds`, `saved_reports`, `audit_logs`, `app_config`).
  - EIP-191 wallet signature auth (`viem` `verifyMessage`) + HMAC-SHA256 bearer sessions + rate limiting.
  - Strict X Layer Testnet (Chain ID 1952) RPC client (`https://testrpc.xlayer.tech/terigon`, fallback `https://xlayertestrpc.okx.com/terigon`) verifying `chainId === 1952`, disallowing Mainnet 196 / Mainnet USDT0 reuse, verifying `PaymentReceived` / ERC-20 `Transfer` receipts, checking contract payment-execution gates, checking OKB/vUSDT balances, and inspecting smart contracts (`ChainTrace`).
  - 5-Agent Investigation Engine (`Scout`, `ChainTrace`, `Verifier`, `Sentinel`, `Synthesis`) using `@google/genai` (`gemini-4-hydrogen` + Google Search grounding), SSRF-hardened URL fetcher, prompt-injection isolation, weighted 6-dimension scoring, canonical Keccak-256 hashing, SSE streaming, and automatic failure refunds.
- **Frontend (`src/`)**:
  - Light lavender-gray research terminal (`Overview`, `Investigate`, `Discover`, `Saved Reports`, `Settings`, `Intelligence Report & Evidence Explorer`) with explicit X Layer Testnet notice banner.
  - X Layer Testnet (Chain 1952) wallet enforcement, `vUSDT` test-token faucet claim button, exact-amount approval & testnet escrow payment flow (`5.00 vUSDT`), tx status & OKX Testnet Explorer links, and client-side Keccak-256 verification.

## Remaining Step for Live Contract Broadcast
- No deployer private key or treasury/admin wallet addresses exist in the current environment (`DEPLOYER_PRIVATE_KEY`, `VERINAS_ADMIN_ADDRESS`, `VERINAS_TREASURY_ADDRESS`).
- Supply those credentials in `.env` with testnet `OKB` gas (from `https://web3.okx.com/xlayer/faucet`), run `npm run contracts:deploy`, and copy the verified deployed `USDT0_CONTRACT_ADDRESS`, `VERINAS_PAYMENTS_CONTRACT`, and `VERINAS_REGISTRY_CONTRACT` addresses into `.env`.
