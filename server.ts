import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { z } from "zod";
import { isAddress, isHex } from "viem";
import { VERINAS_CONFIG, validateXLayerTestnetConfig } from "./server/config.ts";
import {
  db,
  runMigrations,
  seedPublicReferenceReports,
  getFixedPriceConfig,
  setFixedPriceConfig,
  canonicalHashReport,
  logAudit,
} from "./server/db.ts";
import {
  issueChallenge,
  verifyChallengeAndIssueToken,
  requireAuth,
  optionalAuth,
  requireAdmin,
  rateLimit,
  type AuthenticatedRequest,
} from "./server/auth.ts";
import {
  getXLayerWalletSnapshot,
  getXLayerClient,
  verifyXLayerTestnetRpcConnection,
} from "./server/blockchain.ts";
import {
  createPaymentIntentForInvestigation,
  verifyAndConfirmPayment,
} from "./server/payments.ts";
import {
  executeInvestigationPipeline,
  subscribeInvestigationStream,
} from "./server/agents.ts";

runMigrations();
seedPublicReferenceReports();

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    network: "xlayer-testnet",
    chainId: VERINAS_CONFIG.xlayerChainId,
    isTestnet: true,
  });
});

// Public configuration (no secrets)
app.get("/api/v1/config", (_req, res) => {
  const price = getFixedPriceConfig();
  const cfgCheck = validateXLayerTestnetConfig();
  res.json({
    chainId: VERINAS_CONFIG.xlayerChainId,
    networkName: "X Layer Testnet",
    isTestnet: true,
    nativeGasToken: "OKB",
    tokenSymbol: VERINAS_CONFIG.tokenSymbol,
    rpcUrl: VERINAS_CONFIG.xlayerRpcUrl,
    altRpcUrl: VERINAS_CONFIG.xlayerAltRpcUrl,
    explorerUrl: VERINAS_CONFIG.xlayerExplorerUrl,
    usdt0ContractAddress: VERINAS_CONFIG.usdt0ContractAddress || null,
    usdt0Decimals: VERINAS_CONFIG.usdt0Decimals,
    fixedPriceDisplay: price.display,
    fixedPriceRaw: price.raw,
    paymentsContract: VERINAS_CONFIG.paymentsContractAddress || null,
    registryContract: VERINAS_CONFIG.registryContractAddress || null,
    treasuryAddress: VERINAS_CONFIG.treasuryAddress || null,
    allowTestnetEscrow: VERINAS_CONFIG.allowTestnetEscrow,
    okbFaucetUrl: VERINAS_CONFIG.okbFaucetUrl,
    testnetNotice: VERINAS_CONFIG.testnetNotice,
    paymentReady: cfgCheck.paymentReady,
    configErrors: cfgCheck.errors,
    missingConfig: cfgCheck.missing,
  });
});

app.get("/api/v1/network/verify", rateLimit(30, 60_000), async (_req, res) => {
  const status = await verifyXLayerTestnetRpcConnection();
  res.status(status.connected ? 200 : 503).json(status);
});

// Wallet signature authentication
app.post("/api/v1/auth/challenge", rateLimit(30, 60_000), (req, res) => {
  const schema = z.object({ walletAddress: z.string().min(42).max(42) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !isAddress(parsed.data.walletAddress)) {
    res.status(400).json({ error: "Valid EVM wallet address is required." });
    return;
  }
  try {
    const challenge = issueChallenge(parsed.data.walletAddress);
    res.json(challenge);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to issue challenge." });
  }
});

app.post("/api/v1/auth/verify", rateLimit(20, 60_000), async (req, res) => {
  const schema = z.object({
    walletAddress: z.string().min(42).max(42),
    nonce: z.string().min(10),
    signature: z.string().startsWith("0x"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "walletAddress, nonce, and signature are required." });
    return;
  }
  try {
    const result = await verifyChallengeAndIssueToken(
      parsed.data.walletAddress,
      parsed.data.nonce,
      parsed.data.signature as `0x${string}`
    );
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : "Signature verification failed." });
  }
});

