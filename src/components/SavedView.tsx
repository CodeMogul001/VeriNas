import { useEffect, useState } from "react";
import { BookmarkMinus, ArrowUpRight } from "lucide-react";
import { api } from "../lib/api";
import type { AuthUser } from "../types";
import { VerdictLabel, formatShortAddress, formatTimestamp } from "./VerdictLabel";

export function SavedView({
  authUser,
  onOpenReport,
  onOpenDiscover,
}: {
  authUser: AuthUser | null;
  onOpenReport: (id: string) => void;
  onOpenDiscover: () => void;
}) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);

  const load = () => {
    if (!authUser) return;
    setLoading(true);
    api
      .getSavedReports()
      .then((res) => setItems(res.savedReports))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [authUser?.walletAddress]);

  const handleRemove = async (id: string) => {
    await api.unsaveReport(id);
    setItems((prev) => prev.filter((item) => String(item.id) !== id));
  };

  if (!authUser) {
    return (
      <div className="max-w-4xl bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-8 space-y-3 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A]">
          Saved Reports
        </h1>
        <p className="text-[15px] sm:text-base text-[#77788D] leading-[1.6]">
          Connect and sign in with your wallet to bookmark intelligence reports across sessions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A]">
            Saved Intelligence Reports
          </h1>
          <p className="text-[15px] sm:text-base text-[#77788D] leading-[1.6] mt-2">
            Bookmarked verification reports associated with{" "}
            <span className="font-mono font-medium text-[#24243A]">{formatShortAddress(authUser.walletAddress)}</span>.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="h-40 bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg animate-pulse shadow-[0_1px_3px_rgba(36,36,58,0.04)]" />
      ) : items.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          <div className="text-[15px] text-[#77788D] leading-[1.6]">
            No saved reports yet. Open any public or personal report and click Save Report.
          </div>
          <button
            type="button"
            onClick={onOpenDiscover}
            className="px-4 py-2 text-sm font-semibold bg-[#7778C8] text-white rounded-md hover:bg-[#6667B8] whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Browse Public Reports
          </button>
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg divide-y divide-[#E5E5EF] shadow-[0_1px_3px_rgba(36,36,58,0.04)] overflow-hidden">
          {items.map((item) => {
            const id = String(item.id);
            return (
              <div
                key={id}
                className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-[#F9F9FD] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenReport(id)}
                  className="text-left space-y-1 flex-1 min-w-0"
                >
                  <div className="text-[16px] sm:text-[17px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A] truncate">
                    {String(item.title)}
                  </div>
                  <div className="text-[13px] text-[#77788D]">
                    {String(item.project_name)} · {String(item.category)} · Saved{" "}
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(String(item.saved_at))}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-4 shrink-0">
                  {Boolean(item.assessment) && (
                    <VerdictLabel verdict={String(item.assessment)} />
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenReport(id)}
                    className="text-sm font-semibold text-[#5E5FB4] hover:text-[#4B4C9E] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(id)}
                    title="Remove from saved"
                    className="p-1.5 text-[#77788D] hover:text-rose-700 rounded"
                  >
                    <BookmarkMinus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
