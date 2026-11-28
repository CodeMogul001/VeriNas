import { useEffect, useState } from "react";
import { ExternalLink, Shield, CheckCircle2, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import type { AuthUser, VeriNasPublicConfig } from "../types";
import { formatShortAddress, formatTimestamp } from "./VerdictLabel";

export function SettingsView({
  config,
  authUser,
  onConfigUpdated,
}: {
  config: VeriNasPublicConfig | null;
  authUser: AuthUser | null;
  onConfigUpdated: () => void;
}) {
  const [history, setHistory] = useState<{
    intents: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    refunds: Array<Record<string, unknown>>;
  } | null>(null);
  const [newPrice, setNewPrice] = useState(config?.fixedPriceDisplay || "5.00");
  const [priceMsg, setPriceMsg] = useState<string | null>(null);
  const [rpcStatus, setRpcStatus] = useState<{
    connected: boolean;
    chainId: number | null;
    latestBlock: number | null;
    rpcUrl: string;
    error?: string;
  } | null>(null);
  const [rpcChecking, setRpcChecking] = useState(false);

  const tokenSymbol = config?.tokenSymbol || "vUSDT";
  const explorerBase = config?.explorerUrl || "https://www.okx.com/web3/explorer/xlayer-test";

  useEffect(() => {
    if (config?.fixedPriceDisplay) {
      setNewPrice(config.fixedPriceDisplay);
    }
  }, [config?.fixedPriceDisplay]);

  useEffect(() => {
    if (!authUser) {
      setHistory(null);
      return;
    }
    api.getPaymentHistory().then(setHistory).catch(() => {});
  }, [authUser?.walletAddress]);

  const checkLiveRpc = () => {
    setRpcChecking(true);
    api
      .verifyNetworkRpc()
      .then(setRpcStatus)
      .catch((err) =>
        setRpcStatus({
          connected: false,
          chainId: null,
          latestBlock: null,
          rpcUrl: config?.rpcUrl || "https://testrpc.xlayer.tech/terigon",
          error: err instanceof Error ? err.message : "RPC verification failed",
        })
      )
      .finally(() => setRpcChecking(false));
  };

  useEffect(() => {
    checkLiveRpc();
  }, []);

  const handleUpdatePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    setPriceMsg(null);
    try {
      const res = await api.updateFixedPrice(newPrice);
      setPriceMsg(`Updated fixed investigation price to ${res.pricing.display} ${tokenSymbol}.`);
      onConfigUpdated();
    } catch (err) {
      setPriceMsg(err instanceof Error ? err.message : "Failed to update price.");
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A]">
          Settings &amp; Payment Ledger
        </h1>
        <p className="text-[15px] sm:text-base text-[#77788D] leading-[1.6] mt-2">
          X Layer Testnet network parameters, {tokenSymbol} payment verification history, and DeWEB
          architecture boundaries.
        </p>
      </div>

      {/* X Layer Testnet & Contract Configuration */}
      <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-5 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
            X Layer Testnet &amp; Token Configuration
          </h2>
          <button
            type="button"
            disabled={rpcChecking}
            onClick={checkLiveRpc}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#F5F5FA] text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#EDEDFC] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rpcChecking ? "animate-spin" : ""}`} />
            <span>{rpcChecking ? "Verifying RPC..." : "Verify Live RPC Chain ID"}</span>
          </button>
        </div>

        {rpcStatus && (
          <div
            className={`p-3 rounded-md border text-[13px] font-mono ${
              rpcStatus.connected
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            {rpcStatus.connected
              ? `Live RPC Verified: Chain ID ${rpcStatus.chainId} · Latest Block #${rpcStatus.latestBlock?.toLocaleString()} (${rpcStatus.rpcUrl})`
              : `RPC Check Warning: ${rpcStatus.error || "Unable to verify Chain ID 1952"}`}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[#77788D]">
              Active Network &amp; Chain ID
            </div>
            <div className="text-[13px] sm:text-sm font-mono text-[#24243A] tech-wrap">
              {config?.networkName || "X Layer Testnet"} (Chain ID {config?.chainId || 1952})
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[#77788D]">
              Fixed Investigation Service Fee
            </div>
            <div className="text-[13px] sm:text-sm font-mono text-[#24243A] tabular-nums">
              {config?.fixedPriceDisplay || "5.00"} {tokenSymbol} (Testnet OKB gas separate)
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[#77788D]">
              Test Token Contract ({tokenSymbol}, 6 Decimals)
            </div>
            <div className="text-[13px] sm:text-sm font-mono text-[#24243A] break-all">
              {config?.usdt0ContractAddress ||
                "Pending deployment (set USDT0_CONTRACT_ADDRESS after running deploy-xlayer-testnet.ts)"}
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[#77788D]">
              Primary &amp; Fallback RPC Endpoints
            </div>
            <div className="text-[13px] sm:text-sm font-mono text-[#24243A] tech-wrap">
              {config?.rpcUrl || "https://testrpc.xlayer.tech/terigon"}
              {config?.altRpcUrl ? ` · ${config.altRpcUrl}` : ""}
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[#77788D]">
              VeriNasPayments Escrow Contract
            </div>
            <div className="text-[13px] sm:text-sm font-mono text-[#24243A] tech-wrap">
              {config?.paymentsContract
                ? `${config.paymentsContract} (${config.allowTestnetEscrow ? "Testnet Escrow Enabled" : "Escrow Disabled"})`
                : "Pending contract address (configure VERINAS_PAYMENTS_CONTRACT after deploy)"}
            </div>
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[13px] font-medium text-[#77788D]">
              VeriNasRegistry Contract
            </div>
            <div className="text-[13px] sm:text-sm font-mono text-[#24243A] tech-wrap">
              {config?.registryContract ||
                "Local Canonical Keccak-256 Mode (configure VERINAS_REGISTRY_CONTRACT after deploy)"}
            </div>
          </div>
        </div>
      </section>

      {/* Admin Pricing Control (only active for admin role) */}
      {authUser?.role === "admin" && (
        <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-4 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#7778C8] shrink-0" />
            <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
              Authorized Admin Pricing Configuration
            </h2>
          </div>
          <form onSubmit={handleUpdatePrice} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[13px] font-medium text-[#77788D] mb-1.5">
                Fixed Service Fee ({tokenSymbol})
              </label>
              <input
                type="text"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] font-mono text-[#24243A] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] w-40 min-h-[42px]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] min-h-[42px]"
            >
              Update Fixed Price
            </button>
          </form>
          {priceMsg && <p className="text-[13px] font-medium text-emerald-700">{priceMsg}</p>}
        </section>
      )}

      {/* Payment & Refund History */}
      <section className="space-y-3">
        <h2 className="text-[22px] sm:text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#24243A]">
          Payment &amp; Refund Audit History
        </h2>
        <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg overflow-hidden shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          {!authUser ? (
            <div className="p-6 text-[15px] text-[#77788D] leading-[1.6]">
              Connect your wallet to inspect verified {tokenSymbol} testnet payments and automatic
              failure refund credits.
            </div>
          ) : !history || (history.payments.length === 0 && history.intents.length === 0) ? (
            <div className="p-6 text-[15px] text-[#77788D] leading-[1.6]">
              No payment records associated with{" "}
              <span className="font-mono font-medium text-[#24243A]">
                {formatShortAddress(authUser.walletAddress)}
              </span>
              .
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E5EF] text-[#77788D] bg-[#F8F8FC]">
                    <th className="py-3 px-4 font-medium">Investigation</th>
                    <th className="py-3 px-4 font-medium">Reference / Tx</th>
                    <th className="py-3 px-4 font-medium">Amount</th>
                    <th className="py-3 px-4 font-medium">Verification Mode</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5EF]">
                  {history.payments.map((p) => (
                    <tr key={String(p.id)} className="hover:bg-[#F9F9FD] transition-colors">
                      <td className="py-3 px-4 text-sm text-[#24243A] font-medium">
                        {String(p.investigation_title)}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#77788D]">
                        {p.transaction_hash ? (
                          <a
                            href={`${explorerBase}/tx/${String(p.transaction_hash)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#5E5FB4] hover:underline"
                          >
                            <span>{formatShortAddress(String(p.transaction_hash))}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          formatShortAddress(String(p.payment_reference))
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#24243A] tabular-nums">
                        {String(p.amount_display)} {tokenSymbol}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#77788D]">
                        {String(p.verification_mode)}
                      </td>
                      <td className="py-3 px-4 font-mono font-medium text-emerald-700">
                        {String(p.status)}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#77788D] tabular-nums">
                        {formatTimestamp(String(p.confirmed_at || p.created_at))}
                      </td>
                    </tr>
                  ))}
                  {history.refunds.map((r) => (
                    <tr key={String(r.id)} className="bg-amber-50/70">
                      <td className="py-3 px-4 text-sm text-[#24243A] font-medium">
                        Refund: {String(r.investigation_title)}
                      </td>
                      <td className="py-3 px-4 text-[#77788D]">
                        {String(r.reason).slice(0, 48)}
                      </td>
                      <td className="py-3 px-4 font-mono text-amber-800 tabular-nums">
                        {String(r.amount_display)} {tokenSymbol}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#77788D]">Failure Protection</td>
                      <td className="py-3 px-4 font-mono font-medium text-amber-800">
                        {String(r.status)}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#77788D] tabular-nums">
                        {formatTimestamp(String(r.created_at))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* TapeOut DeWEB & Architecture Separation */}
      <section className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-6 space-y-3 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
            TapeOut Accelerate / DeWEB Deployment Boundary
          </h2>
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Static-export ready frontend</span>
          </span>
        </div>
        <p className="text-[15px] text-[#77788D] leading-[1.6]">
          VeriNas cleanly separates the static frontend bundle, backend API and AI agent execution
          engine, X Layer Testnet {tokenSymbol} payment escrow (
          <code className="text-[13px] px-1.5 py-0.5 rounded bg-[#EDEDFC] text-[#24243A]">
            VeriNasPayments.sol
          </code>
          ), and immutable cryptographic report commitments (
          <code className="text-[13px] px-1.5 py-0.5 rounded bg-[#EDEDFC] text-[#24243A]">
            VeriNasRegistry.sol
          </code>
          ). AI agents execute off-chain in the verified backend and publish canonical Keccak-256
          hashes on-chain.
        </p>
        <div className="pt-1 flex flex-wrap gap-5 text-sm font-semibold">
          <a
            href={explorerBase}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[#5E5FB4] hover:text-[#4B4C9E]"
          >
            <span>X Layer Testnet Explorer</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={config?.okbFaucetUrl || "https://web3.okx.com/xlayer/faucet"}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[#5E5FB4] hover:text-[#4B4C9E]"
          >
            <span>OKX X Layer Testnet OKB Faucet</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
}
