# VeriNas Architecture & Security Overview

## 1. Execution Boundaries
VeriNas separates responsibilities across four verifiable layers operating on **X Layer Testnet (Chain ID 1952)**:
- **Static Frontend (`dist/`)**: Web3 research terminal built with React, TypeScript, Tailwind CSS, and `viem` for X Layer Testnet (Chain ID 1952) EIP-191 wallet signing, `vUSDT` test-token faucet/payments, and client-side Keccak-256 report verification. Ready for TapeOut DeWEB static hosting.
- **Backend API & Payment Gate (`server.ts`, `server/payments.ts`)**: Express + SQLite relational persistence (`better-sqlite3` with WAL mode & foreign keys). Enforces EIP-191 wallet signature authentication, rate limiting, strict X Layer Testnet (Chain 1952) RPC verification (no Mainnet 196 fallback), and **mandatory payment verification before AI execution**.
- **5-Agent Investigation Engine (`server/agents.ts`)**:
  1. **Scout**: Google Search grounding (`gemini-4-hydrogen`) + SSRF-hardened URL ingestion with `<UNTRUSTED_EXTERNAL_SOURCE>` prompt-injection isolation.
  2. **ChainTrace**: Real EVM RPC inspection via `viem` (`eth_getCode`, ERC-20 metadata, EIP-1967 proxy slots, `owner()`, `paused()`). Never fabricates blockchain facts.
  3. **Verifier**: Source authenticity, dates, identity alignment, and corroboration scoring.
  4. **Sentinel**: Adversarial review challenging contradictions, impersonation, recycled audits, and mismatched addresses.
  5. **Synthesis**: Combines findings without overriding evidence and calculates a deterministic 6-dimension weighted confidence index (`Authenticity 20%`, `Relevance 20%`, `Corroboration 20%`, `Temporal Validity 10%`, `On-chain Correspondence 20%`, `Evidence Integrity 10%`).
- **Smart Contracts (`contracts/src/`)**:
  - `VeriNasTestUSD.sol`: Dedicated X Layer Testnet ERC-20 test stablecoin (`vUSDT`, 6 decimals) with `MINTER_ROLE` controlled minting and cooldown-protected `faucet()` for test wallets.
  - `VeriNasPayments.sol`: Fixed-price (`5.00 vUSDT`, `5_000_000` raw 6-decimal units) payment contract accepting strictly the configured `vUSDT` test token, transferring successful payments directly to `treasury` by default (`directTreasurySettlement = true`), exposing backend verification helpers (`verifyPayment()`, `verifyInvestigationPayment()`, `isPaymentConfirmed()`, `isInvestigationPaid()`), linking `investigationRef`, `investigationId`, and `VeriNasRegistry` (`REGISTRY_ROLE` consumption tracking), preventing duplicate/refunded references, and enforcing `Ownable`, `AccessControl`, `Pausable`, and `ReentrancyGuard`.
  - `VeriNasRegistry.sol`: Connected directly to `VeriNasPayments` (`paymentsContract`), enforcing confirmed `Paid` status on-chain via `authorizeInvestigation()`, `canExecuteInvestigation()`, `publishReport()`, and `publishReportWithPayment()` before execution/publication, and marking payment `Consumed` atomically upon publication.