app.get("/api/v1/wallet/balances/:address", rateLimit(40, 60_000), async (req, res) => {
  const address = String(req.params.address);
  if (!isAddress(address)) {
    res.status(400).json({ error: "Invalid EVM wallet address." });
    return;
  }
  const snapshot = await getXLayerWalletSnapshot(address);
  res.json(snapshot);
});

// Overview dashboard data
app.get("/api/v1/overview", optionalAuth, (req: AuthenticatedRequest, res) => {
  const wallet = req.authUser?.walletAddress || null;

  const recentPublished = db
    .prepare(
      `SELECT i.id, i.title, i.project_name, i.category, i.status, i.created_at, i.completed_at,
              r.assessment, r.confidence_score, r.report_hash, r.version
       FROM investigations i
       JOIN report_versions r ON r.investigation_id = i.id
       WHERE i.is_public = 1 AND i.status = 'COMPLETED'
       ORDER BY i.completed_at DESC
       LIMIT 8`
    )
    .all();

  const myInvestigations = wallet
    ? db
        .prepare(
          `SELECT i.id, i.title, i.project_name, i.category, i.status, i.current_stage, i.created_at, i.completed_at,
                  pi.status as payment_status, pi.expected_amount_display, pi.payment_reference,
                  r.assessment, r.confidence_score, r.report_hash
           FROM investigations i
           LEFT JOIN payment_intents pi ON pi.investigation_id = i.id
           LEFT JOIN report_versions r ON r.investigation_id = i.id AND r.version = (
             SELECT MAX(version) FROM report_versions WHERE investigation_id = i.id
           )
           WHERE i.wallet_address = ?
           ORDER BY i.created_at DESC
           LIMIT 12`
        )
        .all(wallet)
    : [];

  const myPayments = wallet
    ? db
        .prepare(
          `SELECT p.*, i.title as investigation_title
           FROM payments p
           JOIN investigations i ON i.id = p.investigation_id
           WHERE p.wallet_address = ?
           ORDER BY p.created_at DESC
           LIMIT 10`
        )
        .all(wallet)
    : [];

  const savedCount = wallet
    ? (
        db
          .prepare("SELECT COUNT(*) as cnt FROM saved_reports WHERE wallet_address = ?")
          .get(wallet) as { cnt: number }
      ).cnt
    : 0;

  res.json({
    recentPublished,
    trending: recentPublished.slice(0, 4),
    myInvestigations,
    myPayments,
    savedCount,
    pricing: getFixedPriceConfig(),
  });
});

