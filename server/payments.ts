import crypto from "crypto";
import { keccak256, toHex, isHex, isAddress } from "viem";
import { db, getFixedPriceConfig, logAudit } from "./db.ts";
import {
  VERINAS_CONFIG,
  XLAYER_TESTNET_CHAIN_ID,
  MAINNET_USDT0_ADDRESS,
  validateXLayerTestnetConfig,
} from "./config.ts";
import { verifyXLayerPaymentTransaction } from "./blockchain.ts";

export type PaymentState =
  | "CREATED"
  | "AWAITING_PAYMENT"
  | "VERIFYING"
  | "CONFIRMED"
  | "CONSUMED"
  | "EXPIRED"
  | "FAILED"
  | "REFUND_PENDING"
  | "REFUNDED";

export function createPaymentIntentForInvestigation(params: {
  investigationId: string;
  userId: string;
  walletAddress: string;
}) {
  const cfgCheck = validateXLayerTestnetConfig();
  if (!cfgCheck.valid) {
    throw new Error(cfgCheck.errors.join(" "));
  }

  const price = getFixedPriceConfig();
  const intentId = crypto.randomUUID();
  const randomSalt = crypto.randomBytes(16).toString("hex");
  const paymentReference = keccak256(
    toHex(`${params.investigationId}:${params.walletAddress.toLowerCase()}:${randomSalt}`)
  );
  const investigationIdHash = keccak256(toHex(params.investigationId));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  db.prepare(
    `INSERT INTO payment_intents (
      id, investigation_id, user_id, wallet_address, payment_reference,
      token_address, expected_amount_raw, expected_amount_display, chain_id,
      status, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_PAYMENT', ?, ?, ?)`
  ).run(
    intentId,
    params.investigationId,
    params.userId,
    params.walletAddress.toLowerCase(),
    paymentReference,
    price.tokenAddress || "UNCONFIGURED",
    price.raw,
    price.display,
    price.chainId,
    expiresAt,
    nowIso,
    nowIso
  );

  logAudit(params.walletAddress, "PAYMENT_INTENT_CREATED", params.investigationId, {
    intentId,
    paymentReference,
    investigationIdHash,
    expectedAmountDisplay: price.display,
    chainId: price.chainId,
    tokenSymbol: VERINAS_CONFIG.tokenSymbol,
  });

  return {
    intentId,
    paymentReference,
    investigationIdHash,
    tokenAddress: (price.tokenAddress || "") as `0x${string}`,
    tokenSymbol: VERINAS_CONFIG.tokenSymbol,
    expectedAmountRaw: price.raw,
    expectedAmountDisplay: price.display,
    chainId: price.chainId,
    paymentsContract: VERINAS_CONFIG.paymentsContractAddress || null,
    treasuryAddress: (VERINAS_CONFIG.treasuryAddress || "") as `0x${string}`,
    allowTestnetEscrow: VERINAS_CONFIG.allowTestnetEscrow,
    expiresAt,
    status: "AWAITING_PAYMENT" as PaymentState,
  };
}

/**
 * Verifies an X Layer Testnet (Chain ID 1952) test-token (vUSDT) payment for an investigation idempotently.
 * Only accepts real on-chain X Layer Testnet transactions verified independently via RPC.
 * Never marks an investigation as paid solely because a tx hash exists.
 */
