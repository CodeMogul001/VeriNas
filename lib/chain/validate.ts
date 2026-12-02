import { isAddress, isHash, getAddress } from "viem";
import { z } from "zod";

export const INVESTIGATION_TYPES = [
  "wallet_intelligence",
  "transaction_analysis",
  "fund_flow",
  "wallet_relationship",
  "suspicious_activity",
] as const;
export type InvestigationType = (typeof INVESTIGATION_TYPES)[number];

export const TYPE_LABELS: Record<InvestigationType, string> = {
  wallet_intelligence: "Wallet Intelligence",
  transaction_analysis: "Transaction Analysis",
  fund_flow: "Fund Flow Tracing",
  wallet_relationship: "Wallet Relationship Analysis",
  suspicious_activity: "Suspicious Activity Investigation",
};

export const addressSchema = z.string().refine((v) => isAddress(v, { strict: false }), "Invalid address").transform((v) => getAddress(v));
export const hashSchema = z.string().refine((v) => isHash(v), "Invalid transaction hash").transform((v) => v.toLowerCase() as `0x${string}`);

export const createInvestigationSchema = z
  .object({
    type: z.enum(INVESTIGATION_TYPES),
    address: addressSchema.optional(),
    txHash: hashSchema.optional(),
    objective: z.string().trim().max(500).optional(),
    maxDepth: z.number().int().min(1).max(4).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "transaction_analysis") {
      if (!v.txHash) ctx.addIssue({ code: "custom", message: "Transaction hash required", path: ["txHash"] });
    } else if (!v.address) {
      ctx.addIssue({ code: "custom", message: "Wallet address required", path: ["address"] });
    }
  });
