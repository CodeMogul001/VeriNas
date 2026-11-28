import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Loader2,
  AlertTriangle,
  Wallet,
  RotateCcw,
  ExternalLink,
  Droplets,
} from "lucide-react";
import { api } from "../lib/api";
import {
  claimXLayerTestTokenFaucet,
  executeXLayerTestnetPayment,
  XLAYER_TESTNET_CHAIN_ID,
} from "../lib/wallet";
import type {
  AuthUser,
  InvestigationCategory,
  PaymentIntentData,
  VeriNasPublicConfig,
  WalletBalances,
} from "../types";
import { formatShortAddress } from "./VerdictLabel";

const CATEGORIES: InvestigationCategory[] = [
  "Project legitimacy",
  "Smart contract audit verification",
  "Partnership verification",
  "Funding and investment claims",
  "Token supply and utility claims",
  "Protocol activity and exploit claims",
  "Custom Web3 claim investigations",
];

const WORKFLOW_STAGES = [
  { key: "REQUEST_SUBMITTED", label: "Request submitted" },
  { key: "PAYMENT_VERIFIED", label: "Payment verified" },
  { key: "EVIDENCE_DISCOVERY", label: "Evidence discovery (Scout)" },
  { key: "BLOCKCHAIN_VERIFICATION", label: "Blockchain verification (ChainTrace)" },
  { key: "SOURCE_VERIFICATION", label: "Source verification (Verifier)" },
  { key: "ADVERSARIAL_REVIEW", label: "Adversarial review (Sentinel)" },
  { key: "INTELLIGENCE_SYNTHESIS", label: "Intelligence synthesis (Synthesis)" },
  { key: "REPORT_PUBLISHED", label: "Report publication & hash commitment" },
];

interface AuditDemoScenario {
  category: InvestigationCategory;
  title: string;
  projectName: string;
  claim: string;
  websiteUrl: string;
  contractAddress: string;
  targetNetwork: string;
}

