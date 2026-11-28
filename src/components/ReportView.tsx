import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Download,
  ExternalLink,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/api";
import { computeClientCanonicalKeccak256 } from "../lib/wallet";
import type { AuthUser, ReportDetailResponse, VeriNasPublicConfig } from "../types";
import { VerdictLabel, formatShortAddress, formatTimestamp } from "./VerdictLabel";

export function ReportView({
  reportId,
  config,
  authUser,
  onBack,
}: {
  reportId: string;
  config?: VeriNasPublicConfig | null;
  authUser: AuthUser | null;
  onBack: () => void;
}) {
  const [data, setData] = useState<ReportDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [evidenceFilter, setEvidenceFilter] = useState<"all" | "supporting" | "contradicting" | "neutral">("all");
  const [copiedShare, setCopiedShare] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<{
    clientHash: string;
    serverHash: string;
    matched: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setVerifyStatus(null);
    api
      .getReport(reportId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load report.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reportId, authUser?.walletAddress]);

  const handleToggleSave = async () => {
    if (!data || !authUser) return;
    if (data.isSaved) {
      await api.unsaveReport(reportId);
      setData({ ...data, isSaved: false });
    } else {
      await api.saveReport(reportId);
      setData({ ...data, isSaved: true });
    }
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/?report=${encodeURIComponent(reportId)}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2200);
  };

  const handleDownloadJson = () => {
    if (!data?.report) return;
    const blob = new Blob([JSON.stringify(data.report.canonicalPayload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `verinas-report-${reportId}-v${data.report.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifyIntegrity = async () => {
    if (!data?.report) return;
    const clientHash = computeClientCanonicalKeccak256(data.report.canonicalPayload);
    const backendCheck = await api.verifyReportHash(reportId, data.report.canonicalPayload);
    setVerifyStatus({
      clientHash,
      serverHash: backendCheck.storedCommitmentHash,
      matched:
        clientHash.toLowerCase() === backendCheck.storedCommitmentHash.toLowerCase() &&
        backendCheck.matchesStoredCommitment,
    });
  };

  if (loading) {
    return (
      <div className="space-y-4 max-w-5xl animate-pulse">
        <div className="h-32 bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg shadow-[0_1px_3px_rgba(36,36,58,0.04)]" />
        <div className="h-72 bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg shadow-[0_1px_3px_rgba(36,36,58,0.04)]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-4xl space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#77788D] hover:text-[#24243A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-lg text-[15px] text-rose-800">
          {error || "Report unavailable."}
        </div>
      </div>
    );
  }

  const { investigation: inv, report, evidence, findings, agentRuns, onchainRecords, payment } = data;
  const filteredEvidence = evidence.filter((ev) =>
    evidenceFilter === "all" ? true : ev.stance === evidenceFilter
  );

  const onchainInspection = (report?.canonicalPayload?.onchainInspection || null) as {
    inspected?: boolean;
    networkName?: string;
    chainId?: number;
    contractAddress?: string;
    isContract?: boolean;
    bytecodeSizeBytes?: number;
    nativeBalanceFormatted?: string;
    proxyInfo?: {
      isEip1967Proxy?: boolean;
      implementationAddress?: string;
      adminAddress?: string;
      implementationHasCode?: boolean;
    } | null;
    tokenMetadata?: {
      name?: string;
      symbol?: string;
      decimals?: number;
      totalSupplyFormatted?: string;
    } | null;
    privilegedControls?: { owner?: string; paused?: boolean };
    blockNumber?: number | null;
    explorerUrl?: string;
    limitations?: string[];
  } | null;

  const breakdown = report?.confidenceBreakdown;
  const dimensionRows = breakdown
    ? [
        { label: "Source Authenticity", weight: breakdown.onchainApplicable ? "20%" : "25%", value: breakdown.authenticity },
        { label: "Evidence Relevance", weight: breakdown.onchainApplicable ? "20%" : "25%", value: breakdown.relevance },
        { label: "Independent Corroboration", weight: breakdown.onchainApplicable ? "20%" : "25%", value: breakdown.corroboration },
        { label: "Temporal Validity", weight: breakdown.onchainApplicable ? "10%" : "12.5%", value: breakdown.temporalValidity },
        {
          label: "On-Chain Correspondence",
          weight: breakdown.onchainApplicable ? "20%" : "N/A",
          value: breakdown.onchainApplicable ? breakdown.onchainCorrespondence : null,
        },
        { label: "Evidence Integrity", weight: breakdown.onchainApplicable ? "10%" : "12.5%", value: breakdown.evidenceIntegrity },
      ]
    : [];

  return (
    <div className="space-y-8 max-w-5xl pb-12">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#77788D] hover:text-[#24243A] whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to Reports</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {authUser && (
            <button
              type="button"
              onClick={handleToggleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] transition-colors whitespace-nowrap min-h-[40px]"
            >
              {data.isSaved ? (
                <>
                  <BookmarkCheck className="w-4 h-4 text-[#7778C8] shrink-0" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4 shrink-0" />
                  <span>Save Report</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>{copiedShare ? "Link Copied" : "Share Public URL"}</span>
          </button>
          {report && (
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] transition-colors whitespace-nowrap min-h-[40px]"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Export JSON</span>
            </button>
          )}
        </div>
      </div>

      {/* Report Header */}
      <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-5 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2.5 min-w-0">
            <div className="text-[13px] font-mono text-[#77788D] tech-wrap">
              {inv.id} · Version {report?.version || 1} · {formatTimestamp(inv.completed_at || inv.created_at)}
            </div>
            <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A] text-balance">
              {inv.title}
            </h1>
            <div className="text-[13px] text-[#77788D] flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-medium text-[#24243A]">{inv.project_name}</span>
              <span aria-hidden="true">·</span>
              <span>{inv.category}</span>
              {inv.target_network && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{inv.target_network}</span>
                </>
              )}
              {inv.contract_address && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#24243A] break-all">{inv.contract_address}</span>
                </>
              )}
            </div>
          </div>

          {report && (
            <div className="lg:text-right shrink-0 space-y-1.5 bg-[#F8F8FC] border border-[#E5E5EF] rounded-md px-4 py-3">
              <div className="text-[13px] font-medium text-[#77788D]">Final Assessment</div>
              <div>
                <VerdictLabel verdict={report.assessment} />
              </div>
              <div className="text-[13px] font-mono text-[#24243A] tabular-nums pt-0.5">
                Evidence Strength: {report.confidence_score.toFixed(1)}%
              </div>
            </div>
          )}
        </div>

        {/* Original vs Normalized Claim */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[#E5E5EF]">
          <div className="space-y-1.5">
            <div className="text-[13px] font-semibold text-[#77788D]">Original Submitted Claim</div>
            <p className="text-[15px] text-[#24243A] leading-[1.6]">{inv.raw_claim}</p>
          </div>
          <div className="space-y-1.5">
            <div className="text-[13px] font-semibold text-[#77788D]">Normalized Testable Claim</div>
            <p className="text-[15px] text-[#77788D] leading-[1.6]">
              {inv.normalized_claim || inv.raw_claim}
            </p>
          </div>
        </div>

        {report && (
          <div className="pt-4 border-t border-[#E5E5EF] space-y-1.5">
            <div className="text-[13px] font-semibold text-[#77788D]">Executive Intelligence Summary</div>
            <p className="text-[15px] sm:text-base text-[#24243A] leading-[1.65] whitespace-pre-line">
              {report.executive_summary}
            </p>
          </div>
        )}
      </section>

      {/* Confidence Methodology Breakdown */}
      {report && breakdown && (
        <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-4 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
              Evidence Confidence Methodology
            </h2>
            <span className="text-[13px] font-mono font-medium text-[#24243A] tabular-nums shrink-0">
              Composite Score: {report.confidence_score.toFixed(1)} / 100
            </span>
          </div>
          <p className="text-[15px] text-[#77788D] leading-[1.6]">{breakdown.methodologyNote}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {dimensionRows.map((dim) => (
              <div
                key={dim.label}
                className="p-3.5 bg-[#F8F8FC] border border-[#E5E5EF] rounded-md space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-[#24243A] font-medium">{dim.label}</span>
                  <span className="font-mono text-[#77788D] tabular-nums shrink-0">Weight {dim.weight}</span>
                </div>
                <div className="text-[15px] font-mono font-semibold text-[#24243A] tabular-nums">
                  {dim.value === null ? "Not Applicable" : `${Number(dim.value).toFixed(1)} / 100`}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Evidence Explorer */}
      <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-4 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
              Evidence Explorer
            </h2>
            <p className="text-[14px] text-[#77788D] mt-1">
              Every source link, retrieval timestamp, excerpt, and Keccak-256 content hash.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md shrink-0">
            {(["all", "supporting", "contradicting", "neutral"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setEvidenceFilter(tab)}
                className={`px-3 py-1.5 text-sm font-semibold rounded capitalize transition-colors ${
                  evidenceFilter === tab
                    ? "bg-[#FFFFFF] text-[#24243A] shadow-[0_1px_2px_rgba(36,36,58,0.06)]"
                    : "text-[#77788D] hover:text-[#24243A]"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredEvidence.length === 0 ? (
          <div className="p-5 text-[15px] text-[#77788D] bg-[#F8F8FC] border border-[#E5E5EF] rounded-md">
            No {evidenceFilter === "all" ? "" : evidenceFilter} evidence items recorded in this investigation.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E5EF] border border-[#E5E5EF] rounded-md bg-[#FAFAFD]">
            {filteredEvidence.map((ev) => (
              <div key={ev.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      className={`font-semibold capitalize ${
                        ev.stance === "supporting"
                          ? "text-emerald-700"
                          : ev.stance === "contradicting"
                            ? "text-rose-700"
                            : "text-[#77788D]"
                      }`}
                    >
                      {ev.stance}
                    </span>
                    <span aria-hidden="true" className="text-[#C4C4D8]">
                      ·
                    </span>
                    <span className="font-medium text-[#24243A]">{ev.source_domain}</span>
                    <span aria-hidden="true" className="text-[#C4C4D8]">
                      ·
                    </span>
                    <span className="text-[#77788D]">{ev.source_type}</span>
                    <span aria-hidden="true" className="text-[#C4C4D8]">
                      ·
                    </span>
                    <span className="font-mono text-[#77788D] tabular-nums">
                      Reliability {(ev.reliability_score * 100).toFixed(0)}%
                    </span>
                  </div>
                  <span className="font-mono text-[#77788D] tabular-nums">
                    Retrieved {formatTimestamp(ev.retrieved_at)}
                  </span>
                </div>

                <p className="text-[15px] text-[#24243A] leading-[1.6]">{ev.excerpt}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[13px]">
                  <a
                    href={ev.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-[#5E5FB4] hover:text-[#4B4C9E] break-all min-w-0"
                  >
                    <span>{ev.source_url}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                  <span className="font-mono text-[#77788D] shrink-0">
                    Hash: {formatShortAddress(ev.content_hash)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* On-Chain Verification & Agent Findings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-4 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
            ChainTrace On-Chain Verification
          </h2>
          {onchainInspection && onchainInspection.inspected ? (
            <div className="space-y-3 text-[13px]">
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <div className="text-[#77788D]">Network</div>
                  <div className="text-[#24243A] font-medium mt-0.5">
                    {onchainInspection.networkName} ({onchainInspection.chainId})
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[#77788D]">Bytecode Status</div>
                  <div className="font-mono text-[#24243A] tabular-nums mt-0.5">
                    {onchainInspection.isContract
                      ? `Deployed (${onchainInspection.bytecodeSizeBytes} bytes)`
                      : "No Contract Code"}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[#77788D]">Inspected Block</div>
                  <div className="font-mono text-[#24243A] tabular-nums mt-0.5">
                    #{onchainInspection.blockNumber?.toLocaleString() || "—"}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[#77788D]">Token / Owner</div>
                  <div className="font-mono text-[#24243A] truncate mt-0.5">
                    {onchainInspection.tokenMetadata?.symbol
                      ? `${onchainInspection.tokenMetadata.symbol} (${onchainInspection.tokenMetadata.decimals ?? "?"} dec)`
                      : onchainInspection.privilegedControls?.owner
                        ? formatShortAddress(onchainInspection.privilegedControls.owner)
                        : "Non-standard / Immutable"}
                  </div>
                </div>
                {onchainInspection.proxyInfo?.isEip1967Proxy && (
                  <div className="col-span-2 min-w-0">
                    <div className="text-[#77788D]">EIP-1967 Proxy Implementation</div>
                    <div className="font-mono text-[#24243A] break-all mt-0.5">
                      {onchainInspection.proxyInfo.implementationAddress}
                    </div>
                  </div>
                )}
                {onchainInspection.tokenMetadata?.totalSupplyFormatted && (
                  <div className="col-span-2 min-w-0">
                    <div className="text-[#77788D]">On-Chain Total Supply</div>
                    <div className="font-mono text-[#24243A] tabular-nums truncate mt-0.5">
                      {Number(onchainInspection.tokenMetadata.totalSupplyFormatted).toLocaleString()}{" "}
                      {onchainInspection.tokenMetadata.symbol || ""}
                    </div>
                  </div>
                )}
              </div>
              {onchainInspection.explorerUrl && (
                <a
                  href={onchainInspection.explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5E5FB4] hover:text-[#4B4C9E]"
                >
                  <span>Inspect on Block Explorer</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ) : (
            <p className="text-[15px] text-[#77788D] leading-[1.6]">
              {inv.contract_address
                ? "Contract address recorded in findings below."
                : "No smart contract address was attached to this claim."}
            </p>
          )}

          <div className="pt-3 border-t border-[#E5E5EF] space-y-2.5">
            <div className="text-[13px] font-semibold text-[#24243A]">Agent Findings</div>
            <div className="space-y-2.5">
              {findings.map((f) => (
                <div key={f.id} className="p-3.5 bg-[#F8F8FC] border border-[#E5E5EF] rounded-md space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#24243A]">
                      {f.agent_name} · {f.title}
                    </span>
                    <span className="text-[13px] font-mono text-[#77788D] shrink-0">{f.severity_or_weight}</span>
                  </div>
                  <p className="text-[14px] text-[#77788D] leading-[1.55]">{f.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Limitations, Unresolved Questions & Agent Execution Logs */}
        <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-5 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <div className="space-y-2.5">
            <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
              Limitations &amp; Unresolved Questions
            </h2>
            {report && report.limitations.length > 0 && (
              <ul className="space-y-1.5 text-[15px] text-[#24243A] leading-[1.6] list-disc pl-4">
                {report.limitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            )}
            {report && report.unresolvedQuestions.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <div className="text-[13px] font-semibold text-amber-700">Unresolved Questions</div>
                <ul className="space-y-1.5 text-[14px] text-[#77788D] leading-[1.55] list-disc pl-4">
                  {report.unresolvedQuestions.map((uq, i) => (
                    <li key={i}>{uq}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#E5E5EF] space-y-2.5">
            <div className="text-[13px] font-semibold text-[#24243A]">Multi-Agent Execution Audit</div>
            <div className="divide-y divide-[#E5E5EF] border border-[#E5E5EF] rounded-md bg-[#F8F8FC]">
              {agentRuns.map((run) => (
                <div key={run.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span className="text-[#24243A] font-semibold">{run.agent_name}</span>
                  <span className="font-mono text-[#77788D] tabular-nums">
                    {run.model_version} · {run.duration_ms}ms · {run.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Cryptographic Integrity & X Layer Registry Commitment */}
      {report && (
        <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-4 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#7778C8] shrink-0" />
              <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
                Cryptographic Commitment &amp; X Layer Verification
              </h2>
            </div>
            <button
              type="button"
              onClick={handleVerifyIntegrity}
              className="px-4 py-2 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              Verify Canonical Keccak-256 Hash
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-[13px] font-medium text-[#77788D]">Canonical Report Hash (Keccak-256)</div>
              <div className="text-[13px] font-mono text-[#24243A] break-all">{report.report_hash}</div>
            </div>
            <div className="space-y-1 min-w-0">
              <div className="text-[13px] font-medium text-[#77788D]">
                X Layer Testnet Registry Status
              </div>
              <div className="text-[13px] font-mono text-[#24243A] tech-wrap flex flex-wrap items-center gap-2">
                <span>{onchainRecords[0]?.commitment_status || "HASH_COMMITTED_LOCAL"}</span>
                {onchainRecords[0]?.transaction_hash && (
                  <a
                    href={`${config?.explorerUrl || "https://www.okx.com/web3/explorer/xlayer-test"}/tx/${onchainRecords[0].transaction_hash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#5E5FB4] hover:underline"
                  >
                    <span>Tx {formatShortAddress(onchainRecords[0].transaction_hash)}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
            {payment && (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[13px] font-medium text-[#77788D]">
                    Verified Payment Reference
                  </div>
                  <div className="text-[13px] font-mono text-[#24243A] break-all">
                    {payment.payment_reference}
                  </div>
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="text-[13px] font-medium text-[#77788D]">
                    Payment Settlement Mode (Chain {payment.chain_id})
                  </div>
                  <div className="text-[13px] font-mono text-[#24243A] tech-wrap flex flex-wrap items-center gap-2">
                    <span>
                      {payment.amount_display} {config?.tokenSymbol || "vUSDT"} ·{" "}
                      {payment.verification_mode} ({payment.status})
                    </span>
                    {payment.transaction_hash && (
                      <a
                        href={`${config?.explorerUrl || "https://www.okx.com/web3/explorer/xlayer-test"}/tx/${payment.transaction_hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#5E5FB4] hover:underline"
                      >
                        <span>Tx {formatShortAddress(payment.transaction_hash)}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {verifyStatus && (
            <div
              className={`p-4 rounded-md border text-[13px] space-y-1.5 ${
                verifyStatus.matched
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {verifyStatus.matched
                    ? "Independent Browser & Registry Keccak-256 Verification Passed"
                    : "Hash Mismatch Detected"}
                </span>
              </div>
              <div className="font-mono break-all text-[#24243A]">
                Client Recomputed: {verifyStatus.clientHash}
              </div>
              <div className="font-mono break-all text-[#77788D]">
                Stored Commitment: {verifyStatus.serverHash}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
