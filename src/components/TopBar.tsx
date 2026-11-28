import { Menu, Wallet, LogOut, AlertCircle } from "lucide-react";
import type { AuthUser, VeriNasPublicConfig, WalletBalances } from "../types";
import { formatShortAddress } from "./VerdictLabel";

interface TopBarProps {
  sectionTitle: string;
  config: VeriNasPublicConfig | null;
  authUser: AuthUser | null;
  walletChainId: number | null;
  balances: WalletBalances | null;
  walletBusy: boolean;
  signerType: "injected" | "ephemeral" | null;
  onOpenMobileMenu: () => void;
  onOpenConnectModal: () => void;
  onSwitchToXLayer: () => void;
  onDisconnect: () => void;
}

export function TopBar({
  sectionTitle,
  config,
  authUser,
  walletChainId,
  balances,
  walletBusy,
  signerType,
  onOpenMobileMenu,
  onOpenConnectModal,
  onSwitchToXLayer,
  onDisconnect,
}: TopBarProps) {
  const expectedChainId = config?.chainId || 1952;
  const tokenSymbol = config?.tokenSymbol || balances?.tokenSymbol || "vUSDT";
  const wrongNetwork = Boolean(
    authUser &&
      signerType === "injected" &&
      walletChainId !== null &&
      walletChainId !== expectedChainId
  );

  return (
    <header className="h-16 px-4 sm:px-6 border-b border-[#E5E5EF] bg-[#FFFFFF] flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation"
          className="lg:hidden p-2 text-[#77788D] hover:text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#F5F5FA] min-h-[40px] min-w-[40px] flex items-center justify-center"
        >
          <Menu className="w-4 h-4" />
        </button>
        <span className="font-display text-base font-semibold tracking-[-0.01em] text-[#24243A] truncate">
          {sectionTitle}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {wrongNetwork && (
          <button
            type="button"
            onClick={onSwitchToXLayer}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Switch to Testnet ({expectedChainId})</span>
          </button>
        )}

        {authUser ? (
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-3 text-[13px] text-[#77788D] font-mono tabular-nums">
              <span>
                {balances ? `${balances.usdt0Balance} ${tokenSymbol}` : `— ${tokenSymbol}`}
              </span>
              <span aria-hidden="true" className="text-[#C4C4D8]">
                /
              </span>
              <span>{balances ? `${balances.okbBalance} OKB` : "— OKB"}</span>
            </div>

            <div className="flex items-center gap-2 px-3 py-2 bg-[#EDEDFC] border border-[#D8D8F3] rounded-md text-[13px] font-mono text-[#24243A] whitespace-nowrap shrink-0">
              <span>{formatShortAddress(authUser.walletAddress)}</span>
              {signerType === "ephemeral" && (
                <span className="text-[#77788D] font-sans font-medium">· Local Signer</span>
              )}
            </div>

            <button
              type="button"
              onClick={onDisconnect}
              title="Disconnect wallet"
              className="p-2 text-[#77788D] hover:text-[#24243A] border border-[#E5E5EF] rounded-md hover:bg-[#F5F5FA] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={walletBusy}
            onClick={onOpenConnectModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px] shadow-[0_1px_2px_rgba(119,120,200,0.2)]"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>{walletBusy ? "Connecting..." : "Connect Wallet"}</span>
          </button>
        )}
      </div>
    </header>
  );
}