const AUDIT_DEMO_SCENARIOS: AuditDemoScenario[] = [
  {
    category: "Smart contract audit verification",
    title: "Verify Aave V3 Pool Deployment & Audit Scope on Ethereum",
    projectName: "Aave V3",
    claim:
      "Has Aave V3 Pool contract 0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2 been formally audited and does its deployed proxy state match official Aave governance security documentation?",
    websiteUrl: "https://aave.com/security",
    contractAddress: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Smart contract audit verification",
    title: "Lido stETH Core Contract Audits & Upgradeability Check",
    projectName: "Lido Finance",
    claim:
      "Have Lido's Ethereum liquid staking contract (0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84) and V2 staking router undergone independent security audits covering current proxy implementations?",
    websiteUrl: "https://docs.lido.fi/security/audits/",
    contractAddress: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Smart contract audit verification",
    title: "MakerDAO Multi-Collateral Dai Pause & Governance Audits",
    projectName: "MakerDAO",
    claim:
      "Does MakerDAO's Ethereum DAI stablecoin contract (0x6B175474E89094C44Da98b954EedeAC495271d0F) implement non-upgradeable ERC-20 token logic verified by independent Trail of Bits and PeckShield audits?",
    websiteUrl: "https://security.makerdao.com",
    contractAddress: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Smart contract audit verification",
    title: "Compound III (Comet) cUSDCv3 Audit Scope & Deployment",
    projectName: "Compound III",
    claim:
      "Does Compound III's Ethereum cUSDCv3 Comet market (0xc3d688B66703497DAA19211EEdff47f25384cdc3) match published OpenZeppelin and ChainSecurity audit reports?",
    websiteUrl: "https://docs.compound.finance",
    contractAddress: "0xc3d688B66703497DAA19211EEdff47f25384cdc3",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Token supply and utility claims",
    title: "Ethena USDe Synthetic Dollar Audits & Smart Contract Controls",
    projectName: "Ethena Labs",
    claim:
      "Has Ethena's USDe token contract (0x4c9EDD5852cd905f086C759E8383e09bff1E68B3) been audited by multiple independent security firms and how are minting roles restricted?",
    websiteUrl: "https://docs.ethena.fi/solution-overview/audits",
    contractAddress: "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Project legitimacy",
    title: "Verify Circle Native USDC Contract Deployment on Base",
    projectName: "Circle USDC (Base)",
    claim:
      "Is 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on Base Mainnet the canonical native USDC issuer contract published by Circle rather than bridged USDbC?",
    websiteUrl: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
    contractAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    targetNetwork: "Base (8453)",
  },
  {
    category: "Protocol activity and exploit claims",
    title: "Curve Finance Vyper Compiler Reentrancy Incident & Pool Recovery",
    projectName: "Curve Finance",
    claim:
      "Did a Vyper compiler (0.2.15–0.3.0) reentrancy lock malfunction cause the July 2023 Curve Finance factory pool exploit, and were affected pools mitigated or recovered?",
    websiteUrl: "https://resources.curve.fi/base-features/security/",
    contractAddress: "",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Protocol activity and exploit claims",
    title: "Euler Finance V1 Exploit Post-Mortem & V2 Modular Audit Status",
    projectName: "Euler Finance",
    claim:
      "Following the 2023 Euler Finance V1 flash-loan exploit and fund recovery, was Euler V2 re-architected and audited by multiple security firms before mainnet launch?",
    websiteUrl: "https://docs.euler.finance/security/audits/",
    contractAddress: "",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Token supply and utility claims",
    title: "Arbitrum Native USDC vs Bridged USDC.e Contract Verification",
    projectName: "Arbitrum USDC",
    claim:
      "Does contract 0xaf88d065e77c8cC2239327C5EDb3A432268e5831 on Arbitrum One represent Circle's native 6-decimal USDC token with CCTP support?",
    websiteUrl: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
    contractAddress: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    targetNetwork: "Arbitrum One (42161)",
  },
  {
    category: "Smart contract audit verification",
    title: "Uniswap V3 Core Immutable Factory Bytecode & Audit Verification",
    projectName: "Uniswap V3",
    claim:
      "Is Uniswap V3 Core Factory at 0x1F98431c8aD98523631AE4a59f267346ea31F984 non-upgradeable and covered by formal Trail of Bits and ABDK audit reports?",
    websiteUrl: "https://github.com/Uniswap/v3-core",
    contractAddress: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Partnership verification",
    title: "Chainlink CCIP & SWIFT Cross-Chain Settlement Interoperability",
    projectName: "Chainlink",
    claim:
      "Has Chainlink publicly documented and tested cross-chain tokenized asset interoperability pilots with SWIFT and major financial market infrastructures?",
    websiteUrl: "https://chain.link/cross-chain",
    contractAddress: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
    targetNetwork: "Ethereum Mainnet (1)",
  },
  {
    category: "Funding and investment claims",
    title: "EigenLayer Series B Venture Funding & Restaking Audit Verification",
    projectName: "EigenLayer",
    claim:
      "Did Eigen Labs raise a $100M Series B led by Andreessen Horowitz (a16z) and publish independent smart contract audits for EigenLayer restaking contracts?",
    websiteUrl: "https://docs.eigenlayer.network/eigenlayer/security/audits",
    contractAddress: "",
    targetNetwork: "Ethereum Mainnet (1)",
  },
];

interface InvestigateViewProps {
  config: VeriNasPublicConfig | null;
  authUser: AuthUser | null;
  walletChainId: number | null;
  balances: WalletBalances | null;
  signerType: "injected" | "ephemeral" | null;
  activeInvestigationId: string | null;
  onSetActiveInvestigationId: (id: string | null) => void;
  onRefreshBalances: () => void;
  onConnectWallet: () => void;
  onSwitchToXLayer: () => void;
  onReportReady: (id: string) => void;
}

