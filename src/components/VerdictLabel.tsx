import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Clock,
} from "lucide-react";

export function VerdictLabel({ verdict }: { verdict: string }) {
  const v = verdict || "Unverified";

  if (v === "Supported") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Supported</span>
      </span>
    );
  }
  if (v === "Partially Supported") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Partially Supported</span>
      </span>
    );
  }
  if (v === "Contradicted") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-rose-700 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Contradicted</span>
      </span>
    );
  }
  if (v === "Developing") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5E5FB4] whitespace-nowrap shrink-0">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Developing</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#77788D] whitespace-nowrap shrink-0">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
      <span>Unverified</span>
    </span>
  );
}

export function formatShortAddress(addr?: string | null): string {
  if (!addr) return "—";
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function formatTimestamp(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}
