import {
  LayoutDashboard,
  SearchCheck,
  Compass,
  Bookmark,
  Settings,
  X,
} from "lucide-react";

export type NavTab = "overview" | "investigate" | "discover" | "saved" | "settings";

interface SidebarProps {
  activeTab: NavTab | null;
  onSelectTab: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  fixedPriceDisplay: string;
  tokenSymbol: string;
  chainId: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "investigate", label: "Investigate", icon: SearchCheck },
  { id: "discover", label: "Discover", icon: Compass },
  { id: "saved", label: "Saved Reports", icon: Bookmark },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  fixedPriceDisplay,
  tokenSymbol,
  chainId,
}: SidebarProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-[#FFFFFF] border-r border-[#E5E5EF] w-60 select-none">
      {/* Brand Wordmark (Clean single-line lockup) */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E5E5EF]">
        <button
          type="button"
          onClick={() => {
            onSelectTab("overview");
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7778C8] rounded"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#7778C8] shrink-0"
          >
            <path
              d="M12 2L20.66 7V17L12 22L3.34 17V7L12 2Z"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path
              d="M8.5 11.5L11 14L15.8 9"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display text-[17px] font-bold tracking-[-0.02em] text-[#24243A] whitespace-nowrap shrink-0">
            VeriNas
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-[#77788D] hover:text-[#24243A] rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                active
                  ? "bg-[#EDEDFC] text-[#24243A] border border-[#D8D8F3]"
                  : "text-[#77788D] hover:text-[#24243A] hover:bg-[#F5F5FA] border border-transparent"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#7778C8]" : "text-[#77788D]"}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Protocol Reference Summary */}
      <div className="p-4 border-t border-[#E5E5EF] bg-[#FAFAFE] text-[13px] leading-snug space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[#77788D]">
          <span>Network</span>
          <span className="font-mono font-medium text-[#24243A] tabular-nums">
            Testnet ({chainId})
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[#77788D]">
          <span>Service Fee</span>
          <span className="font-mono font-medium text-[#24243A] tabular-nums">
            {fixedPriceDisplay} {tokenSymbol}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[#77788D]">
          <span>Gas Token</span>
          <span className="font-mono font-medium text-[#24243A] tabular-nums">OKB (Testnet)</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#24243A]/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-lg">{navContent}</div>
        </div>
      )}
    </>
  );
}
