import type {
  AuthUser,
  InvestigationCategory,
  PaymentIntentData,
  ReportDetailResponse,
  VeriNasPublicConfig,
  WalletBalances,
} from "../types";

// Held strictly in React/JS memory — never persisted to localStorage or sessionStorage
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (inMemoryToken) {
    headers.set("Authorization", `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getConfig: () => apiFetch<VeriNasPublicConfig>("/api/v1/config"),

  verifyNetworkRpc: () =>
    apiFetch<{
      connected: boolean;
      chainId: number | null;
      latestBlock: number | null;
      rpcUrl: string;
      error?: string;
    }>("/api/v1/network/verify"),

  requestChallenge: (walletAddress: string) =>
    apiFetch<{ nonce: string; message: string; expiresAt: string }>(
      "/api/v1/auth/challenge",
      {
        method: "POST",
        body: JSON.stringify({ walletAddress }),
      }
    ),

  verifySignature: (walletAddress: string, nonce: string, signature: string) =>
    apiFetch<{ token: string; user: AuthUser }>("/api/v1/auth/verify", {
      method: "POST",
      body: JSON.stringify({ walletAddress, nonce, signature }),
    }),

  getWalletBalances: (address: string) =>
    apiFetch<WalletBalances>(`/api/v1/wallet/balances/${address}`),

  getOverview: () =>
    apiFetch<{
      recentPublished: Array<Record<string, unknown>>;
      trending: Array<Record<string, unknown>>;
      myInvestigations: Array<Record<string, unknown>>;
      myPayments: Array<Record<string, unknown>>;
      savedCount: number;
      pricing: { display: string; raw: string; decimals: number };
    }>("/api/v1/overview"),

  listPublicReports: (params: { search?: string; category?: string; verdict?: string }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.category) qs.set("category", params.category);
    if (params.verdict) qs.set("verdict", params.verdict);
    return apiFetch<{ reports: Array<Record<string, unknown>> }>(
      `/api/v1/reports?${qs.toString()}`
    );
  },

  getReport: (id: string) => apiFetch<ReportDetailResponse>(`/api/v1/reports/${id}`),

  verifyReportHash: (id: string, payload?: unknown) =>
    apiFetch<{
      investigationId: string;
      version: number;
      storedCommitmentHash: string;
      recomputedKeccak256: string;
      matchesStoredCommitment: boolean;
      onchainRecord: Record<string, unknown> | null;
    }>(`/api/v1/reports/${id}/verify-hash`, {
      method: "POST",
      body: JSON.stringify(payload ? { payload } : {}),
    }),

  createInvestigation: (body: {
    title: string;
    claim: string;
    projectName: string;
    websiteUrl?: string;
    contractAddress?: string;
    targetNetwork?: string;
    category: InvestigationCategory;
    isPublic?: boolean;
  }) =>
    apiFetch<{
      investigationId: string;
      status: string;
      currentStage: string;
      paymentIntent: PaymentIntentData;
    }>("/api/v1/investigations", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getInvestigationStatus: (id: string) =>
    apiFetch<{
      investigation: Record<string, unknown>;
      paymentIntent: Record<string, unknown> | null;
      payment: Record<string, unknown> | null;
      refund: Record<string, unknown> | null;
      agentRuns: Array<Record<string, unknown>>;
    }>(`/api/v1/investigations/${id}`),

  verifyPayment: (
    id: string,
    body: { mode: "XLAYER_TESTNET_TX"; txHash: string }
  ) =>
    apiFetch<{
      ok: boolean;
      paymentId?: string;
      status: string;
      verificationMode?: string;
      message: string;
    }>(`/api/v1/investigations/${id}/verify-payment`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  resumeInvestigation: (id: string) =>
    apiFetch<{ ok: boolean; status: string }>(`/api/v1/investigations/${id}/resume`, {
      method: "POST",
    }),

  recordRegistryCommit: (id: string, txHash: string) =>
    apiFetch<{ ok: boolean; txHash: string; blockNumber: number }>(
      `/api/v1/investigations/${id}/registry-commit`,
      {
        method: "POST",
        body: JSON.stringify({ txHash }),
      }
    ),

  getSavedReports: () =>
    apiFetch<{ savedReports: Array<Record<string, unknown>> }>("/api/v1/saved-reports"),

  saveReport: (id: string) =>
    apiFetch<{ saved: boolean }>(`/api/v1/saved-reports/${id}`, { method: "POST" }),

  unsaveReport: (id: string) =>
    apiFetch<{ saved: boolean }>(`/api/v1/saved-reports/${id}`, { method: "DELETE" }),

  getPaymentHistory: () =>
    apiFetch<{
      intents: Array<Record<string, unknown>>;
      payments: Array<Record<string, unknown>>;
      refunds: Array<Record<string, unknown>>;
    }>("/api/v1/payments/history"),

  updateFixedPrice: (priceUsdt0: string) =>
    apiFetch<{ updated: boolean; pricing: { display: string; raw: string } }>(
      "/api/v1/admin/price",
      {
        method: "POST",
        body: JSON.stringify({ priceUsdt0 }),
      }
    ),
};