// Public Discover Feed
app.get("/api/v1/reports", (req, res) => {
  const search = String(req.query.search || "").trim().toLowerCase();
  const category = String(req.query.category || "").trim();
  const verdict = String(req.query.verdict || "").trim();

  const rows = db
    .prepare(
      `SELECT i.id, i.title, i.project_name, i.raw_claim, i.normalized_claim, i.category,
              i.contract_address, i.target_network, i.created_at, i.completed_at,
              r.version, r.assessment, r.confidence_score, r.executive_summary, r.report_hash,
              o.commitment_status, o.transaction_hash as registry_tx_hash
       FROM investigations i
       JOIN report_versions r ON r.investigation_id = i.id AND r.version = (
         SELECT MAX(version) FROM report_versions WHERE investigation_id = i.id
       )
       LEFT JOIN onchain_records o ON o.investigation_id = i.id AND o.report_version = r.version
       WHERE i.is_public = 1 AND i.status = 'COMPLETED'
       ORDER BY i.completed_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows.filter((row) => {
    if (category && category !== "All" && row.category !== category) return false;
    if (verdict && verdict !== "All" && row.assessment !== verdict) return false;
    if (search) {
      const hay = `${row.title} ${row.project_name} ${row.raw_claim} ${row.contract_address || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  res.json({ reports: filtered });
});

// Full Investigation & Report Detail (public reports readable without payment)
app.get("/api/v1/reports/:id", optionalAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const inv = db.prepare("SELECT * FROM investigations WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;

  if (!inv) {
    res.status(404).json({ error: "Investigation report not found." });
    return;
  }

  if (
    Number(inv.is_public) !== 1 &&
    inv.wallet_address !== req.authUser?.walletAddress
  ) {
    res.status(403).json({ error: "This private report requires wallet ownership." });
    return;
  }

  const reportVersion = db
    .prepare(
      "SELECT * FROM report_versions WHERE investigation_id = ? ORDER BY version DESC LIMIT 1"
    )
    .get(id) as Record<string, unknown> | undefined;

  const evidence = db
    .prepare("SELECT * FROM evidence WHERE investigation_id = ? ORDER BY reliability_score DESC")
    .all(id);

  const findings = db
    .prepare("SELECT * FROM findings WHERE investigation_id = ? ORDER BY created_at ASC")
    .all(id);

  const agentRuns = db
    .prepare("SELECT * FROM agent_runs WHERE investigation_id = ? ORDER BY created_at ASC")
    .all(id);

  const onchainRecords = db
    .prepare("SELECT * FROM onchain_records WHERE investigation_id = ? ORDER BY report_version DESC")
    .all(id);

  const payment = db
    .prepare(
      "SELECT payment_reference, amount_display, token_address, chain_id, transaction_hash, block_number, verification_mode, status, confirmed_at FROM payments WHERE investigation_id = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get(id);

  const isSaved = req.authUser
    ? Boolean(
        db
          .prepare("SELECT id FROM saved_reports WHERE user_id = ? AND investigation_id = ?")
          .get(req.authUser.userId, id)
      )
    : false;

  res.json({
    investigation: inv,
    report: reportVersion
      ? {
          ...reportVersion,
          confidenceBreakdown: JSON.parse(String(reportVersion.confidence_breakdown_json || "{}")),
          limitations: JSON.parse(String(reportVersion.limitations_json || "[]")),
          unresolvedQuestions: JSON.parse(String(reportVersion.unresolved_questions_json || "[]")),
          canonicalPayload: JSON.parse(String(reportVersion.report_json || "{}")),
        }
      : null,
    evidence,
    findings,
    agentRuns,
    onchainRecords,
    payment: payment || null,
    isSaved,
  });
});

// Independent Report Hash Verification endpoint
app.post("/api/v1/reports/:id/verify-hash", (req, res) => {
  const id = String(req.params.id);
  const reportRow = db
    .prepare(
      "SELECT version, report_json, report_hash FROM report_versions WHERE investigation_id = ? ORDER BY version DESC LIMIT 1"
    )
    .get(id) as { version: number; report_json: string; report_hash: string } | undefined;

  if (!reportRow) {
    res.status(404).json({ error: "Published report version not found." });
    return;
  }

  const candidatePayload = req.body?.payload || JSON.parse(reportRow.report_json);
  const recomputedHash = canonicalHashReport(candidatePayload);
  const matchesStoredCommitment =
    recomputedHash.toLowerCase() === reportRow.report_hash.toLowerCase();

  const onchain = db
    .prepare("SELECT * FROM onchain_records WHERE investigation_id = ? AND report_version = ?")
    .get(id, reportRow.version) as Record<string, unknown> | undefined;

  res.json({
    investigationId: id,
    version: reportRow.version,
    storedCommitmentHash: reportRow.report_hash,
    recomputedKeccak256: recomputedHash,
    matchesStoredCommitment,
    onchainRecord: onchain || null,
  });
});

// Submit Investigation Request (Creates AWAITING_PAYMENT state + payment intent; NEVER runs AI yet)
app.post("/api/v1/investigations", requireAuth, rateLimit(20, 60_000), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(5).max(180),
    claim: z.string().min(10).max(2000),
    projectName: z.string().min(2).max(120),
    websiteUrl: z.string().url().optional().or(z.literal("")),
    contractAddress: z
      .string()
      .refine((v) => !v || isAddress(v), "Invalid EVM smart contract address")
      .optional()
      .or(z.literal("")),
    targetNetwork: z.string().max(80).optional().or(z.literal("")),
    category: z.enum([
      "Project legitimacy",
      "Smart contract audit verification",
      "Partnership verification",
      "Funding and investment claims",
      "Token supply and utility claims",
      "Protocol activity and exploit claims",
      "Custom Web3 claim investigations",
    ]),
    isPublic: z.boolean().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid investigation input." });
    return;
  }

  const user = req.authUser!;
  const id = `inv-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO investigations (
      id, user_id, wallet_address, title, raw_claim, project_name, website_url,
      contract_address, target_network, category, status, current_stage, is_public, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_PAYMENT', 'REQUEST_SUBMITTED', ?, ?)`
  ).run(
    id,
    user.userId,
    user.walletAddress,
    parsed.data.title.trim(),
    parsed.data.claim.trim(),
    parsed.data.projectName.trim(),
    parsed.data.websiteUrl || null,
    parsed.data.contractAddress || null,
    parsed.data.targetNetwork || "X Layer Testnet (1952)",
    parsed.data.category,
    parsed.data.isPublic === false ? 0 : 1,
    now
  );

  const paymentIntent = createPaymentIntentForInvestigation({
    investigationId: id,
    userId: user.userId,
    walletAddress: user.walletAddress,
  });

  res.status(201).json({
    investigationId: id,
    status: "AWAITING_PAYMENT",
    currentStage: "REQUEST_SUBMITTED",
    paymentIntent,
  });
});

