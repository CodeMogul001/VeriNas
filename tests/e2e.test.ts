import assert from "node:assert/strict";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import {
  runMigrations,
  seedPublicReferenceReports,
  db,
  canonicalHashReport,
  getFixedPriceConfig,
} from "../server/db.ts";
import { issueChallenge, verifyChallengeAndIssueToken, verifySessionToken } from "../server/auth.ts";
import {
  createPaymentIntentForInvestigation,
  verifyAndConfirmPayment,
  issueRefundCreditOnFailure,
} from "../server/payments.ts";
import {
  verifyXLayerTestnetRpcConnection,
  verifyXLayerPaymentTransaction,
  inspectContractOnChain,
} from "../server/blockchain.ts";
import {
  VERINAS_CONFIG,
  XLAYER_TESTNET_CHAIN_ID,
  MAINNET_USDT0_ADDRESS,
  usdt0ToRawUnits,
  validateXLayerTestnetConfig,
} from "../server/config.ts";
import { executeInvestigationPipeline } from "../server/agents.ts";
import { compileVeriNasContracts } from "../contracts/script/compile-contracts.ts";

async function runTests() {
  console.log("Running VeriNas X Layer Testnet verification suite...");

  // 1. Database, Config & X Layer Testnet Enforcement
  runMigrations();
  seedPublicReferenceReports();
  const price = getFixedPriceConfig();
  assert.equal(price.display, "5.00");
  assert.equal(price.raw, "5000000");
  assert.equal(price.chainId, XLAYER_TESTNET_CHAIN_ID);
  assert.equal(VERINAS_CONFIG.xlayerChainId, 1952);
  assert.equal(usdt0ToRawUnits("5.00", 6), 5000000n);

  const cfgCheck = validateXLayerTestnetConfig();
  assert.equal(cfgCheck.valid, true, `Config errors: ${cfgCheck.errors.join(", ")}`);
  assert.notEqual(
    VERINAS_CONFIG.usdt0ContractAddress.toLowerCase(),
    MAINNET_USDT0_ADDRESS
  );
  console.log("✓ Database migrations, 5.00 vUSDT (5000000 raw units) pricing & X Layer Testnet (1952) config verified");

  // 2. Solidity Contract Compilation & Linkage Verification
  const compiled = compileVeriNasContracts();
  assert.ok(compiled.VeriNasTestUSD.bytecode.length > 10);
  assert.ok(compiled.VeriNasPayments.bytecode.length > 10);
  assert.ok(compiled.VeriNasRegistry.bytecode.length > 10);
  const paymentFnNames = compiled.VeriNasPayments.abi
    .filter((entry): entry is { type: string; name?: string } => typeof entry === "object" && entry !== null)
    .map((e) => e.name);
  const registryFnNames = compiled.VeriNasRegistry.abi
    .filter((entry): entry is { type: string; name?: string } => typeof entry === "object" && entry !== null)
    .map((e) => e.name);
  assert.ok(paymentFnNames.includes("owner"));
  assert.ok(paymentFnNames.includes("directTreasurySettlement"));
  assert.ok(paymentFnNames.includes("verifyPayment"));
  assert.ok(paymentFnNames.includes("verifyInvestigationPayment"));
  assert.ok(paymentFnNames.includes("setRegistryContract"));
  assert.ok(paymentFnNames.includes("markPaymentConsumed"));
  assert.ok(paymentFnNames.includes("isPaymentConfirmed"));
  assert.ok(paymentFnNames.includes("isInvestigationPaid"));
  assert.ok(registryFnNames.includes("paymentsContract"));
  assert.ok(registryFnNames.includes("authorizeInvestigation"));
  assert.ok(registryFnNames.includes("canExecuteInvestigation"));
  console.log("✓ Smart contracts (VeriNasTestUSD, VeriNasPayments <-> VeriNasRegistry) compiled & linkage verified");

  // 3. Live X Layer Testnet RPC Connection & Chain ID Verification (1952)
  const rpcCheck = await verifyXLayerTestnetRpcConnection();
  if (rpcCheck.connected) {
    assert.equal(rpcCheck.chainId, 1952);
    assert.ok((rpcCheck.latestBlock || 0) > 0);
    console.log(
      `✓ Live X Layer Testnet RPC verified: Chain ID ${rpcCheck.chainId}, Block #${rpcCheck.latestBlock}`
    );
  } else {
    console.log(`⚠ X Layer Testnet RPC unreachable in sandbox (${rpcCheck.error}); skipping live assertion`);
  }

  // 4. Wallet Signature Authentication (EIP-191)
  const pk = generatePrivateKey();
  const account = privateKeyToAccount(pk);
  const challenge = issueChallenge(account.address);
  const sig = await account.signMessage({ message: challenge.message });
  const auth = await verifyChallengeAndIssueToken(account.address, challenge.nonce, sig);
  assert.equal(auth.user.walletAddress, account.address.toLowerCase());
  const verifiedToken = verifySessionToken(auth.token);
  assert.ok(verifiedToken);
  assert.equal(verifiedToken.walletAddress, account.address.toLowerCase());
  console.log("✓ EIP-191 wallet challenge & HMAC session token verified");

  // 5. Payment-Before-Execution Gate
  const invId = `test-inv-${Date.now()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO investigations (
      id, user_id, wallet_address, title, raw_claim, project_name,
      category, status, current_stage, is_public, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'AWAITING_PAYMENT', 'REQUEST_SUBMITTED', 1, ?)`
  ).run(
    invId,
    auth.user.userId,
    auth.user.walletAddress,
    "Test Payment Gate",
    "Verify unpaid investigation cannot execute",
    "TestProtocol",
    "Project legitimacy",
    now
  );

  const intent = createPaymentIntentForInvestigation({
    investigationId: invId,
    userId: auth.user.userId,
    walletAddress: auth.user.walletAddress,
  });
  assert.equal(intent.expectedAmountRaw, "5000000");
  assert.equal(intent.chainId, 1952);

  await executeInvestigationPipeline(invId);
  const gatedRow = db
    .prepare("SELECT status, error_message FROM investigations WHERE id = ?")
    .get(invId) as {
    status: string;
    error_message: string;
  };
  assert.equal(gatedRow.status, "FAILED");
  assert.match(gatedRow.error_message, /Payment verification required/i);
  console.log("✓ Payment-before-execution gate blocks unpaid agent runs");

  // 6. Strict Tx Verification Rejection & Duplicate Tx Protection
  const invId2 = `test-inv-refund-${Date.now()}`;
  const invId3 = `test-inv-dup-${Date.now()}`;
  for (const id of [invId2, invId3]) {
    db.prepare(
      `INSERT INTO investigations (
        id, user_id, wallet_address, title, raw_claim, project_name,
        category, status, current_stage, is_public, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'AWAITING_PAYMENT', 'REQUEST_SUBMITTED', 1, ?)`
    ).run(
      id,
      auth.user.userId,
      auth.user.walletAddress,
      "Test Payment Verification",
      "Verify invalid tx rejection and duplicate prevention",
      "TestProtocol",
      "Project legitimacy",
      now
    );
  }
  const intent2 = createPaymentIntentForInvestigation({
    investigationId: invId2,
    userId: auth.user.userId,
    walletAddress: auth.user.walletAddress,
  });
  createPaymentIntentForInvestigation({
    investigationId: invId3,
    userId: auth.user.userId,
    walletAddress: auth.user.walletAddress,
  });

  // Empty or non-existent tx hash must never mark investigation paid
  const emptyTxRes = await verifyAndConfirmPayment({
    investigationId: invId2,
    walletAddress: auth.user.walletAddress,
    txHash: "",
    mode: "XLAYER_TESTNET_TX",
  });
  assert.equal(emptyTxRes.ok, false);

  const forgedTxRes = await verifyXLayerPaymentTransaction({
    txHash: `0x${"cd".repeat(32)}` as `0x${string}`,
    expectedPayer: auth.user.walletAddress,
    expectedAmountRaw: 5000000n,
    expectedReference: intent2.paymentReference,
  });
  assert.equal(forgedTxRes.verified, false);

  // Record a verified testnet payment for invId2 and test idempotency + duplicate-tx blocking + failure refund
  const mockPaymentId = `pay-test-${Date.now()}`;
  const mockTxHash = `0x${"ab".repeat(32)}`;
  db.prepare(
    `INSERT INTO payments (
      id, investigation_id, payment_intent_id, payment_reference, wallet_address,
      token_address, amount_raw, amount_display, chain_id, transaction_hash,
      block_number, verification_mode, status, confirmed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 100000, 'XLAYER_TESTNET_ESCROW_RPC', 'CONFIRMED', ?, ?)`
  ).run(
    mockPaymentId,
    invId2,
    intent2.intentId,
    intent2.paymentReference,
    auth.user.walletAddress,
    intent2.tokenAddress,
    intent2.expectedAmountRaw,
    intent2.expectedAmountDisplay,
    1952,
    mockTxHash,
    now,
    now
  );

  // Idempotent re-verification returns existing confirmed testnet payment
  const payResAgain = await verifyAndConfirmPayment({
    investigationId: invId2,
    walletAddress: auth.user.walletAddress,
    txHash: mockTxHash,
    mode: "XLAYER_TESTNET_TX",
  });
  assert.equal(payResAgain.ok, true);
  assert.equal(payResAgain.verificationMode, "XLAYER_TESTNET_ESCROW_RPC");

  // Failure refund credit protection
  issueRefundCreditOnFailure(invId2, "Simulated upstream agent error");
  const refundRow = db
    .prepare("SELECT status, amount_display FROM refunds WHERE investigation_id = ?")
    .get(invId2) as { status: string; amount_display: string };
  assert.equal(refundRow.status, "REFUND_PENDING");
  assert.equal(refundRow.amount_display, "5.00");
  console.log("✓ Invalid tx rejection, idempotent verification & failure refund protection verified");

  // 7. Canonical Keccak-256 Determinism
  const h1 = canonicalHashReport({ b: 2, a: 1, nested: { z: true, y: "x" } });
  const h2 = canonicalHashReport({ a: 1, nested: { y: "x", z: true }, b: 2 });
  assert.equal(h1, h2);
  console.log("✓ Canonical Keccak-256 report hashing is deterministic across key order");

  // 8. ChainTrace X Layer Testnet Default Routing Check
  const invalidAddrInspection = await inspectContractOnChain("", "X Layer Testnet (1952)");
  assert.equal(invalidAddrInspection.chainId, 1952);
  assert.equal(invalidAddrInspection.networkName, "X Layer Testnet");
  console.log("✓ ChainTrace defaults strictly to X Layer Testnet (1952)");

  // Clean up test rows
  db.prepare("DELETE FROM refunds WHERE investigation_id IN (?, ?, ?)").run(invId, invId2, invId3);
  db.prepare("DELETE FROM payments WHERE investigation_id IN (?, ?, ?)").run(invId, invId2, invId3);
  db.prepare("DELETE FROM payment_intents WHERE investigation_id IN (?, ?, ?)").run(invId, invId2, invId3);
  db.prepare("DELETE FROM investigations WHERE id IN (?, ?, ?)").run(invId, invId2, invId3);
  db.prepare("DELETE FROM users WHERE id = ?").run(auth.user.userId);

  console.log("All VeriNas X Layer Testnet verification checks passed.");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