export function InvestigateView({
  config,
  authUser,
  walletChainId,
  balances,
  signerType,
  activeInvestigationId,
  onSetActiveInvestigationId,
  onRefreshBalances,
  onConnectWallet,
  onSwitchToXLayer,
  onReportReady,
}: InvestigateViewProps) {
  const [category, setCategory] = useState<InvestigationCategory>(
    "Smart contract audit verification"
  );
  const [title, setTitle] = useState("");
  const [projectName, setProjectName] = useState("");
  const [claim, setClaim] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [targetNetwork, setTargetNetwork] = useState("X Layer Testnet (1952)");
  const [isPublic, setIsPublic] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentData | null>(null);
  const [invState, setInvState] = useState<Record<string, unknown> | null>(null);
  const [agentRuns, setAgentRuns] = useState<Array<Record<string, unknown>>>([]);
  const [refundInfo, setRefundInfo] = useState<Record<string, unknown> | null>(null);

  const [payBusy, setPayBusy] = useState(false);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [txPhase, setTxPhase] = useState<"idle" | "pending" | "confirmed" | "failed">("idle");
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [payStatusMsg, setPayStatusMsg] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [manualTxHash, setManualTxHash] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);

  const demoQueueRef = useRef<number[]>([]);
  const lastDemoIdxRef = useRef<number | null>(null);

  const requiresContractFields =
    category === "Smart contract audit verification" ||
    category === "Token supply and utility claims" ||
    category === "Protocol activity and exploit claims" ||
    category === "Project legitimacy" ||
    category === "Custom Web3 claim investigations" ||
    Boolean(contractAddress);

  // Load existing investigation state if resuming
  useEffect(() => {
    setPayError(null);
    setPayStatusMsg(null);
    setManualTxHash("");
    setTxPhase("idle");
    setLastTxHash(null);

    if (!activeInvestigationId) {
      setPaymentIntent(null);
      setInvState(null);
      setAgentRuns([]);
      setRefundInfo(null);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const fetchState = () => {
      api
        .getInvestigationStatus(activeInvestigationId)
        .then((res) => {
          if (cancelled) return;
          setInvState(res.investigation);
          setAgentRuns(res.agentRuns);
          setRefundInfo(res.refund);
          const nextStatus = String(res.investigation?.status || "");
          if ((nextStatus === "COMPLETED" || nextStatus === "FAILED") && pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
          if (res.paymentIntent) {
            const pi = res.paymentIntent;
            setPaymentIntent({
              intentId: String(pi.id),
              paymentReference: String(pi.payment_reference) as `0x${string}`,
              tokenAddress: String(pi.token_address),
              tokenSymbol: config?.tokenSymbol || "vUSDT",
              expectedAmountRaw: String(pi.expected_amount_raw),
              expectedAmountDisplay: String(pi.expected_amount_display),
              chainId: Number(pi.chain_id),
              paymentsContract: config?.paymentsContract || null,
              treasuryAddress: config?.treasuryAddress || "",
              allowTestnetEscrow: config?.allowTestnetEscrow,
              expiresAt: String(pi.expires_at),
              status: String(pi.status),
            });
          }
        })
        .catch(() => {});
    };

    fetchState();
    pollTimer = setInterval(fetchState, 1500);

    const sse = new EventSource(`/api/v1/investigations/${activeInvestigationId}/stream`);
    sse.onmessage = () => {
      fetchState();
    };

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      sse.close();
    };
  }, [activeInvestigationId]);

  const loadExampleScenario = () => {
    if (demoQueueRef.current.length === 0) {
      const indices = AUDIT_DEMO_SCENARIOS.map((_, i) => i);
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      // Guarantee back-to-back clicks never repeat the same scenario
      if (lastDemoIdxRef.current !== null && indices[0] === lastDemoIdxRef.current && indices.length > 1) {
        [indices[0], indices[indices.length - 1]] = [indices[indices.length - 1], indices[0]];
      }
      demoQueueRef.current = indices;
    }

    const nextIdx = demoQueueRef.current.shift()!;
    lastDemoIdxRef.current = nextIdx;
    const scenario = AUDIT_DEMO_SCENARIOS[nextIdx];

    setFormError(null);
    setCategory(scenario.category);
    setTitle(scenario.title);
    setProjectName(scenario.projectName);
    setClaim(scenario.claim);
    setWebsiteUrl(scenario.websiteUrl);
    setContractAddress(scenario.contractAddress);
    setTargetNetwork(scenario.targetNetwork);
  };

  const handleSubmitDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!authUser) {
      onConnectWallet();
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createInvestigation({
        title,
        claim,
        projectName,
        websiteUrl: websiteUrl || undefined,
        contractAddress: contractAddress || undefined,
        targetNetwork: targetNetwork || undefined,
        category,
        isPublic,
      });
      setPaymentIntent(res.paymentIntent);
      onSetActiveInvestigationId(res.investigationId);
      setConfirmChecked(false);
      setPayError(null);
      setPayStatusMsg(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create investigation request.");
    } finally {
      setSubmitting(false);
    }
  };

  const tokenSymbol = config?.tokenSymbol || "vUSDT";
  const expectedChainId = config?.chainId || XLAYER_TESTNET_CHAIN_ID;
  const explorerBase = config?.explorerUrl || "https://www.okx.com/web3/explorer/xlayer-test";

  const handleClaimTestTokens = async () => {
    if (!config || !authUser) return;
    setPayError(null);
    setFaucetBusy(true);
    setTxPhase("pending");
    try {
      const txHash = await claimXLayerTestTokenFaucet({
        account: authUser.walletAddress as `0x${string}`,
        config,
        onStep: (msg) => setPayStatusMsg(msg),
      });
      setLastTxHash(txHash);
      setTxPhase("confirmed");
      setPayStatusMsg(`Claimed 10.00 ${tokenSymbol} test tokens on X Layer Testnet.`);
      onRefreshBalances();
    } catch (err) {
      setTxPhase("failed");
      setPayError(err instanceof Error ? err.message : "Test token faucet claim failed.");
    } finally {
      setFaucetBusy(false);
    }
  };

  const handlePayTestnetToken = async () => {
    if (!activeInvestigationId || !paymentIntent || !config || !authUser) return;
    setPayError(null);
    setPayBusy(true);
    setTxPhase("pending");
    try {
      const txHash = await executeXLayerTestnetPayment({
        account: authUser.walletAddress as `0x${string}`,
        config,
        paymentReference: paymentIntent.paymentReference,
        investigationIdHash: paymentIntent.investigationIdHash,
        amountRaw: BigInt(paymentIntent.expectedAmountRaw),
        onStep: (msg) => setPayStatusMsg(msg),
      });
      setLastTxHash(txHash);
      setManualTxHash(txHash);
      setPayStatusMsg(
        "Transaction confirmed on X Layer Testnet. Backend independently verifying RPC receipt..."
      );
      const verifyRes = await api.verifyPayment(activeInvestigationId, {
        mode: "XLAYER_TESTNET_TX",
        txHash,
      });
      setTxPhase("confirmed");
      setPayStatusMsg(verifyRes.message);
      onRefreshBalances();
    } catch (err) {
      setTxPhase("failed");
      setPayError(err instanceof Error ? err.message : "Payment transaction failed or rejected.");
    } finally {
      setPayBusy(false);
    }
  };

  const handleVerifyManualTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvestigationId) return;
    setPayError(null);
    setPayBusy(true);
    setTxPhase("pending");
    setLastTxHash(manualTxHash.trim());
    setPayStatusMsg(
      `Independently verifying transaction hash against X Layer Testnet RPC (Chain ${expectedChainId})...`
    );
    try {
      const verifyRes = await api.verifyPayment(activeInvestigationId, {
        mode: "XLAYER_TESTNET_TX",
        txHash: manualTxHash.trim(),
      });
      setTxPhase("confirmed");
      setPayStatusMsg(verifyRes.message);
      onRefreshBalances();
    } catch (err) {
      setTxPhase("failed");
      setPayError(err instanceof Error ? err.message : "Transaction verification failed.");
    } finally {
      setPayBusy(false);
    }
  };

  const status = String(invState?.status || "AWAITING_PAYMENT");
  const currentStage = String(invState?.current_stage || "REQUEST_SUBMITTED");
  const currentStageIdx = WORKFLOW_STAGES.findIndex((s) => s.key === currentStage);
  const wrongNetwork = Boolean(
    authUser &&
      signerType === "injected" &&
      walletChainId !== null &&
      walletChainId !== expectedChainId
  );

  // Active Investigation Payment & Progress View
  if (activeInvestigationId && invState) {
    const tokenReady = Boolean(config?.usdt0ContractAddress);
    const escrowEnabled = Boolean(config?.paymentsContract && config?.allowTestnetEscrow);

    return (
      <div className="space-y-6 max-w-4xl">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[13px] font-mono text-[#77788D] tech-wrap">
              Investigation ID: {activeInvestigationId}
            </div>
            <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A] mt-2 text-balance">
              {String(invState.title)}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => onSetActiveInvestigationId(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Request</span>
          </button>
        </div>

        {/* Payment Gate Panel (shown while AWAITING_PAYMENT) */}
        {status === "AWAITING_PAYMENT" && paymentIntent && (
          <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-6 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#E5E5EF] pb-4">
              <div className="space-y-1.5">
                <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
                  X Layer Testnet Payment Confirmation Required
                </h2>
                <p className="text-[15px] text-[#77788D] leading-[1.6]">
                  VeriNas accepts paid research only. AI investigation agents will not start until
                  the backend independently verifies your {tokenSymbol} test-token transaction on{" "}
                  <strong className="font-semibold text-[#24243A]">
                    X Layer Testnet (Chain {expectedChainId})
                  </strong>
                  {escrowEnabled ? " via Testnet Escrow contract." : "."}
                </p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <div className="text-[18px] font-mono font-semibold text-[#24243A] tabular-nums">
                  {paymentIntent.expectedAmountDisplay} {tokenSymbol}
                </div>
                <div className="text-[13px] text-[#77788D]">
                  Testnet Fee (OKB gas separate)
                </div>
              </div>
            </div>

            {!config?.paymentReady && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-md space-y-1.5 text-[14px] text-amber-900">
                <div className="font-semibold">Testnet Contracts Not Yet Deployed</div>
                <p className="text-[13px] leading-relaxed">
                  Deploy <code className="font-mono">VeriNasTestUSD</code> (vUSDT),{" "}
                  <code className="font-mono">VeriNasPayments</code>, and{" "}
                  <code className="font-mono">VeriNasRegistry</code> to X Layer Testnet using{" "}
                  <code className="font-mono">contracts/script/deploy-xlayer-testnet.ts</code> and
                  populate{" "}
                  <span className="font-mono">
                    {config?.missingConfig?.join(", ") || "USDT0_CONTRACT_ADDRESS"}
                  </span>{" "}
                  in <code className="font-mono">.env</code>.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-[13px] font-medium text-[#77788D]">
                  Payment Reference (bytes32)
                </div>
                <div className="text-[13px] font-mono text-[#24243A] break-all">
                  {paymentIntent.paymentReference}
                </div>
              </div>
              <div className="space-y-1 min-w-0">
                <div className="text-[13px] font-medium text-[#77788D]">
                  Test Token ({tokenSymbol} on Chain {expectedChainId})
                </div>
                <div className="text-[13px] font-mono text-[#24243A] break-all">
                  {config?.usdt0ContractAddress || "Not deployed yet (set USDT0_CONTRACT_ADDRESS)"}
                </div>
              </div>
              <div className="space-y-1 min-w-0">
                <div className="text-[13px] font-medium text-[#77788D]">
                  {escrowEnabled ? "Testnet Escrow Contract" : "Treasury Settlement Address"}
                </div>
                <div className="text-[13px] font-mono text-[#24243A] break-all">
                  {paymentIntent.paymentsContract ||
                    paymentIntent.treasuryAddress ||
                    "Not configured yet"}
                </div>
              </div>
              <div className="space-y-1 min-w-0">
                <div className="text-[13px] font-medium text-[#77788D]">
                  Your X Layer Testnet Wallet Balance
                </div>
                <div className="text-[13px] font-mono text-[#24243A] tabular-nums">
                  {balances
                    ? `${balances.usdt0Balance} ${tokenSymbol} · ${balances.okbBalance} OKB`
                    : "—"}
                </div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-[14px] leading-[1.55] text-[#77788D] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-1 rounded border-[#D2D2E4] bg-[#FFFFFF] accent-[#7778C8]"
              />
              <span>
                I confirm the investigation summary for{" "}
                <strong className="font-semibold text-[#24243A]">
                  {String(invState.project_name)}
                </strong>{" "}
                and authorize a test payment of{" "}
                <strong className="font-mono font-semibold text-[#24243A]">
                  {paymentIntent.expectedAmountDisplay} {tokenSymbol}
                </strong>{" "}
                on X Layer Testnet (separate from testnet OKB gas).
              </span>
            </label>

            {wrongNetwork && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-[13px] text-amber-800">
                <span>
                  Your wallet is on Chain ID {walletChainId}. Switch to X Layer Testnet (Chain ID{" "}
                  {expectedChainId}) before submitting transactions.
                </span>
                <button
                  type="button"
                  onClick={onSwitchToXLayer}
                  className="px-3.5 py-1.5 text-sm font-semibold bg-amber-600 text-white rounded hover:bg-amber-700 whitespace-nowrap shrink-0"
                >
                  Switch to X Layer Testnet
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {signerType === "injected" ? (
                <>
                  <button
                    type="button"
                    disabled={
                      !confirmChecked ||
                      payBusy ||
                      wrongNetwork ||
                      !config?.paymentReady ||
                      !tokenReady
                    }
                    onClick={handlePayTestnetToken}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] disabled:opacity-40 transition-colors min-h-[42px]"
                  >
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span>
                      {payBusy
                        ? "Processing..."
                        : `Pay ${paymentIntent.expectedAmountDisplay} ${tokenSymbol} on Testnet`}
                    </span>
                  </button>

                  {tokenReady && (
                    <button
                      type="button"
                      disabled={
                        faucetBusy ||
                        payBusy ||
                        wrongNetwork ||
                        balances?.faucetEligible === false
                      }
                      onClick={handleClaimTestTokens}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] disabled:opacity-40 transition-colors min-h-[42px]"
                    >
                      <Droplets className="w-4 h-4 text-[#7778C8] shrink-0" />
                      <span>
                        {faucetBusy
                          ? "Claiming..."
                          : balances?.faucetEligible === false
                            ? `${tokenSymbol} Faucet Cooldown`
                            : `Claim 10 ${tokenSymbol} Test Tokens`}
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={onConnectWallet}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] transition-colors min-h-[42px]"
                >
                  <Wallet className="w-4 h-4 shrink-0" />
                  <span>
                    Connect Browser Wallet to Pay {paymentIntent.expectedAmountDisplay}{" "}
                    {tokenSymbol}
                  </span>
                </button>
              )}

              <a
                href={config?.okbFaucetUrl || "https://web3.okx.com/xlayer/faucet"}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-[#5E5FB4] hover:text-[#4B4C9E]"
              >
                <span>Get Testnet OKB Gas</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* Payment Recovery / Existing Tx Hash Verification */}
            <form
              onSubmit={handleVerifyManualTx}
              className="pt-4 border-t border-[#E5E5EF] space-y-2.5"
            >
              <div className="text-[13px] text-[#77788D]">
                Already broadcast an X Layer Testnet {tokenSymbol} transaction? Paste the transaction
                hash for independent RPC receipt verification:
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={manualTxHash}
                  onChange={(e) => setManualTxHash(e.target.value)}
                  placeholder={`0x... X Layer Testnet (Chain ${expectedChainId}) transaction hash`}
                  className="flex-1 px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[13px] font-mono text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
                />
                <button
                  type="submit"
                  disabled={!manualTxHash.trim() || payBusy || !config?.paymentReady}
                  className="px-4 py-2 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] disabled:opacity-40 whitespace-nowrap shrink-0 min-h-[42px]"
                >
                  Verify Tx Hash
                </button>
              </div>
            </form>

            {payStatusMsg && (
              <div
                className={`p-3.5 rounded-md border text-[14px] leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
                  txPhase === "confirmed"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-[#EDEDFC] border-[#D8D8F3] text-[#24243A]"
                }`}
              >
                <span>{payStatusMsg}</span>
                {lastTxHash && /^0x[0-9a-fA-F]{64}$/.test(lastTxHash) && (
                  <a
                    href={`${explorerBase}/tx/${lastTxHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[13px] font-mono font-semibold text-[#5E5FB4] hover:text-[#4B4C9E] shrink-0"
                  >
                    <span>View Tx on Explorer</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}
            {payError && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-md text-[14px] leading-relaxed text-rose-800 tech-wrap flex flex-wrap items-center justify-between gap-2">
                <span>{payError}</span>
                {lastTxHash && /^0x[0-9a-fA-F]{64}$/.test(lastTxHash) && (
                  <a
                    href={`${explorerBase}/tx/${lastTxHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[13px] font-mono font-semibold text-rose-800 underline shrink-0"
                  >
                    <span>Inspect Tx</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}
          </section>
        )}

        {/* Real-Time Multi-Agent Workflow Tracker */}
        <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-5 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
              Investigation Pipeline
            </h2>
            <span className="text-[13px] font-mono font-medium text-[#77788D] shrink-0">{status}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {WORKFLOW_STAGES.map((stage, idx) => {
              const completed =
                status === "COMPLETED" ||
                (status !== "AWAITING_PAYMENT" && idx < currentStageIdx) ||
                (status === "COMPLETED" && idx === currentStageIdx);
              const active =
                status === "RUNNING" && idx === currentStageIdx;
              return (
                <div
                  key={stage.key}
                  className={`p-3.5 rounded-md border flex items-center gap-3 text-[14px] ${
                    active
                      ? "bg-[#EDEDFC] border-[#7778C8] text-[#24243A]"
                      : completed
                        ? "bg-[#F8F8FC] border-[#E5E5EF] text-[#24243A]"
                        : "bg-[#FAFAFD] border-[#E5E5EF] text-[#77788D]"
                  }`}
                >
                  {completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : active ? (
                    <Loader2 className="w-4 h-4 text-[#7778C8] animate-spin shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#B8B8CE] shrink-0" />
                  )}
                  <span className="font-medium">{stage.label}</span>
                </div>
              );
            })}
          </div>

          {/* Real Backend Agent Logs */}
          {agentRuns.length > 0 && (
            <div className="pt-4 border-t border-[#E5E5EF] space-y-2.5">
              <div className="text-[13px] font-semibold text-[#24243A]">Agent Execution Telemetry</div>
              <div className="divide-y divide-[#E5E5EF] border border-[#E5E5EF] rounded-md bg-[#F9F9FD]">
                {agentRuns.map((run) => (
                  <div
                    key={String(run.id)}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-semibold text-[#24243A]">
                        {String(run.agent_name)} ·{" "}
                        <span className="text-[13px] font-mono font-normal text-[#77788D]">
                          {String(run.model_version)}
                        </span>
                      </div>
                      <div className="text-[13px] text-[#77788D] leading-relaxed">
                        {String(run.error_message || run.summary || "Executing...")}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-[13px] font-mono shrink-0 tabular-nums">
                      <span
                        className={
                          run.status === "COMPLETED"
                            ? "font-medium text-emerald-700"
                            : run.status === "FAILED"
                              ? "font-medium text-rose-700"
                              : "font-medium text-[#5E5FB4]"
                        }
                      >
                        {String(run.status)}
                      </span>
                      <span className="text-[#77788D]">{Number(run.duration_ms || 0)}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {status === "FAILED" && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-md space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>Investigation Execution Halted</span>
              </div>
              <p className="text-[14px] leading-relaxed text-rose-800">
                {String(invState.error_message || "An upstream error prevented report completion.")}
              </p>
              {refundInfo && (
                <p className="text-[14px] leading-relaxed text-amber-800">
                  Payment Protection Applied: {String(refundInfo.amount_display)} {tokenSymbol} marked{" "}
                  <span className="font-mono font-medium">{String(refundInfo.status)}</span>. No valid payment
                  is silently consumed for an incomplete investigation.
                </p>
              )}
            </div>
          )}

          {status === "COMPLETED" && (
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => onReportReady(activeInvestigationId)}
                className="px-5 py-2.5 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] transition-colors min-h-[42px]"
              >
                Open Published Intelligence Report
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  // Investigation Submission Form
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A]">
            Submit Claim Investigation
          </h1>
          <p className="text-[15px] sm:text-base text-[#77788D] leading-[1.6] mt-2">
            Specify the Web3 project, claim, and optional contract address. Payment is requested on
            the confirmation screen before any AI agent starts.
          </p>
        </div>

        <button
          type="button"
          onClick={loadExampleScenario}
          className="px-3.5 py-2 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          Load Audit Demo Claim
        </button>
      </div>

      <form
        onSubmit={handleSubmitDraft}
        className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-5 shadow-[0_1px_3px_rgba(36,36,58,0.04)]"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
              Investigation Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as InvestigationCategory)}
              className="w-full px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
              Project or Protocol Name
            </label>
            <input
              type="text"
              required
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g., Aave V3, USDT0, TapeOut"
              className="w-full px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
            Investigation Title
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Concise summary of what needs verification"
            className="w-full px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
          />
        </div>

        <div>
          <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
            Claim or Question to Investigate
          </label>
          <textarea
            required
            rows={4}
            value={claim}
            onChange={(e) => setClaim(e.target.value)}
            placeholder="State the exact claim, announcement, or technical question you want verified..."
            className="w-full px-3 py-2.5 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] leading-[1.6] text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
              Website or Announcement URL (optional)
            </label>
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
            />
          </div>

          {requiresContractFields && (
            <div>
              <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
                Smart Contract Address (optional)
              </label>
              <input
                type="text"
                value={contractAddress}
                onChange={(e) => setContractAddress(e.target.value)}
                placeholder="0x..."
                className="w-full px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[14px] font-mono text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
              />
            </div>
          )}
        </div>

        {requiresContractFields && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-medium text-[#24243A] mb-1.5">
                Target Blockchain Network
              </label>
              <select
                value={targetNetwork}
                onChange={(e) => setTargetNetwork(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
              >
                <option value="X Layer Testnet (1952)">X Layer Testnet (1952)</option>
                <option value="Ethereum Mainnet (1)">Ethereum Mainnet (1)</option>
                <option value="Arbitrum One (42161)">Arbitrum One (42161)</option>
                <option value="Base (8453)">Base (8453)</option>
                <option value="Optimism (10)">Optimism (10)</option>
                <option value="Polygon (137)">Polygon (137)</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2.5 text-[14px] text-[#77788D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="rounded border-[#D2D2E4] bg-[#FFFFFF] accent-[#7778C8]"
                />
                <span>Publish completed report to public Discover archive</span>
              </label>
            </div>
          </div>
        )}

        {/* Pre-payment Pricing Notice */}
        <div className="p-4 bg-[#EDEDFC]/60 border border-[#D8D8F3] rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[#24243A]">
              Fixed Investigation Service Fee: {config?.fixedPriceDisplay || "5.00"} {tokenSymbol} (X Layer Testnet)
            </div>
            <div className="text-[13px] text-[#77788D]">
              Paid on X Layer Testnet (Chain {expectedChainId}) after reviewing your request summary.
              Testnet gas is paid separately in OKB.
            </div>
          </div>
          <div className="text-[13px] font-mono text-[#24243A] shrink-0">
            {authUser ? `Wallet: ${formatShortAddress(authUser.walletAddress)}` : "Wallet required"}
          </div>
        </div>

        {formError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-md text-[14px] text-rose-800">
            {formError}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 text-[15px] font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] disabled:opacity-50 transition-colors min-h-[44px] shadow-[0_1px_2px_rgba(119,120,200,0.2)]"
          >
            {!authUser
              ? "Connect Wallet to Continue"
              : submitting
                ? "Creating Payment Intent..."
                : "Review Summary & Proceed to Payment"}
          </button>
        </div>
      </form>
    </div>
  );
}