// Get Investigation Progress & Payment Status
app.get("/api/v1/investigations/:id", optionalAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const inv = db.prepare("SELECT * FROM investigations WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;

  if (!inv) {
    res.status(404).json({ error: "Investigation not found." });
    return;
  }

  if (
    Number(inv.is_public) !== 1 &&
    inv.wallet_address !== req.authUser?.walletAddress
  ) {
    res.status(403).json({ error: "Access denied." });
    return;
  }

  const paymentIntent = db
    .prepare("SELECT * FROM payment_intents WHERE investigation_id = ?")
    .get(id);
  const payment = db
    .prepare("SELECT * FROM payments WHERE investigation_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(id);
  const refund = db
    .prepare("SELECT * FROM refunds WHERE investigation_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(id);
  const agentRuns = db
    .prepare("SELECT * FROM agent_runs WHERE investigation_id = ? ORDER BY created_at ASC")
    .all(id);

  res.json({
    investigation: inv,
    paymentIntent: paymentIntent || null,
    payment: payment || null,
    refund: refund || null,
    agentRuns,
  });
});

// Verify X Layer Testnet (Chain ID 1952) vUSDT Payment and Trigger Multi-Agent Execution
app.post(
  "/api/v1/investigations/:id/verify-payment",
  requireAuth,
  rateLimit(25, 60_000),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const schema = z.object({
      mode: z.literal("XLAYER_TESTNET_TX").default("XLAYER_TESTNET_TX"),
      txHash: z.string().refine((v) => isHex(v) && v.length === 66, "Valid 32-byte X Layer Testnet transaction hash required."),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || `Valid X Layer Testnet ${VERINAS_CONFIG.tokenSymbol} transaction hash required.` });
      return;
    }

    const result = await verifyAndConfirmPayment({
      investigationId: id,
      walletAddress: req.authUser!.walletAddress,
      txHash: parsed.data.txHash,
      mode: parsed.data.mode,
    });

    if (!result.ok) {
      res.status(402).json(result);
      return;
    }

    const inv = db.prepare("SELECT status FROM investigations WHERE id = ?").get(id) as
      | { status: string }
      | undefined;

    if (inv && inv.status !== "COMPLETED" && inv.status !== "RUNNING") {
      db.prepare("UPDATE investigations SET status = 'RUNNING' WHERE id = ?").run(id);
      void executeInvestigationPipeline(id);
    }

    res.json(result);
  }
);

