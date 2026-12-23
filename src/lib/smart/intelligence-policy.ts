import { idValid, versionValid } from "./policy";
export type RuntimeConfig = {
  approvedVersion: string | null;
  hybrid: boolean;
  preferredProvider: "environment" | "openai" | "gemini";
  allowFallback: boolean;
};
export const defaultConfig: RuntimeConfig = {
  approvedVersion: null,
  hybrid: false,
  preferredProvider: "environment",
  allowFallback: true,
};
export const metricNumber = (v: unknown, max = 120000): number => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max)
    throw new Error("Invalid metric");
  return v;
};
const oneOf = <T extends string>(v: unknown, values: readonly T[]): T => {
  if (!values.some((x) => x === v)) throw new Error("Invalid enum");
  return v as T;
};
export function parseConfig(v: unknown): RuntimeConfig {
  const c = v as RuntimeConfig;
  if (
    !c ||
    typeof c.hybrid !== "boolean" ||
    typeof c.allowFallback !== "boolean" ||
    !(c.approvedVersion === null || versionValid(c.approvedVersion)) ||
    (c.hybrid && !c.approvedVersion)
  )
    throw new Error("Invalid config");
  return {
    approvedVersion: c.approvedVersion,
    hybrid: c.hybrid,
    preferredProvider: oneOf(c.preferredProvider, [
      "environment",
      "openai",
      "gemini",
    ] as const),
    allowFallback: c.allowFallback,
  };
}
export function parseMetric(v: Record<string, unknown>) {
  if (
    !idValid(v.id) ||
    !versionValid(v.version) ||
    typeof v.direct !== "boolean" ||
    typeof v.strongMatch !== "boolean" ||
    !Array.isArray(v.calls) ||
    v.calls.length > 12
  )
    throw new Error("Invalid metrics");
  const calls = v.calls.map((raw: unknown) => {
    const c = raw as Record<string, unknown>;
    if (
      !c ||
      typeof c.model !== "string" ||
      !/^[a-zA-Z0-9._:/-]{1,100}$/.test(c.model)
    )
      throw new Error("Invalid model");
    return {
      provider: oneOf(c.provider, ["openai", "gemini"] as const),
      model: c.model,
      operation: oneOf(c.operation, ["answer", "embedding"] as const),
      outcome: oneOf(c.outcome, [
        "complete",
        "failed",
        "output_limit",
        "cancelled",
      ] as const),
      durationMs: metricNumber(c.durationMs),
      inputTokens:
        c.inputTokens == null ? null : metricNumber(c.inputTokens, 10000000),
      outputTokens:
        c.outputTokens == null ? null : metricNumber(c.outputTokens, 10000000),
    };
  });
  return {
    id: v.id,
    version: v.version,
    outcome: oneOf(v.outcome, [
      "complete",
      "partial",
      "failed",
      "cancelled",
    ] as const),
    mode: oneOf(v.mode, ["lexical", "hybrid", "unavailable"] as const),
    direct: v.direct,
    strongMatch: v.strongMatch,
    durationMs: metricNumber(v.durationMs),
    retrievalMs: metricNumber(v.retrievalMs),
    calls,
  };
}
export function parseEvaluation(v: Record<string, unknown>) {
  const rate = (x: unknown) => {
    if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1)
      throw new Error("Invalid evaluation score");
    return x;
  };
  if (
    !idValid(v.id) ||
    !versionValid(v.version) ||
    !versionValid(v.datasetHash) ||
    !Array.isArray(v.locales) ||
    !v.locales.length ||
    v.locales.length > 12
  )
    throw new Error("Invalid evaluation");
  const locales = v.locales.map((raw) => {
    const l = raw as Record<string, unknown>;
    if (
      !l ||
      typeof l.locale !== "string" ||
      !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(l.locale)
    )
      throw new Error("Invalid locale");
    return {
      locale: l.locale,
      count: metricNumber(l.count, 10000),
      recall: rate(l.recall),
      mrr: rate(l.mrr),
      abstention: l.abstention === null ? null : rate(l.abstention),
    };
  });
  const cases = metricNumber(v.cases, 10000);
  if (
    !cases ||
    locales.reduce((n, l) => n + l.count, 0) !== cases ||
    new Set(locales.map((l) => l.locale)).size !== locales.length
  )
    throw new Error("Invalid case totals");
  return {
    id: v.id,
    version: v.version,
    mode: oneOf(v.mode, ["lexical", "hybrid"] as const),
    cases,
    recall: rate(v.recall),
    mrr: rate(v.mrr),
    abstention: rate(v.abstention),
    challengeCases: metricNumber(v.challengeCases, cases),
    challengeRecall: rate(v.challengeRecall),
    hybridCases: metricNumber(v.hybridCases, cases),
    datasetHash: v.datasetHash,
    locales,
  };
}
