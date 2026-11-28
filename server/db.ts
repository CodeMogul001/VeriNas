import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { keccak256, toHex } from "viem";
import { VERINAS_CONFIG, usdt0ToRawUnits } from "./config.ts";

const DATA_DIR = path.resolve(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, "verinas.db");
export const db = new Database(DB_PATH);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'user',
      display_name TEXT,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_nonces (
      nonce TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT
    );

    CREATE TABLE IF NOT EXISTS investigations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      wallet_address TEXT NOT NULL,
      title TEXT NOT NULL,
      raw_claim TEXT NOT NULL,
      normalized_claim TEXT,
      project_name TEXT NOT NULL,
      website_url TEXT,
      contract_address TEXT,
      target_network TEXT,
      category TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT',
      current_stage TEXT NOT NULL DEFAULT 'REQUEST_SUBMITTED',
      is_public INTEGER NOT NULL DEFAULT 1,
      error_message TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_investigations_user ON investigations(user_id);
    CREATE INDEX IF NOT EXISTS idx_investigations_status ON investigations(status);
    CREATE INDEX IF NOT EXISTS idx_investigations_category ON investigations(category);

    CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      original_claim TEXT NOT NULL,
      normalized_claim TEXT NOT NULL,
      claim_type TEXT NOT NULL,
      entities_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS evidence (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      source_url TEXT NOT NULL,
      source_domain TEXT NOT NULL,
      source_type TEXT NOT NULL,
      stance TEXT NOT NULL,
      reliability_score REAL NOT NULL,
      retrieved_at TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      raw_content_location TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_evidence_inv ON evidence(investigation_id);

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      agent_name TEXT NOT NULL,
      status TEXT NOT NULL,
      model_version TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      summary TEXT,
      raw_output_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_agent_runs_inv ON agent_runs(investigation_id);

    CREATE TABLE IF NOT EXISTS findings (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      agent_name TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      severity_or_weight TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS evidence_links (
      id TEXT PRIMARY KEY,
      evidence_id TEXT NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
      finding_id TEXT NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
      relation_type TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_versions (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      assessment TEXT NOT NULL,
      confidence_score REAL NOT NULL,
      confidence_breakdown_json TEXT NOT NULL,
      executive_summary TEXT NOT NULL,
      limitations_json TEXT NOT NULL,
      unresolved_questions_json TEXT NOT NULL,
      report_json TEXT NOT NULL,
      report_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(investigation_id, version)
    );

    CREATE TABLE IF NOT EXISTS onchain_records (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      report_version INTEGER NOT NULL,
      chain_id INTEGER NOT NULL,
      registry_contract TEXT,
      transaction_hash TEXT,
      publisher_address TEXT,
      block_number INTEGER,
      commitment_status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_intents (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL UNIQUE REFERENCES investigations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      wallet_address TEXT NOT NULL,
      payment_reference TEXT NOT NULL UNIQUE,
      token_address TEXT NOT NULL,
      expected_amount_raw TEXT NOT NULL,
      expected_amount_display TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      payment_intent_id TEXT NOT NULL REFERENCES payment_intents(id),
      payment_reference TEXT NOT NULL UNIQUE,
      wallet_address TEXT NOT NULL,
      token_address TEXT NOT NULL,
      amount_raw TEXT NOT NULL,
      amount_display TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      transaction_hash TEXT UNIQUE,
      block_number INTEGER,
      verification_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      confirmed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL REFERENCES payments(id),
      investigation_id TEXT NOT NULL REFERENCES investigations(id),
      wallet_address TEXT NOT NULL,
      amount_raw TEXT NOT NULL,
      amount_display TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL,
      transaction_hash TEXT,
      created_at TEXT NOT NULL,
      processed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS usage_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      investigation_id TEXT,
      event_type TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      wallet_address TEXT NOT NULL,
      investigation_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, investigation_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_wallet TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const now = new Date().toISOString();
  const existingPrice = db
    .prepare("SELECT value FROM app_config WHERE key = 'fixed_price_usdt0'")
    .get() as { value: string } | undefined;

  if (!existingPrice) {
    db.prepare(
      "INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?)"
    ).run("fixed_price_usdt0", VERINAS_CONFIG.defaultFixedPriceUsdt0, now);
  } else if (existingPrice.value === "0.10" && VERINAS_CONFIG.defaultFixedPriceUsdt0 !== "0.10") {
    const adminOverride = db
      .prepare("SELECT id FROM audit_logs WHERE action = 'ADMIN_UPDATE_FIXED_PRICE' LIMIT 1")
      .get();
    if (!adminOverride) {
      db.prepare(
        "UPDATE app_config SET value = ?, updated_at = ? WHERE key = 'fixed_price_usdt0'"
      ).run(VERINAS_CONFIG.defaultFixedPriceUsdt0, now);
    }
  }
}

export function getFixedPriceConfig(): {
  display: string;
  raw: string;
  decimals: number;
  tokenAddress: string;
  chainId: number;
} {
  const row = db
    .prepare("SELECT value FROM app_config WHERE key = 'fixed_price_usdt0'")
    .get() as { value: string } | undefined;
  const display = row?.value || VERINAS_CONFIG.defaultFixedPriceUsdt0;
  return {
    display,
    raw: usdt0ToRawUnits(display, VERINAS_CONFIG.usdt0Decimals).toString(),
    decimals: VERINAS_CONFIG.usdt0Decimals,
    tokenAddress: VERINAS_CONFIG.usdt0ContractAddress,
    chainId: VERINAS_CONFIG.xlayerChainId,
  };
}

export function setFixedPriceConfig(newPriceDisplay: string, actorWallet: string) {
  const raw = usdt0ToRawUnits(newPriceDisplay, VERINAS_CONFIG.usdt0Decimals);
  if (raw <= 0n) {
    throw new Error("Fixed price must be greater than zero.");
  }
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO app_config (key, value, updated_at) VALUES ('fixed_price_usdt0', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).run(newPriceDisplay, now);

  db.prepare(
    "INSERT INTO audit_logs (id, actor_wallet, action, target_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(
    crypto.randomUUID(),
    actorWallet.toLowerCase(),
    "ADMIN_UPDATE_FIXED_PRICE",
    "fixed_price_usdt0",
    JSON.stringify({ newPriceDisplay, rawUnits: raw.toString() }),
    now
  );
}

export function logAudit(
  actorWallet: string,
  action: string,
  targetId: string | null,
  details: Record<string, unknown>
) {
  db.prepare(
    "INSERT INTO audit_logs (id, actor_wallet, action, target_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(
    crypto.randomUUID(),
    actorWallet.toLowerCase(),
    action,
    targetId,
    JSON.stringify(details),
    new Date().toISOString()
  );
}

export function canonicalHashReport(payload: unknown): `0x${string}` {
  const sortObject = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortObject);
    if (value !== null && typeof value === "object") {
      return Object.keys(value as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = sortObject((value as Record<string, unknown>)[k]);
          return acc;
        }, {});
    }
    return value;
  };
  const canonicalJson = JSON.stringify(sortObject(payload));
  return keccak256(toHex(canonicalJson));
}

export function seedPublicReferenceReports() {
  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM investigations WHERE id LIKE 'seed-%'")
    .get() as { cnt: number };
  if (existing.cnt > 0) return;

  const now = "2026-11-20T10:15:00.000Z";
  const systemWallet = "0x0000000000000000000000000000000000000001";
  const systemUserId = "user-verinas-seed";

  db.prepare(
    "INSERT OR IGNORE INTO users (id, wallet_address, role, display_name, created_at, last_seen_at) VALUES (?, ?, 'researcher', 'VeriNas Reference Desk', ?, ?)"
  ).run(systemUserId, systemWallet, now, now);

  const seeds = [
    {
      id: "seed-aave-v3-audit-001",
      title: "Aave V3 Pool Proxy Implementation & Multi-Firm Security Audits",
      raw_claim:
        "Has Aave V3 Core Pool (0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2) on Ethereum undergone independent security audits covering its deployed proxy implementation?",
      normalized_claim:
        "Verify whether the Aave V3 Pool contract deployed at 0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2 on Ethereum Mainnet corresponds to published OpenZeppelin, Trail of Bits, ABDK, and Certora security audit reports.",
      project_name: "Aave V3",
      website_url: "https://aave.com/security",
      contract_address: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
      target_network: "Ethereum Mainnet (1)",
      category: "Smart contract audit verification",
      assessment: "Supported",
      confidence_score: 95.1,
      breakdown: {
        authenticity: 97,
        relevance: 98,
        corroboration: 95,
        temporalValidity: 92,
        onchainCorrespondence: 96,
        evidenceIntegrity: 90,
        onchainApplicable: true,
        methodologyNote:
          "Weighted sum across 6 verification criteria (20/20/20/10/20/10). Represents strength of available public & on-chain evidence, not an absolute truth guarantee.",
      },
      executive_summary:
        "Direct EVM RPC inspection and cross-referenced security repositories confirm that 0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2 is an active EIP-1967 proxy controlled by Aave Governance V3, and the v3-core codebase underwent formal audits by Trail of Bits, ABDK, OpenZeppelin, PeckShield, and Certora.",
      limitations: [
        "Governance proposals can upgrade proxy implementations after initial launch audits; each upgrade requires separate audit review.",
      ],
      unresolved: [
        "Verify whether subsequent asset-listing risk parameter proposals match current reserve configurations.",
      ],
      evidence: [
        {
          url: "https://aave.com/security",
          domain: "aave.com",
          type: "Official Documentation",
          stance: "supporting",
          reliability: 0.96,
          excerpt:
            "Aave security documentation indexes formal verification and multi-firm audit reports for Aave V3 core contracts and governance.",
        },
        {
          url: "https://etherscan.io/address/0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
          domain: "etherscan.io",
          type: "On-Chain Explorer",
          stance: "supporting",
          reliability: 0.97,
          excerpt:
            "Verified EIP-1967 transparent/immutable-admin proxy contract for Aave V3 Pool on Ethereum Mainnet.",
        },
      ],
      findings: [
        {
          agent: "ChainTrace",
          category: "On-Chain Inspection",
          title: "EIP-1967 Proxy & Active Implementation Verified",
          detail:
            "RPC storage slot inspection confirmed active EIP-1967 proxy pointing to verified Aave V3 Pool implementation bytecode.",
          weight: "High Correspondence",
        },
        {
          agent: "Verifier",
          category: "Audit Corroboration",
          title: "Multi-Firm Security Reviews Confirmed",
          detail:
            "Independent audit reports from OpenZeppelin, Trail of Bits, ABDK, and Certora cover Aave V3 Core.",
          weight: "High Confidence",
        },
      ],
    },
    {
      id: "seed-uniswap-v3-audit-002",
      title: "Uniswap V3 Core Audit Scope vs Mainnet Factory Deployment",
      raw_claim:
        "Has Uniswap V3 Core Factory (0x1F98431c8aD98523631AE4a59f267346ea31F984) been formally audited with matching deployed bytecode?",
      normalized_claim:
        "Verify whether Uniswap V3 Core smart contracts deployed at 0x1F98431c8aD98523631AE4a59f267346ea31F984 on Ethereum Mainnet correspond to published ABDK and Trail of Bits audit reports.",
      project_name: "Uniswap V3 Core",
      website_url: "https://github.com/Uniswap/v3-core",
      contract_address: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
      target_network: "Ethereum Mainnet (1)",
      category: "Smart contract audit verification",
      assessment: "Supported",
      confidence_score: 96.0,
      breakdown: {
        authenticity: 98,
        relevance: 97,
        corroboration: 96,
        temporalValidity: 90,
        onchainCorrespondence: 97,
        evidenceIntegrity: 96,
        onchainApplicable: true,
        methodologyNote:
          "Weighted sum across 6 verification criteria. Immutable deployment verified against multiple independent audit firms.",
      },
      executive_summary:
        "Both Trail of Bits (March 2021) and ABDK Consulting published formal security audits of the Uniswap v3-core repository commits corresponding to the immutable UniswapV3Factory deployed at 0x1F98431c8aD98523631AE4a59f267346ea31F984.",
      limitations: [
        "Audits cover core and periphery commit hashes at launch; third-party integrations or custom hooks sit outside core audit scope.",
      ],
      unresolved: [],
      evidence: [
        {
          url: "https://github.com/Uniswap/v3-core/tree/main/audits",
          domain: "github.com",
          type: "Audit Repository",
          stance: "supporting",
          reliability: 0.97,
          excerpt:
            "Public archive containing ABDK, Trail of Bits, and ConsenSys Diligence PDF reports scoped to v3-core commit hashes.",
        },
        {
          url: "https://etherscan.io/address/0x1F98431c8aD98523631AE4a59f267346ea31F984",
          domain: "etherscan.io",
          type: "On-Chain Explorer",
          stance: "supporting",
          reliability: 0.98,
          excerpt:
            "Verified immutable UniswapV3Factory source code deployed on Ethereum Mainnet without proxy upgradeability.",
        },
      ],
      findings: [
        {
          agent: "Verifier",
          category: "Scope Alignment",
          title: "Commit Hash & Contract Immutability Match",
          detail:
            "Audited v3-core contracts match verified Etherscan source; factory is non-upgradeable.",
          weight: "High Confidence",
        },
        {
          agent: "Sentinel",
          category: "Adversarial Check",
          title: "Periphery vs Core Scope Boundary",
          detail:
            "Verified that claim specifically asks about Core Factory rather than deprecated periphery routers.",
          weight: "Note",
        },
      ],
    },
    {
      id: "seed-unverified-partnership-003",
      title: "Unconfirmed Tier-1 Cloud & Layer-2 Strategic Partnership Claim",
      raw_claim:
        "Did NexusYield Protocol sign an exclusive institutional liquidity partnership with OKX X Layer Foundation in Q4?",
      normalized_claim:
        "Investigate whether NexusYield Protocol holds a verified institutional liquidity partnership announced or corroborated by OKX / X Layer official channels.",
      project_name: "NexusYield Protocol",
      website_url: "https://www.okx.com/xlayer",
      contract_address: "",
      target_network: "X Layer Testnet (1952)",
      category: "Partnership verification",
      assessment: "Contradicted",
      confidence_score: 79.5,
      breakdown: {
        authenticity: 82,
        relevance: 85,
        corroboration: 72,
        temporalValidity: 84,
        onchainCorrespondence: 0,
        evidenceIntegrity: 76,
        onchainApplicable: false,
        methodologyNote:
          "On-chain verification not applicable to off-chain partnership MOU claims; 20% weight redistributed across Authenticity, Relevance, Corroboration, Temporal Validity, and Evidence Integrity.",
      },
      executive_summary:
        "Official X Layer ecosystem directories and announcements contain zero corroboration of an exclusive institutional partnership with NexusYield Protocol. Third-party press releases rely solely on self-published blog posts, contradicting claims of foundation endorsement.",
      limitations: [
        "Private non-public bilateral NDAs cannot be observed from public channels.",
      ],
      unresolved: [
        "Whether any permissionless grant application was submitted without public approval.",
      ],
      evidence: [
        {
          url: "https://www.okx.com/xlayer/ecosystem",
          domain: "okx.com",
          type: "Official Ecosystem Directory",
          stance: "contradicting",
          reliability: 0.93,
          excerpt:
            "X Layer ecosystem registry and official announcement feed show no listing or endorsement for NexusYield Protocol.",
        },
      ],
      findings: [
        {
          agent: "Sentinel",
          category: "Misleading Attribution",
          title: "One-Sided Press Release Detected",
          detail:
            "Claim originates from non-corroborated promotional posts using X Layer branding without mutual confirmation from official X Layer accounts.",
          weight: "High Severity",
        },
      ],
    },
  ];

  const insertInv = db.prepare(`
    INSERT INTO investigations (
      id, user_id, wallet_address, title, raw_claim, normalized_claim,
      project_name, website_url, contract_address, target_network, category,
      status, current_stage, is_public, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', 'REPORT_PUBLISHED', 1, ?, ?)
  `);

  const insertClaim = db.prepare(`
    INSERT INTO claims (id, investigation_id, original_claim, normalized_claim, claim_type, entities_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEv = db.prepare(`
    INSERT INTO evidence (id, investigation_id, source_url, source_domain, source_type, stance, reliability_score, retrieved_at, excerpt, content_hash, raw_content_location, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertFinding = db.prepare(`
    INSERT INTO findings (id, investigation_id, agent_name, category, title, detail, severity_or_weight, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertReport = db.prepare(`
    INSERT INTO report_versions (id, investigation_id, version, assessment, confidence_score, confidence_breakdown_json, executive_summary, limitations_json, unresolved_questions_json, report_json, report_hash, created_at)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertOnchain = db.prepare(`
    INSERT INTO onchain_records (id, investigation_id, report_version, chain_id, registry_contract, transaction_hash, publisher_address, block_number, commitment_status, created_at)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const s of seeds) {
      insertInv.run(
        s.id,
        systemUserId,
        systemWallet,
        s.title,
        s.raw_claim,
        s.normalized_claim,
        s.project_name,
        s.website_url,
        s.contract_address || null,
        s.target_network,
        s.category,
        now,
        now
      );

      insertClaim.run(
        `claim-${s.id}`,
        s.id,
        s.raw_claim,
        s.normalized_claim,
        s.category,
        JSON.stringify({ project: s.project_name, contractAddress: s.contract_address || null }),
        now
      );

      for (const [idx, ev] of s.evidence.entries()) {
        const contentHash = keccak256(toHex(`${ev.url}|${ev.excerpt}`));
        insertEv.run(
          `ev-${s.id}-${idx}`,
          s.id,
          ev.url,
          ev.domain,
          ev.type,
          ev.stance,
          ev.reliability,
          now,
          ev.excerpt,
          contentHash,
          `local://evidence/${s.id}/${idx}`,
          now
        );
      }

      for (const [idx, f] of s.findings.entries()) {
        insertFinding.run(
          `find-${s.id}-${idx}`,
          s.id,
          f.agent,
          f.category,
          f.title,
          f.detail,
          f.weight,
          now
        );
      }

      for (const agentName of ["Scout", "ChainTrace", "Verifier", "Sentinel", "Synthesis"]) {
        db.prepare(
          "INSERT INTO agent_runs (id, investigation_id, agent_name, status, model_version, duration_ms, summary, raw_output_json, created_at, completed_at) VALUES (?, ?, ?, 'COMPLETED', 'gemini-4-hydrogen', 1420, ?, '{}', ?, ?)"
        ).run(
          `run-${s.id}-${agentName.toLowerCase()}`,
          s.id,
          agentName,
          `${agentName} completed structured verification pass for ${s.project_name}.`,
          now,
          now
        );
      }

      const canonicalPayload = {
        investigationId: s.id,
        version: 1,
        title: s.title,
        originalClaim: s.raw_claim,
        normalizedClaim: s.normalized_claim,
        assessment: s.assessment,
        confidenceScore: s.confidence_score,
        executiveSummary: s.executive_summary,
        evidence: s.evidence,
        findings: s.findings,
        limitations: s.limitations,
        unresolvedQuestions: s.unresolved,
        publishedAt: now,
      };
      const reportHash = canonicalHashReport(canonicalPayload);

      insertReport.run(
        `rep-${s.id}-v1`,
        s.id,
        s.assessment,
        s.confidence_score,
        JSON.stringify(s.breakdown),
        s.executive_summary,
        JSON.stringify(s.limitations),
        JSON.stringify(s.unresolved),
        JSON.stringify(canonicalPayload),
        reportHash,
        now
      );

      insertOnchain.run(
        `onchain-${s.id}`,
        s.id,
        VERINAS_CONFIG.xlayerChainId,
        VERINAS_CONFIG.registryContractAddress || "PENDING_REGISTRY_DEPLOYMENT",
        null,
        systemWallet,
        null,
        "HASH_COMMITTED_LOCAL_READY_FOR_XLAYER_TESTNET",
        now
      );
    }
  });

  tx();
}