// Payment recovery / resume execution if paid earlier
app.post("/api/v1/investigations/:id/resume", requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const inv = db
    .prepare("SELECT id, wallet_address, status FROM investigations WHERE id = ?")
    .get(id) as { id: string; wallet_address: string; status: string } | undefined;

  if (!inv || inv.wallet_address !== req.authUser!.walletAddress) {
    res.status(404).json({ error: "Investigation not found for your wallet." });
    return;
  }

  const paid = db
    .prepare(
      "SELECT id FROM payments WHERE investigation_id = ? AND status IN ('CONFIRMED', 'CONSUMED') AND chain_id = 1952 AND verification_mode IN ('XLAYER_TESTNET_RPC', 'XLAYER_TESTNET_ESCROW_RPC') AND transaction_hash IS NOT NULL"
    )
    .get(id);

  if (!paid) {
    res.status(402).json({ error: `No confirmed X Layer Testnet ${VERINAS_CONFIG.tokenSymbol} payment found for this investigation.` });
    return;
  }

  if (inv.status === "COMPLETED") {
    res.json({ ok: true, status: "COMPLETED" });
    return;
  }

  db.prepare("UPDATE investigations SET status = 'RUNNING', error_message = NULL WHERE id = ?").run(id);
  void executeInvestigationPipeline(id);
  res.json({ ok: true, status: "RUNNING" });
});

// Record an X Layer Testnet VeriNasRegistry commitment tx after checking RPC receipt
app.post("/api/v1/investigations/:id/registry-commit", requireAuth, async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const schema = z.object({ txHash: z.string().refine((v) => isHex(v) && v.length === 66) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid 32-byte X Layer Testnet transaction hash required." });
    return;
  }

  try {
    const client = getXLayerClient();
    const chainId = await client.getChainId();
    if (chainId !== VERINAS_CONFIG.xlayerChainId) {
      res.status(400).json({ error: `RPC returned chain ID ${chainId}, expected ${VERINAS_CONFIG.xlayerChainId}.` });
      return;
    }

    const receipt = await client.getTransactionReceipt({
      hash: parsed.data.txHash as `0x${string}`,
    });
    if (receipt.status !== "success") {
      res.status(400).json({ error: "Registry transaction reverted on X Layer Testnet." });
      return;
    }

    if (
      VERINAS_CONFIG.registryContractAddress &&
      (receipt.to || "").toLowerCase() !== VERINAS_CONFIG.registryContractAddress.toLowerCase()
    ) {
      res.status(400).json({ error: "Transaction does not target the configured VeriNasRegistry testnet contract." });
      return;
    }

    db.prepare(
      `UPDATE onchain_records
       SET transaction_hash = ?, block_number = ?, publisher_address = ?, commitment_status = 'ANCHORED_ON_XLAYER_TESTNET'
       WHERE investigation_id = ?`
    ).run(
      parsed.data.txHash.toLowerCase(),
      Number(receipt.blockNumber),
      receipt.from.toLowerCase(),
      id
    );

    logAudit(req.authUser!.walletAddress, "REGISTRY_COMMIT_VERIFIED", id, {
      txHash: parsed.data.txHash,
      blockNumber: Number(receipt.blockNumber),
      chainId: VERINAS_CONFIG.xlayerChainId,
    });

    res.json({
      ok: true,
      txHash: parsed.data.txHash,
      blockNumber: Number(receipt.blockNumber),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Could not verify registry transaction on X Layer RPC.",
    });
  }
});

