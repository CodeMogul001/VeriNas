export type InvestigationCategory =
  | "Project legitimacy"
  | "Smart contract audit verification"
  | "Partnership verification"
  | "Funding and investment claims"
  | "Token supply and utility claims"
  | "Protocol activity and exploit claims"
  | "Custom Web3 claim investigations";

export type VerdictLabel =
  | "Supported"
  | "Partially Supported"
  | "Contradicted"
  | "Unverified"
  | "Developing";

export interface VeriNasPublicConfig {
  chainId: number;
  networkName: string;
  isTestnet: boolean;
  nativeGasToken: string;
  tokenSymbol: string;
  rpcUrl: string;
  altRpcUrl?: string;
  explorerUrl: string;
  usdt0ContractAddress: `0x${string}` | null;
  usdt0Decimals: number;
  fixedPriceDisplay: string;
  fixedPriceRaw: string;
  paymentsContract: string | null;
  registryContract: string | null;
  treasuryAddress: `0x${string}` | null;
  allowTestnetEscrow: boolean;
  okbFaucetUrl: string;
  testnetNotice: string;
  paymentReady: boolean;
  configErrors?: string[];
  missingConfig?: string[];
}

export interface AuthUser {
  userId: string;
  walletAddress: string;
  role: string;
}

export interface WalletBalances {
  chainId: number;
  okbBalance: string;
  usdt0Balance: string;
  usdt0Raw: string;
  tokenSymbol: string;
  tokenConfigured: boolean;
  faucetEligible: boolean | null;
  faucetNextClaimAt: number | null;
  rpcReachable: boolean;
  latestBlock: number | null;
  error?: string;
}

export interface ConfidenceBreakdown {
  authenticity: number;
  relevance: number;
  corroboration: number;
  temporalValidity: number;
  onchainCorrespondence: number;
  evidenceIntegrity: number;
  onchainApplicable: boolean;
  methodologyNote: string;
}

export interface EvidenceRecord {
  id: string;
  investigation_id: string;
  source_url: string;
  source_domain: string;
  source_type: string;
  stance: "supporting" | "contradicting" | "neutral";
  reliability_score: number;
  retrieved_at: string;
  excerpt: string;
  content_hash: string;
}

export interface FindingRecord {
  id: string;
  investigation_id: string;
  agent_name: string;
  category: string;
  title: string;
  detail: string;
  severity_or_weight: string;
  created_at: string;
}

export interface AgentRunRecord {
  id: string;
  investigation_id: string;
  agent_name: string;
  status: string;
  model_version: string;
  duration_ms: number;
  summary: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface OnchainRecord {
  id: string;
  investigation_id: string;
  report_version: number;
  chain_id: number;
  registry_contract: string | null;
  transaction_hash: string | null;
  publisher_address: string | null;
  block_number: number | null;
  commitment_status: string;
  created_at: string;
}

export interface ReportDetailResponse {
  investigation: {
    id: string;
    wallet_address: string;
    title: string;
    raw_claim: string;
    normalized_claim: string | null;
    project_name: string;
    website_url: string | null;
    contract_address: string | null;
    target_network: string | null;
    category: InvestigationCategory;
    status: string;
    current_stage: string;
    is_public: number;
    error_message: string | null;
    created_at: string;
    completed_at: string | null;
  };
  report: {
    id: string;
    version: number;
    assessment: VerdictLabel;
    confidence_score: number;
    confidenceBreakdown: ConfidenceBreakdown;
    executive_summary: string;
    limitations: string[];
    unresolvedQuestions: string[];
    canonicalPayload: Record<string, unknown>;
    report_hash: `0x${string}`;
    created_at: string;
  } | null;
  evidence: EvidenceRecord[];
  findings: FindingRecord[];
  agentRuns: AgentRunRecord[];
  onchainRecords: OnchainRecord[];
  payment: {
    payment_reference: string;
    amount_display: string;
    token_address: string;
    chain_id: number;
    transaction_hash: string | null;
    block_number: number | null;
    verification_mode: string;
    status: string;
    confirmed_at: string | null;
  } | null;
  isSaved: boolean;
}

export interface PaymentIntentData {
  intentId: string;
  paymentReference: `0x${string}`;
  investigationIdHash?: `0x${string}`;
  tokenAddress: string;
  tokenSymbol?: string;
  expectedAmountRaw: string;
  expectedAmountDisplay: string;
  chainId: number;
  paymentsContract: string | null;
  treasuryAddress: string;
  allowTestnetEscrow?: boolean;
  expiresAt: string;
  status: string;
}
