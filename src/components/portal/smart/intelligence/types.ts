export type Config = {
  approvedVersion: string | null;
  hybrid: boolean;
  preferredProvider: "environment" | "openai" | "gemini";
  allowFallback: boolean;
};
export type IntelligenceData = {
  days: number;
  approvalMode: "single" | "dual";
  actorId: string;
  turns: {
    total: number;
    complete: number;
    partial: number;
    failed: number;
    cancelled: number;
    strong: number;
    hybrid: number;
    direct: number;
    p95_ms: number;
    retrieval_p95_ms: number;
  };
  trend: { day: string; total: number; complete: number }[];
  providers: {
    provider: string;
    model: string;
    operation: string;
    calls: number;
    failed: number;
    duration_ms: number;
    input_tokens: number;
    output_tokens: number;
    metered: number;
    estimatedCostUsd: number | null;
  }[];
  feedback: { rating: string; count: number }[];
  tickets: { category: string; status: string; count: number }[];
  gaps: { version: string; rating: string; count: number }[];
  versions: {
    version: string;
    model: string;
    documents: number;
    indexed_at: string;
  }[];
  evaluations: {
    id: string;
    version: string;
    mode: string;
    cases: number;
    recall: number;
    mrr: number;
    abstention: number;
    challenge_cases: number;
    challenge_recall: number;
    hybrid_cases: number;
    dataset_hash: string;
    locales: {
      locale: string;
      count: number;
      recall: number;
      mrr: number;
      abstention: number | null;
    }[];
    created_at: string;
  }[];
  policy: Config & { revision: number };
  requests: {
    id: string;
    author_id: string | null;
    reviewer_id: string | null;
    base_revision: number;
    config: Config;
    prior_config: Config | null;
    reason: string;
    status: string;
    created_at: string;
    reviewed_at: string | null;
  }[];
};
export const card =
  "rounded-xl border border-slate-200 bg-white p-5 text-slate-900";
export const button =
  "rounded-lg bg-[#0064E0] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
export const input =
  "w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900";
export const num = (n: number) => n.toLocaleString("en-NG");
export const percent = (n: number, d: number) =>
  d ? ((n / d) * 100).toFixed(1) + "%" : "—";
export const date = (value: string) => new Date(value).toLocaleString("en-NG");
