import { useEffect, useState } from "react";
import { Search, ArrowUpRight } from "lucide-react";
import { api } from "../lib/api";
import { VerdictLabel, formatShortAddress, formatTimestamp } from "./VerdictLabel";

const CATEGORIES = [
  "All",
  "Project legitimacy",
  "Smart contract audit verification",
  "Partnership verification",
  "Funding and investment claims",
  "Token supply and utility claims",
  "Protocol activity and exploit claims",
  "Custom Web3 claim investigations",
];

const VERDICTS = [
  "All",
  "Supported",
  "Partially Supported",
  "Contradicted",
  "Unverified",
  "Developing",
];

export function DiscoverView({ onOpenReport }: { onOpenReport: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [verdict, setVerdict] = useState("All");
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .listPublicReports({ search, category, verdict })
      .then((res) => {
        if (!cancelled) setReports(res.reports);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load reports");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search, category, verdict]);

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[36px] sm:text-[40px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#24243A]">
            Public Intelligence Archive
          </h1>
          <p className="text-[15px] sm:text-base text-[#77788D] leading-[1.6] mt-2">
            All public reports are readable without payment and include canonical Keccak-256 report hashes.
          </p>
        </div>
        <span className="text-[13px] font-mono text-[#77788D] tabular-nums shrink-0">
          {reports.length} report(s)
        </span>
      </div>

      {/* Filter Bar */}
      <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-4 grid grid-cols-1 md:grid-cols-3 gap-3 shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
        <div className="relative">
          <Search className="w-4 h-4 text-[#77788D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search project, claim, or contract 0x..."
            className="w-full pl-9 pr-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] placeholder:text-[#77788D] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              Category: {c}
            </option>
          ))}
        </select>

        <select
          value={verdict}
          onChange={(e) => setVerdict(e.target.value)}
          aria-label="Filter by verdict"
          className="px-3 py-2 bg-[#F5F5FA] border border-[#E5E5EF] rounded-md text-[15px] text-[#24243A] focus:outline-none focus:border-[#7778C8] focus:bg-[#FFFFFF] min-h-[42px]"
        >
          {VERDICTS.map((v) => (
            <option key={v} value={v}>
              Verdict: {v}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-[15px] text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-28 bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg shadow-[0_1px_3px_rgba(36,36,58,0.04)]" />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg p-8 text-center text-[15px] text-[#77788D] leading-[1.6] shadow-[0_1px_3px_rgba(36,36,58,0.04)]">
          No published reports match the active filter criteria.
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#E5E5EF] rounded-lg divide-y divide-[#E5E5EF] shadow-[0_1px_3px_rgba(36,36,58,0.04)] overflow-hidden">
          {reports.map((rep) => {
            const id = String(rep.id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onOpenReport(id)}
                className="w-full p-5 text-left hover:bg-[#F9F9FD] transition-colors flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <h2 className="text-[17px] sm:text-[18px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#24243A]">
                    {String(rep.title)}
                  </h2>
                  <p className="text-[15px] text-[#77788D] leading-[1.6] line-clamp-2">
                    {String(rep.executive_summary || rep.raw_claim)}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#77788D] pt-1">
                    <span className="font-medium text-[#24243A]">{String(rep.project_name)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{String(rep.category)}</span>
                    {Boolean(rep.contract_address) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatShortAddress(String(rep.contract_address))}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(String(rep.completed_at))}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0">
                  <div className="text-left lg:text-right space-y-1">
                    <VerdictLabel verdict={String(rep.assessment)} />
                    <div className="text-[13px] font-mono text-[#77788D] tabular-nums">
                      Evidence score: {Number(rep.confidence_score || 0).toFixed(1)}%
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#77788D]" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
