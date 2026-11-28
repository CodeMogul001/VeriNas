import { ArrowUpRight, Plus, ShieldCheck } from "lucide-react";
import type { AuthUser, VeriNasPublicConfig, WalletBalances } from "../types";
import { VerdictLabel, formatShortAddress, formatTimestamp } from "./VerdictLabel";

interface OverviewViewProps {
  config: VeriNasPublicConfig | null;
  authUser: AuthUser | null;
  balances: WalletBalances | null;
  overview: {
    recentPublished: Array<Record<string, unknown>>;
    trending: Array<Record<string, unknown>>;
    myInvestigations: Array<Record<string, unknown>>;
    myPayments: Array<Record<string, unknown>>;
    savedCount: number;
    pricing: { display: string; raw: string; decimals: number };
  } | null;
  loading: boolean;
  onStartInvestigate: () => void;
  onOpenDiscover: () => void;
  onOpenReport: (id: string) => void;
  onResumeInvestigation: (id: string) => void;
  onOpenSaved: () => void;
}

export function OverviewView({
  config,
  authUser,
  balances,
  overview,
  loading,
  onStartInvestigate,
  onOpenDiscover,
  onOpenReport,
  onResumeInvestigation,
  onOpenSaved,
}: OverviewViewProps) {
  if (loading && !overview) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg shadow-[0_1px_3px_rgba(36,36,58,0.04)]" />
        <div className="h-64 bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg shadow-[0_1px_3px_rgba(36,36,58,0.04)]" />
      </div>
    );
  }

  const recentPublished = overview?.recentPublished || [];
  const trending = overview?.trending || [];
  const myInvestigations = overview?.myInvestigations || [];
  const myPayments = overview?.myPayments || [];

  const tokenSymbol = config?.tokenSymbol || "vUSDT";
  const chainId = config?.chainId || 1952;

  return (
    <div className="space-y-8 max-w-6xl">
      {/* Editorial Terminal Hero */}
      <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="space-y-3 max-w-2xl">
          <h1 className="text-[36px] sm:text-[42px] font-bold leading-[1.12] tracking-[-0.025em] text-[#24243A] text-balance">
            Know what is happening. Understand what is true. See the evidence.
          </h1>
          <p className="text-[15px] sm:text-base text-[#77788D] leading-[1.6]">
            Submit a Web3 protocol, smart contract, audit, or partnership claim. Five specialized
            agents independently discover sources, inspect X Layer Testnet and EVM chain state,
            challenge contradictions, and anchor canonical report hashes.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-[#77788D]">
            <span>
              Fixed service fee: {overview?.pricing.display || "5.00"} {tokenSymbol} (Testnet)
            </span>
            <span aria-hidden="true">·</span>
            <span>X Layer Testnet (Chain {chainId})</span>
            <span aria-hidden="true">·</span>
            <span>Testnet OKB gas paid separately</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onStartInvestigate}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] transition-colors whitespace-nowrap shrink-0 min-h-[42px] shadow-[0_1px_2px_rgba(119,120,200,0.2)]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Investigation</span>
          </button>
          <button
            type="button"
            onClick={onOpenDiscover}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#FFFFFF] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] hover:border-[#D4D4EF] transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <span>Browse Public Reports</span>
          </button>
        </div>
      </section>

      {/* Network & Account Telemetry Strip (Zero decorative dots, strict tabular figures) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#E5E5EF] rounded-lg bg-[#FFFFFF] divide-y sm:divide-y-0 sm:divide-x divide-[#E5E5EF] shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="p-4 space-y-1.5 min-w-0">
          <div className="text-[13px] font-medium text-[#77788D]">Wallet &amp; Auth Status</div>
          <div className="text-[15px] font-mono font-semibold text-[#24243A] tabular-nums truncate">
            {authUser ? formatShortAddress(authUser.walletAddress) : "Not connected"}
          </div>
          <div className="text-[13px] text-[#77788D] truncate">
            {authUser ? "EIP-191 verified session" : "Connect wallet to submit"}
          </div>
        </div>

        <div className="p-4 space-y-1.5 min-w-0">
          <div className="text-[13px] font-medium text-[#77788D]">X Layer Testnet RPC</div>
          <div className="text-[15px] font-mono font-semibold text-[#24243A] tabular-nums truncate">
            {balances?.latestBlock ? `Block #${balances.latestBlock.toLocaleString()}` : `Chain ${chainId}`}
          </div>
          <div className="text-[13px] font-mono text-[#77788D] truncate">
            {balances?.rpcReachable === false
              ? "RPC unreachable"
              : config?.rpcUrl || "https://testrpc.xlayer.tech/terigon"}
          </div>
        </div>

        <div className="p-4 space-y-1.5 min-w-0">
          <div className="text-[13px] font-medium text-[#77788D]">
            {tokenSymbol} / OKB Balance (Testnet)
          </div>
          <div className="text-[15px] font-mono font-semibold text-[#24243A] tabular-nums truncate">
            {balances ? `${balances.usdt0Balance} ${tokenSymbol}` : `— ${tokenSymbol}`}
          </div>
          <div className="text-[13px] font-mono text-[#77788D] tabular-nums truncate">
            {balances ? `${balances.okbBalance} OKB gas` : "Connect wallet for balance"}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSaved}
          className="p-4 space-y-1.5 text-left hover:bg-[#F8F8FD] transition-colors min-w-0"
        >
          <div className="text-[13px] font-medium text-[#77788D]">Saved Intelligence</div>
          <div className="text-[15px] font-mono font-semibold text-[#24243A] tabular-nums">
            {overview?.savedCount ?? 0} reports
          </div>
          <div className="text-[13px] font-semibold text-[#5E5FB4]">View saved library</div>
        </button>
      </section>

      {/* Wallet Recent Investigations & Status */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
            Your Investigations
          </h2>
          <span className="text-[13px] font-mono text-[#77788D] tabular-nums shrink-0">
            {myInvestigations.length} recorded
          </span>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg overflow-hidden shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          {!authUser ? (
            <div className="p-6 text-[15px] text-[#77788D] leading-[1.6]">
              Connect your EVM wallet in the top bar to view your private investigation pipeline,
              pending USDT0 payments, and verification receipts. Public reports remain readable below
              without connecting.
            </div>
          ) : myInvestigations.length === 0 ? (
            <div className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="text-[15px] text-[#77788D] leading-[1.6]">
                No investigations submitted from this wallet yet. Every investigation requires a
                verified {overview?.pricing.display || "5.00"} {tokenSymbol} payment on X Layer Testnet
                before agents execute.
              </div>
              <button
                type="button"
                onClick={onStartInvestigate}
                className="px-4 py-2 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] whitespace-nowrap shrink-0 min-h-[40px]"
              >
                Start First Investigation
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E5E5EF] text-[13px] text-[#77788D] bg-[#F8F8FC]">
                    <th className="py-3 px-4 font-medium">Investigation</th>
                    <th className="py-3 px-4 font-medium">Status / Stage</th>
                    <th className="py-3 px-4 font-medium">Verdict</th>
                    <th className="py-3 px-4 font-medium text-right">Confidence</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5EF]">
                  {myInvestigations.map((inv) => {
                    const id = String(inv.id);
                    const status = String(inv.status);
                    const isDone = status === "COMPLETED";
                    return (
                      <tr key={id} className="hover:bg-[#F9F9FD] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="text-[15px] font-semibold text-[#24243A]">{String(inv.title)}</div>
                          <div className="text-[13px] text-[#77788D] mt-1">
                            {String(inv.project_name)} · {String(inv.category)} ·{" "}
                            <span className="font-mono tabular-nums">
                              {formatTimestamp(String(inv.created_at))}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[13px] font-mono text-[#24243A]">
                          {status}
                        </td>
                        <td className="py-3.5 px-4">
                          {inv.assessment ? (
                            <VerdictLabel verdict={String(inv.assessment)} />
                          ) : (
                            <span className="text-[13px] text-[#77788D]">Pending synthesis</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right text-[13px] font-mono text-[#24243A] tabular-nums">
                          {inv.confidence_score ? `${Number(inv.confidence_score).toFixed(1)}%` : "—"}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isDone ? (
                            <button
                              type="button"
                              onClick={() => onOpenReport(id)}
                              className="text-sm font-semibold text-[#5E5FB4] hover:text-[#4B4C9E] whitespace-nowrap"
                            >
                              Open Report
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onResumeInvestigation(id)}
                              className="text-sm font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap"
                            >
                              {status === "AWAITING_PAYMENT" ? "Complete Payment" : "View Progress"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Trending & Recent Public Intelligence Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
              Recent Published Reports
            </h2>
            <button
              type="button"
              onClick={onOpenDiscover}
              className="text-sm font-semibold text-[#5E5FB4] hover:text-[#4B4C9E] whitespace-nowrap shrink-0"
            >
              View all
            </button>
          </div>
          <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg divide-y divide-[#E5E5EF] shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
            {recentPublished.map((rep) => {
              const id = String(rep.id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenReport(id)}
                  className="w-full p-4 text-left hover:bg-[#F9F9FD] transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-base sm:text-[17px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A] truncate">
                      {String(rep.title)}
                    </h3>
                    <div className="text-[13px] text-[#77788D] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{String(rep.project_name)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{String(rep.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        v{String(rep.version || 1)} · {formatShortAddress(String(rep.report_hash || ""))}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <VerdictLabel verdict={String(rep.assessment)} />
                    <span className="font-mono text-[13px] font-medium text-[#24243A] tabular-nums">
                      {Number(rep.confidence_score || 0).toFixed(1)}%
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-[#77788D]" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
            Trending &amp; Payment Feed
          </h2>
          <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg divide-y divide-[#E5E5EF] shadow-[0_1px_3px_rgba(36,36,58,0.04)] overflow-hidden">
            {trending.slice(0, 3).map((item) => (
              <button
                key={String(item.id)}
                type="button"
                onClick={() => onOpenReport(String(item.id))}
                className="w-full p-4 text-left hover:bg-[#F9F9FD] transition-colors space-y-1.5"
              >
                <div className="text-[13px] font-medium text-[#77788D]">{String(item.project_name)}</div>
                <h3 className="text-base font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A] line-clamp-1">
                  {String(item.title)}
                </h3>
                <div className="flex items-center justify-between pt-1">
                  <VerdictLabel verdict={String(item.assessment)} />
                  <span className="text-[13px] font-mono text-[#77788D] tabular-nums">
                    {Number(item.confidence_score || 0).toFixed(1)}%
                  </span>
                </div>
              </button>
            ))}

            {authUser && myPayments.length > 0 && (
              <div className="p-4 space-y-2 bg-[#EDEDFC]/60">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#24243A]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Latest Verified Payment</span>
                </div>
                <div className="text-[13px] text-[#77788D] truncate">
                  {String(myPayments[0].investigation_title)}
                </div>
                <div className="flex items-center justify-between text-[13px] font-mono text-[#24243A] tabular-nums">
                  <span>
                    {String(myPayments[0].amount_display)} {tokenSymbol}
                  </span>
                  <span>{String(myPayments[0].status)}</span>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