export async function verifyAndConfirmPayment(params: {
  investigationId: string;
  walletAddress: string;
  txHash: string;
  mode: "XLAYER_TESTNET_TX";
}): Promise<{
  ok: boolean;
  paymentId?: string;
  status: PaymentState;
  verificationMode?: string;
  message: string;
}> {
  const cfgCheck = validateXLayerTestnetConfig();
  if (!cfgCheck.valid) {
    return {
      ok: false,
      status: "FAILED",
      message: cfgCheck.errors.join(" "),
    };
  }

  const walletLower = params.walletAddress.toLowerCase();

  const intent = db
    .prepare("SELECT * FROM payment_intents WHERE investigation_id = ?")
    .get(params.investigationId) as
    | {
        id: string;
        investigation_id: string;
        user_id: string;
        wallet_address: string;
        payment_reference: string;
        token_address: string;
        expected_amount_raw: string;
        expected_amount_display: string;
        chain_id: number;
        status: PaymentState;
        expires_at: string;
      }
    | undefined;

  if (!intent) {
    return { ok: false, status: "FAILED", message: "Payment intent not found." };
  }

  if (intent.chain_id !== XLAYER_TESTNET_CHAIN_ID) {
    return {
      ok: false,
      status: "FAILED",
      message: `Payment intent belongs to unsupported chain ${intent.chain_id}; only X Layer Testnet (${XLAYER_TESTNET_CHAIN_ID}) is accepted.`,
    };
  }

  if (intent.wallet_address !== walletLower) {
    return {
      ok: false,
      status: intent.status,
      message: "Only the wallet that created this investigation can verify its payment.",
    };
  }

  // Idempotent return if already confirmed or consumed with a verified testnet RPC payment
  const existingPayment = db
    .prepare("SELECT * FROM payments WHERE payment_reference = ?")
    .get(intent.payment_reference) as
    | { id: string; status: PaymentState; verification_mode: string; chain_id: number }
    | undefined;

  if (
    existingPayment &&
    existingPayment.chain_id === XLAYER_TESTNET_CHAIN_ID &&
    (existingPayment.verification_mode === "XLAYER_TESTNET_RPC" ||
      existingPayment.verification_mode === "XLAYER_TESTNET_ESCROW_RPC") &&
    (existingPayment.status === "CONFIRMED" || existingPayment.status === "CONSUMED")
  ) {
    return {
      ok: true,
      paymentId: existingPayment.id,
      status: existingPayment.status,
      verificationMode: existingPayment.verification_mode,
      message: "Payment already verified and recorded on X Layer Testnet.",
    };
  }

  if (new Date(intent.expires_at).getTime() < Date.now() && intent.status === "AWAITING_PAYMENT") {
    db.prepare("UPDATE payment_intents SET status = 'EXPIRED', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      intent.id
    );
    return {
      ok: false,
      status: "EXPIRED",
      message: "Payment intent expired. Create a new investigation request to receive a fresh reference.",
    };
  }

  if (params.mode !== "XLAYER_TESTNET_TX") {
    return {
      ok: false,
      status: intent.status,
      message: `Only verified X Layer Testnet (Chain ${XLAYER_TESTNET_CHAIN_ID}) ${VERINAS_CONFIG.tokenSymbol} payments are accepted.`,
    };
  }

  if (
    !isAddress(VERINAS_CONFIG.usdt0ContractAddress) ||
    VERINAS_CONFIG.usdt0ContractAddress.toLowerCase() === MAINNET_USDT0_ADDRESS
  ) {
    return {
      ok: false,
      status: intent.status,
      message: `X Layer Testnet token (${VERINAS_CONFIG.tokenSymbol}) contract address is not deployed or configured.`,
    };
  }

  if (!params.txHash || !isHex(params.txHash) || params.txHash.length !== 66) {
    return {
      ok: false,
      status: intent.status,
      message: "A valid 32-byte X Layer Testnet transaction hash (0x...) is required.",
    };
  }

  // Prevent reusing a transaction hash across two investigations
  const duplicateTx = db
    .prepare("SELECT investigation_id FROM payments WHERE transaction_hash = ?")
    .get(params.txHash.toLowerCase()) as { investigation_id: string } | undefined;

  if (duplicateTx && duplicateTx.investigation_id !== params.investigationId) {
    return {
      ok: false,
      status: "FAILED",
      message: "This transaction hash has already been used for another investigation.",
    };
  }

  const nowIso = new Date().toISOString();
  db.prepare("UPDATE payment_intents SET status = 'VERIFYING', updated_at = ? WHERE id = ?").run(
    nowIso,
    intent.id
  );

  const investigationIdHash = keccak256(toHex(params.investigationId));
  const rpcResult = await verifyXLayerPaymentTransaction({
    txHash: params.txHash as `0x${string}`,
    expectedPayer: walletLower,
    expectedAmountRaw: BigInt(intent.expected_amount_raw),
    expectedReference: intent.payment_reference as `0x${string}`,
    expectedInvestigationIdHash: investigationIdHash,
  });

  if (!rpcResult.verified) {
    db.prepare(
      "UPDATE payment_intents SET status = 'AWAITING_PAYMENT', updated_at = ? WHERE id = ?"
    ).run(new Date().toISOString(), intent.id);

    logAudit(walletLower, "PAYMENT_VERIFICATION_PENDING_OR_FAILED", params.investigationId, {
      txHash: params.txHash,
      reason: rpcResult.reason,
      chainId: XLAYER_TESTNET_CHAIN_ID,
    });

    return {
      ok: false,
      status: "AWAITING_PAYMENT",
      message: rpcResult.reason || "Transaction not yet confirmed on X Layer Testnet.",
    };
  }

  const verificationMode = rpcResult.usedEscrowContract
    ? "XLAYER_TESTNET_ESCROW_RPC"
    : "XLAYER_TESTNET_RPC";
  const paymentId = crypto.randomUUID();
  const confirmTx = db.transaction(() => {
    db.prepare(
      "UPDATE payment_intents SET status = 'CONFIRMED', updated_at = ? WHERE id = ?"
    ).run(nowIso, intent.id);

    db.prepare(
      `INSERT INTO payments (
        id, investigation_id, payment_intent_id, payment_reference, wallet_address,
        token_address, amount_raw, amount_display, chain_id, transaction_hash,
        block_number, verification_mode, status, confirmed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?)`
    ).run(
      paymentId,
      params.investigationId,
      intent.id,
      intent.payment_reference,
      walletLower,
      VERINAS_CONFIG.usdt0ContractAddress.toLowerCase(),
      rpcResult.amountRaw,
      intent.expected_amount_display,
      XLAYER_TESTNET_CHAIN_ID,
      params.txHash.toLowerCase(),
      rpcResult.blockNumber,
      verificationMode,
      nowIso,
      nowIso
    );

    db.prepare(
      "UPDATE investigations SET status = 'PAYMENT_VERIFIED', current_stage = 'PAYMENT_VERIFIED' WHERE id = ?"
    ).run(params.investigationId);
  });
  confirmTx();

  logAudit(walletLower, "PAYMENT_CONFIRMED_XLAYER_TESTNET_RPC", params.investigationId, {
    paymentId,
    txHash: params.txHash,
    blockNumber: rpcResult.blockNumber,
    verificationMode,
    chainId: XLAYER_TESTNET_CHAIN_ID,
  });

  return {
    ok: true,
    paymentId,
    status: "CONFIRMED",
    verificationMode,
    message: `${VERINAS_CONFIG.tokenSymbol} payment independently verified via X Layer Testnet RPC (Chain ${XLAYER_TESTNET_CHAIN_ID}).`,
  };
}

