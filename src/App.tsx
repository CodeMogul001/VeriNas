import { useEffect, useState, useCallback } from "react";
import { api, setAuthToken } from "./lib/api";
import {
  clearActiveInjectedProvider,
  connectInjectedWallet,
  createEphemeralResearchSigner,
  formatWalletError,
  type Eip1193Provider,
} from "./lib/wallet";
import type { AuthUser, VeriNasPublicConfig, WalletBalances } from "./types";
import { Sidebar, type NavTab } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WalletModal } from "./components/WalletModal";
import { OverviewView } from "./components/OverviewView";
import { InvestigateView } from "./components/InvestigateView";
import { DiscoverView } from "./components/DiscoverView";
import { SavedView } from "./components/SavedView";
import { SettingsView } from "./components/SettingsView";
import { ReportView } from "./components/ReportView";

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("report");
  });
  const [activeInvestigationId, setActiveInvestigationId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  const [config, setConfig] = useState<VeriNasPublicConfig | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [signerType, setSignerType] = useState<"injected" | "ephemeral" | null>(null);
  const [switchFn, setSwitchFn] = useState<(() => Promise<void>) | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [balances, setBalances] = useState<WalletBalances | null>(null);

  const [overview, setOverview] = useState<{
    recentPublished: Array<Record<string, unknown>>;
    trending: Array<Record<string, unknown>>;
    myInvestigations: Array<Record<string, unknown>>;
    myPayments: Array<Record<string, unknown>>;
    savedCount: number;
    pricing: { display: string; raw: string; decimals: number };
  } | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  const loadConfig = useCallback(() => {
    api.getConfig().then(setConfig).catch(() => {});
  }, []);

  const loadOverview = useCallback(() => {
    setOverviewLoading(true);
    api
      .getOverview()
      .then(setOverview)
      .catch(() => {})
      .finally(() => setOverviewLoading(false));
  }, []);

  const refreshBalances = useCallback((address: string) => {
    api.getWalletBalances(address).then(setBalances).catch(() => {});
  }, []);

  useEffect(() => {
    loadConfig();
    loadOverview();
  }, [loadConfig, loadOverview]);

  useEffect(() => {
    if (authUser) {
      refreshBalances(authUser.walletAddress);
      loadOverview();
    } else {
      setBalances(null);
    }
  }, [authUser?.walletAddress, refreshBalances, loadOverview]);

  const authenticateWithSigner = async (
    address: string,
    chainId: number,
    signMessage: (msg: string) => Promise<`0x${string}`>,
    kind: "injected" | "ephemeral",
    switchToXLayer?: () => Promise<void>
  ) => {
    setWalletBusy(true);
    setWalletError(null);
    try {
      const challenge = await api.requestChallenge(address);
      const signature = await signMessage(challenge.message);
      const verified = await api.verifySignature(address, challenge.nonce, signature);
      setAuthToken(verified.token);
      setAuthUser(verified.user);
      setWalletChainId(chainId);
      setSignerType(kind);
      setSwitchFn(() => switchToXLayer || null);
      setWalletModalOpen(false);
    } catch (err) {
      setWalletError(formatWalletError(err));
    } finally {
      setWalletBusy(false);
    }
  };

  const handleConnectInjected = async (provider?: Eip1193Provider) => {
    setWalletBusy(true);
    setWalletError(null);
    try {
      const wallet = await connectInjectedWallet(provider);
      await authenticateWithSigner(
        wallet.address,
        wallet.chainId,
        wallet.signMessage,
        "injected",
        wallet.switchToXLayer
      );
    } catch (err) {
      setWalletError(formatWalletError(err));
      setWalletBusy(false);
    }
  };

  const handleConnectEphemeral = async () => {
    const signer = createEphemeralResearchSigner();
    await authenticateWithSigner(
      signer.address,
      signer.chainId,
      signer.signMessage,
      "ephemeral"
    );
  };

  const handleSwitchToXLayer = async () => {
    if (!switchFn) return;
    try {
      await switchFn();
      setWalletChainId(1952);
    } catch (err) {
      setWalletError(formatWalletError(err));
    }
  };

  const handleDisconnect = () => {
    clearActiveInjectedProvider();
    setAuthToken(null);
    setAuthUser(null);
    setWalletChainId(null);
    setSignerType(null);
    setSwitchFn(null);
    setBalances(null);
    setActiveInvestigationId(null);
    loadOverview();
  };

  const buildCleanUrlWithoutReport = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("report");
    const search = url.searchParams.toString();
    return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
  }, []);

  const openReport = useCallback(
    (id: string) => {
      setSelectedReportId(id);
      setMobileMenuOpen(false);
      setWalletError(null);
      const url = new URL(window.location.href);
      url.searchParams.set("report", id);
      const nextUrl = `${url.pathname}?${url.searchParams.toString()}${url.hash}`;
      window.history.pushState({ reportId: id, tab: activeTab }, "", nextUrl);
    },
    [activeTab]
  );

  const closeReport = useCallback(() => {
    setSelectedReportId(null);
    const nextUrl = buildCleanUrlWithoutReport();
    window.history.replaceState({ reportId: null, tab: activeTab }, "", nextUrl);
  }, [activeTab, buildCleanUrlWithoutReport]);

  const selectTab = useCallback(
    (tab: NavTab, options?: { preserveInvestigation?: boolean }) => {
      setSelectedReportId(null);
      setMobileMenuOpen(false);
      setWalletError(null);
      if (!options?.preserveInvestigation) {
        setActiveInvestigationId(null);
      }
      setActiveTab(tab);
      const nextUrl = buildCleanUrlWithoutReport();
      window.history.replaceState({ reportId: null, tab }, "", nextUrl);
    },
    [buildCleanUrlWithoutReport]
  );

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const reportParam = params.get("report");
      setSelectedReportId(reportParam);
      setMobileMenuOpen(false);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const sectionTitle = selectedReportId
    ? "Intelligence Report"
    : activeTab === "overview"
      ? "Overview"
      : activeTab === "investigate"
        ? "Investigate Claim"
        : activeTab === "discover"
          ? "Discover Reports"
          : activeTab === "saved"
            ? "Saved Reports"
            : "Settings & Payment Ledger";

  return (
    <div className="min-h-screen flex bg-[#F5F5FA] text-[#24243A]">
      <Sidebar
        activeTab={selectedReportId ? null : activeTab}
        onSelectTab={(tab) => selectTab(tab)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        fixedPriceDisplay={config?.fixedPriceDisplay || "5.00"}
        tokenSymbol={config?.tokenSymbol || "vUSDT"}
        chainId={config?.chainId || 1952}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          sectionTitle={sectionTitle}
          config={config}
          authUser={authUser}
          walletChainId={walletChainId}
          balances={balances}
          walletBusy={walletBusy}
          signerType={signerType}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenConnectModal={() => {
            setWalletError(null);
            setWalletModalOpen(true);
          }}
          onSwitchToXLayer={handleSwitchToXLayer}
          onDisconnect={handleDisconnect}
        />

        <div className="bg-[#EDEDFC] border-b border-[#D8D8F3] px-4 sm:px-6 py-2.5 text-[13px] leading-snug text-[#24243A] flex flex-wrap items-center justify-between gap-2">
          <span>
            {config?.testnetNotice ||
              "VeriNas is currently operating on X Layer Testnet. All tokens used in this environment are for testing and have no real monetary value."}
          </span>
          <a
            href={config?.explorerUrl || "https://www.okx.com/web3/explorer/xlayer-test"}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12px] font-semibold text-[#5E5FB4] hover:text-[#4B4C9E] underline underline-offset-2 whitespace-nowrap shrink-0"
          >
            Testnet Explorer (Chain {config?.chainId || 1952})
          </a>
        </div>

        {walletError && !walletModalOpen && (
          <div className="mx-4 sm:mx-6 mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-[13px] leading-relaxed text-rose-800 shadow-[0_1px_2px_rgba(36,36,58,0.03)]">
            <span className="min-w-0 tech-wrap">{walletError}</span>
            <div className="flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={handleConnectEphemeral}
                className="text-sm font-semibold text-[#5E5FB4] hover:text-[#4B4C9E] underline underline-offset-2 whitespace-nowrap"
              >
                Use Local Research Wallet
              </button>
              <button
                type="button"
                onClick={() => setWalletError(null)}
                className="text-sm font-semibold text-rose-700 hover:text-rose-900 underline underline-offset-2 whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {selectedReportId ? (
            <ReportView
              reportId={selectedReportId}
              config={config}
              authUser={authUser}
              onBack={closeReport}
            />
          ) : activeTab === "overview" ? (
            <OverviewView
              config={config}
              authUser={authUser}
              balances={balances}
              overview={overview}
              loading={overviewLoading}
              onStartInvestigate={() => selectTab("investigate")}
              onOpenDiscover={() => selectTab("discover")}
              onOpenReport={openReport}
              onResumeInvestigation={(id) => {
                setActiveInvestigationId(id);
                selectTab("investigate", { preserveInvestigation: true });
              }}
              onOpenSaved={() => selectTab("saved")}
            />
          ) : activeTab === "investigate" ? (
            <InvestigateView
              config={config}
              authUser={authUser}
              walletChainId={walletChainId}
              balances={balances}
              signerType={signerType}
              activeInvestigationId={activeInvestigationId}
              onSetActiveInvestigationId={(id) => {
                setActiveInvestigationId(id);
                loadOverview();
              }}
              onRefreshBalances={() => {
                if (authUser) refreshBalances(authUser.walletAddress);
              }}
              onConnectWallet={() => {
                setWalletError(null);
                setWalletModalOpen(true);
              }}
              onSwitchToXLayer={handleSwitchToXLayer}
              onReportReady={(id) => {
                setActiveInvestigationId(null);
                loadOverview();
                openReport(id);
              }}
            />
          ) : activeTab === "discover" ? (
            <DiscoverView onOpenReport={openReport} />
          ) : activeTab === "saved" ? (
            <SavedView
              authUser={authUser}
              onOpenReport={openReport}
              onOpenDiscover={() => selectTab("discover")}
            />
          ) : (
            <SettingsView
              config={config}
              authUser={authUser}
              onConfigUpdated={() => {
                loadConfig();
                loadOverview();
              }}
            />
          )}
        </main>
      </div>

      <WalletModal
        open={walletModalOpen}
        busy={walletBusy}
        error={walletError}
        onClose={() => setWalletModalOpen(false)}
        onSelectInjected={(provider) => handleConnectInjected(provider)}
        onSelectEphemeral={handleConnectEphemeral}
      />
    </div>
  );
}
