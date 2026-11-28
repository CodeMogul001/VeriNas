import { useEffect, useState } from "react";
import { Wallet, KeyRound, X, AlertCircle } from "lucide-react";
import { getDiscoveredWallets, type DiscoveredWallet, type Eip1193Provider } from "../lib/wallet";

interface WalletModalProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSelectInjected: (provider: Eip1193Provider) => void;
  onSelectEphemeral: () => void;
}

export function WalletModal({
  open,
  busy,
  error,
  onClose,
  onSelectInjected,
  onSelectEphemeral,
}: WalletModalProps) {
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);

  useEffect(() => {
    if (!open) return;
    setWallets(getDiscoveredWallets());
    const timer = setTimeout(() => {
      setWallets(getDiscoveredWallets());
    }, 150);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#24243A]/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg overflow-hidden shadow-[0_12px_32px_rgba(36,36,58,0.12)]">
        <div className="px-5 py-4 border-b border-[#E5E5EF] flex items-center justify-between">
          <h2 id="wallet-modal-title" className="text-[17px] font-semibold tracking-[-0.01em] text-[#24243A]">
            Connect Wallet to VeriNas
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet modal"
            className="p-1.5 text-[#77788D] hover:text-[#24243A] hover:bg-[#F5F5FA] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[14px] sm:text-[15px] text-[#77788D] leading-[1.6]">
            Authenticate via gasless EIP-191 signature. Select an isolated EIP-6963 browser wallet
            or use an ephemeral local signer for preview testing.
          </p>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-md flex items-start gap-2 text-[13px] leading-relaxed text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="min-w-0 tech-wrap">{error}</span>
            </div>
          )}

          {wallets.length > 0 && (
            <div className="space-y-2">
              <div className="text-[13px] font-medium text-[#77788D]">Detected Browser Wallets</div>
              <div className="space-y-2">
                {wallets.map((w) => (
                  <button
                    key={w.uuid}
                    type="button"
                    disabled={busy}
                    onClick={() => onSelectInjected(w.provider)}
                    className="w-full px-4 py-3 bg-[#F9F9FD] border border-[#E5E5EF] hover:border-[#7778C8] hover:bg-[#EDEDFC]/50 rounded-md flex items-center justify-between text-left transition-colors disabled:opacity-50 min-h-[44px]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {w.icon ? (
                        <img
                          src={w.icon}
                          alt={w.name}
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded shrink-0"
                        />
                      ) : (
                        <Wallet className="w-4 h-4 text-[#7778C8] shrink-0" />
                      )}
                      <span className="text-sm font-semibold text-[#24243A] truncate">{w.name}</span>
                    </div>
                    <span className="text-xs font-mono text-[#77788D] shrink-0">
                      {w.rdns === "window.ethereum" ? "EIP-1193" : "EIP-6963"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-[#E5E5EF] space-y-2">
            <div className="text-[13px] font-medium text-[#77788D]">Preview &amp; Fallback Signer</div>
            <button
              type="button"
              disabled={busy}
              onClick={onSelectEphemeral}
              className="w-full px-4 py-3 bg-[#EDEDFC]/60 border border-[#D8D8F3] hover:border-[#7778C8] hover:bg-[#EDEDFC] rounded-md flex items-center justify-between text-left transition-colors disabled:opacity-50 min-h-[44px]"
            >
              <div className="flex items-center gap-3">
                <KeyRound className="w-4 h-4 text-[#7778C8] shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-[#24243A]">
                    Connect Local Research Wallet
                  </div>
                  <div className="text-[13px] text-[#77788D]">
                    In-memory EIP-191 signer (works even when extensions conflict)
                  </div>
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
