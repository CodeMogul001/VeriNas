# VeriNas — Web3 Intelligence & Evidence Verification Network (X Layer Testnet)

**"Know what is happening. Understand what is true. See the evidence."**

VeriNas investigates claims about Web3 projects, smart contract audits, token utility, partnerships, and protocol incidents using a 5-agent verification pipeline (`Scout`, `ChainTrace`, `Verifier`, `Sentinel`, `Synthesis`) gated by on-chain **X Layer Testnet (Chain ID 1952)** payments.

> **Testnet Notice**: VeriNas is currently operating on X Layer Testnet. All tokens used in this environment (`vUSDT` and testnet `OKB`) are for testing and have no real monetary value.

---

## 1. X Layer Testnet Network Configuration

- **Network**: X Layer Testnet
- **Chain ID**: `1952` (`0x7a0`)
- **Primary RPC**: `https://testrpc.xlayer.tech/terigon`
- **Alternative RPC**: `https://xlayertestrpc.okx.com/terigon`
- **Block Explorer**: `https://www.okx.com/web3/explorer/xlayer-test`
- **Native Gas Token**: `OKB` ([OKX X Layer Testnet Faucet](https://web3.okx.com/xlayer/faucet))

VeriNas enforces Chain ID `1952` in both the backend RPC client (`server/blockchain.ts`), deployment scripts (`contracts/script/deploy-xlayer-testnet.ts`), and browser wallet connector (`src/lib/wallet.ts`), and explicitly refuses X Layer Mainnet (`196`) or Mainnet `USDT0` (`0x779Ded0c9e1022225f8E0630b35a9b54bE713736`) fallback.

---

## 2. Smart Contracts (`contracts/src/`)

Because no verified official USDT0 contract exists on X Layer Testnet (Chain ID 1952), VeriNas deploys a dedicated 6-decimal test token alongside its payment escrow and report registry:

1. **`VeriNasTestUSD.sol`** (`VeriNas Test USD`, symbol `vUSDT`, `6` decimals)
   - Standard ERC-20 (`transfer`, `balanceOf`, `approve`, `allowance`, `transferFrom`).
   - Controlled `mint(address to, uint256 amount)` restricted to `MINTER_ROLE`.
   - Self-service `faucet()` minting `10.00 vUSDT` per claim with configurable cooldown (`1 hour` default).
2. **`VeriNasPayments.sol`**
   - Fixed-price payment contract configured to **`5.00 vUSDT`** (`5_000_000` raw 6-decimal units) with `Ownable`, `AccessControl`, `Pausable`, and `ReentrancyGuard`.
   - Transfers successful `vUSDT` payments directly to the configured `treasury` wallet by default (`directTreasurySettlement = true`, toggleable for escrow/refund testing), enforces payment before investigation execution, binds unique `investigationRef` (`bytes32`) and `investigationId` (`bytes32`), grants `TREASURER_ROLE` to admin and treasury wallets, and links to `VeriNasRegistry` via `REGISTRY_ROLE`.
   - Allows the owner/admin to update `treasury` (`setTreasury()`) and investigation price (`setPrice()`), and exposes backend verification functions (`verifyPayment()`, `verifyInvestigationPayment()`, `isPaymentConfirmed()`, `isInvestigationPaid()`, `getPayment()`, `getPaymentByInvestigation()`).
3. **`VeriNasRegistry.sol`**
   - Connected directly to `VeriNasPayments` (`paymentsContract` constructor arg + `setPaymentsContract()`).
   - Enforces on-chain confirmed payment (`PaymentStatus.Paid`) via `authorizeInvestigation()`, `canExecuteInvestigation()`, `publishReport()`, and `publishReportWithPayment()` before execution or report publication, and calls `markPaymentConsumed()` atomically on publication.

---

## 3. Environment Setup

Copy `.env.example` to `.env` and fill in your secrets and wallet addresses:

```bash
cp .env.example .env
```

Generate a strong 32-byte `VERINAS_SESSION_SECRET` (optional; falls back to ephemeral in-memory secret):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Required variables for live deployment & operation:
- `GEMINI_API_KEY`: Gemini API key for the multi-agent backend.
- `DEPLOYER_PRIVATE_KEY`: 0x-prefixed 32-byte private key of an X Layer Testnet wallet funded with `OKB` gas (CLI deployment only; never expose to frontend).
- `VERINAS_ADMIN_ADDRESS`: EVM address granted `DEFAULT_ADMIN_ROLE`, `MINTER_ROLE`, `REFUNDER_ROLE`, `PAUSER_ROLE`, `TREASURER_ROLE`, and `PUBLISHER_ROLE`.
- `VERINAS_TREASURY_ADDRESS`: EVM wallet receiving withdrawn `vUSDT` fees (also granted `TREASURER_ROLE`).
- `XLAYER_CHAIN_ID=1952`
- `XLAYER_RPC_URL=https://testrpc.xlayer.tech/terigon`
- `XLAYER_ALT_RPC_URL=https://xlayertestrpc.okx.com/terigon`
- `XLAYER_EXPLORER_URL=https://www.okx.com/web3/explorer/xlayer-test`
- `USDT0_DECIMALS=6`
- `VERINAS_FIXED_PRICE_USDT0=5.00`
- `VERINAS_ALLOW_TESTNET_ESCROW=true`

---

## 4. Compiling & Deploying Contracts to X Layer Testnet

### Step 1: Fund your deployer wallet with Testnet OKB
Get free X Layer Testnet OKB for gas from the [OKX X Layer Testnet Faucet](https://web3.okx.com/xlayer/faucet).

### Step 2: Compile & Run Preflight Check
```bash
npm run contracts:compile
npm run contracts:check
```

### Step 3: Deploy `VeriNasTestUSD`, `VeriNasPayments` (5.00 vUSDT), and `VeriNasRegistry`
Export your deployer key and addresses (never commit them or put them in frontend files) and run:
```bash
DEPLOYER_PRIVATE_KEY="0x..." \
VERINAS_ADMIN_ADDRESS="0x..." \
VERINAS_TREASURY_ADDRESS="0x..." \
npm run contracts:deploy
```
To deploy or redeploy **only `VeriNasPayments`** using an existing `USDT0_CONTRACT_ADDRESS`:
```bash
DEPLOYER_PRIVATE_KEY="0x..." \
USDT0_CONTRACT_ADDRESS="0x..." \
VERINAS_ADMIN_ADDRESS="0x..." \
VERINAS_TREASURY_ADDRESS="0x..." \
npm run contracts:deploy:payments
```
Or with Foundry:
```bash
forge script contracts/script/DeployVeriNas.s.sol:DeployVeriNas \
  --rpc-url "$XLAYER_RPC_URL" \
  --broadcast
```
The deployment script verifies RPC Chain ID `1952`, deploys the contract(s), verifies bytecode and constructor state (`owner()`, `paymentToken()`, `treasury()`, `fixedPrice()`, `directTreasurySettlement()`), links `VeriNasPayments` ↔ `VeriNasRegistry`, writes verified addresses and transaction hashes to `contracts/deployments/xlayer-testnet-1952.json`, and prints/persists the `.env` keys.

### Step 4: Populate deployed addresses in `.env`
Set the printed addresses in `.env`:
- `USDT0_CONTRACT_ADDRESS=<deployed VeriNasTestUSD address>`
- `VERINAS_PAYMENTS_CONTRACT=<deployed VeriNasPayments address>`
- `VERINAS_REGISTRY_CONTRACT=<deployed VeriNasRegistry address>`

---

## 5. Minting Test Tokens (`vUSDT`)

- **Via UI**: Connect your browser wallet on X Layer Testnet (1952), create or open an investigation payment screen, and click **Claim 10 vUSDT Test Tokens**.
- **Via Admin CLI / Cast**:
  ```bash
  cast send "$USDT0_CONTRACT_ADDRESS" "mint(address,uint256)" <TEST_WALLET> 25000000 \
    --rpc-url "$XLAYER_RPC_URL" --private-key "$ADMIN_PRIVATE_KEY"
  ```

---

## 6. Running Tests & Starting the App

```bash
# Run X Layer Testnet, contract compilation, RPC, auth, and payment-gate tests
npm test

# Type-check & build
npm run lint
npm run build

# Start development server on port 3000
npm run dev
```