// Real-time SSE progress stream
app.get("/api/v1/investigations/:id/stream", (req, res) => {
  const id = String(req.params.id);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const inv = db
    .prepare("SELECT status, current_stage FROM investigations WHERE id = ?")
    .get(id) as { status: string; current_stage: string } | undefined;

  res.write(
    `data: ${JSON.stringify({
      type: "snapshot",
      investigationId: id,
      status: inv?.status || "UNKNOWN",
      stage: inv?.current_stage || "REQUEST_SUBMITTED",
      timestamp: new Date().toISOString(),
    })}\n\n`
  );

  const unsubscribe = subscribeInvestigationStream(id, (payload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  });

  const keepAlive = setInterval(() => {
    res.write(": ping\n\n");
  }, 15000);

  req.on("close", () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

// Saved Reports
app.get("/api/v1/saved-reports", requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT s.created_at as saved_at, i.id, i.title, i.project_name, i.category, i.completed_at,
              r.assessment, r.confidence_score, r.report_hash
       FROM saved_reports s
       JOIN investigations i ON i.id = s.investigation_id
       LEFT JOIN report_versions r ON r.investigation_id = i.id AND r.version = (
         SELECT MAX(version) FROM report_versions WHERE investigation_id = i.id
       )
       WHERE s.user_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(req.authUser!.userId);
  res.json({ savedReports: rows });
});

app.post("/api/v1/saved-reports/:id", requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const exists = db.prepare("SELECT id FROM investigations WHERE id = ?").get(id);
  if (!exists) {
    res.status(404).json({ error: "Report not found." });
    return;
  }
  db.prepare(
    "INSERT OR IGNORE INTO saved_reports (id, user_id, wallet_address, investigation_id, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(
    crypto.randomUUID(),
    req.authUser!.userId,
    req.authUser!.walletAddress,
    id,
    new Date().toISOString()
  );
  res.json({ saved: true });
});

app.delete("/api/v1/saved-reports/:id", requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  db.prepare("DELETE FROM saved_reports WHERE user_id = ? AND investigation_id = ?").run(
    req.authUser!.userId,
    id
  );
  res.json({ saved: false });
});

// Payment & Refund History
app.get("/api/v1/payments/history", requireAuth, (req: AuthenticatedRequest, res) => {
  const wallet = req.authUser!.walletAddress;
  const intents = db
    .prepare(
      `SELECT pi.*, i.title as investigation_title, i.status as investigation_status
       FROM payment_intents pi
       JOIN investigations i ON i.id = pi.investigation_id
       WHERE pi.wallet_address = ?
       ORDER BY pi.created_at DESC`
    )
    .all(wallet);

  const payments = db
    .prepare(
      `SELECT p.*, i.title as investigation_title
       FROM payments p
       JOIN investigations i ON i.id = p.investigation_id
       WHERE p.wallet_address = ?
       ORDER BY p.created_at DESC`
    )
    .all(wallet);

  const refunds = db
    .prepare(
      `SELECT r.*, i.title as investigation_title
       FROM refunds r
       JOIN investigations i ON i.id = r.investigation_id
       WHERE r.wallet_address = ?
       ORDER BY r.created_at DESC`
    )
    .all(wallet);

  res.json({ intents, payments, refunds });
});

// Authorized Admin Fixed Price Update
app.post("/api/v1/admin/price", requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ priceUsdt0: z.string().regex(/^\d+(\.\d{1,6})?$/) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `Provide a valid ${VERINAS_CONFIG.tokenSymbol} decimal amount (e.g. 5.00).` });
    return;
  }
  try {
    setFixedPriceConfig(parsed.data.priceUsdt0, req.authUser!.walletAddress);
    res.json({ updated: true, pricing: getFixedPriceConfig() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update price." });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === "true" ? false : { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  httpServer.listen(VERINAS_CONFIG.port, "0.0.0.0", () => {
    console.log(
      `VeriNas server running on http://0.0.0.0:${VERINAS_CONFIG.port} (X Layer Chain ${VERINAS_CONFIG.xlayerChainId})`
    );
  });
}

startServer();