export function markPaymentConsumed(investigationId: string) {
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE payment_intents SET status = 'CONSUMED', updated_at = ? WHERE investigation_id = ? AND status = 'CONFIRMED'"
  ).run(now, investigationId);
  db.prepare(
    "UPDATE payments SET status = 'CONSUMED' WHERE investigation_id = ? AND status = 'CONFIRMED'"
  ).run(investigationId);
}

/**
 * Restores/refunds payment credit if an investigation fails before generating a report.
 */
export function issueRefundCreditOnFailure(investigationId: string, reason: string) {
  const payment = db
    .prepare("SELECT * FROM payments WHERE investigation_id = ? AND status IN ('CONFIRMED', 'CONSUMED')")
    .get(investigationId) as
    | {
        id: string;
        wallet_address: string;
        amount_raw: string;
        amount_display: string;
        verification_mode: string;
      }
    | undefined;

  if (!payment) return;

  const existingRefund = db
    .prepare("SELECT id FROM refunds WHERE investigation_id = ?")
    .get(investigationId);
  if (existingRefund) return;

  const now = new Date().toISOString();
  const isOnchainRpc =
    payment.verification_mode === "XLAYER_TESTNET_RPC" ||
    payment.verification_mode === "XLAYER_TESTNET_ESCROW_RPC";
  const refundStatus = isOnchainRpc ? "REFUND_PENDING" : "REFUNDED";

  const refundTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO refunds (
        id, payment_id, investigation_id, wallet_address, amount_raw, amount_display,
        reason, status, transaction_hash, created_at, processed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    ).run(
      crypto.randomUUID(),
      payment.id,
      investigationId,
      payment.wallet_address,
      payment.amount_raw,
      payment.amount_display,
      reason,
      refundStatus,
      now,
      refundStatus === "REFUNDED" ? now : null
    );

    db.prepare("UPDATE payments SET status = ? WHERE id = ?").run(refundStatus, payment.id);
    db.prepare("UPDATE payment_intents SET status = ?, updated_at = ? WHERE investigation_id = ?").run(
      refundStatus,
      now,
      investigationId
    );
  });
  refundTx();

  logAudit(payment.wallet_address, "PAYMENT_REFUND_INITIATED", investigationId, {
    paymentId: payment.id,
    refundStatus,
    reason,
  });
}
