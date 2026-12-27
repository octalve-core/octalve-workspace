import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { cleanText, idValid } from "./policy";
import { approvalMode, mayReview } from "./approval-mode";
import {
  defaultConfig,
  parseConfig,
  parseEvaluation,
  parseMetric,
  type RuntimeConfig,
} from "./intelligence-policy";

type Policy = RuntimeConfig & { revision: number };
export async function readPolicy(): Promise<Policy> {
  const [p] = await prisma.$queryRaw<
    Policy[]
  >`SELECT revision,approved_version AS "approvedVersion",hybrid,preferred_provider AS "preferredProvider",allow_fallback AS "allowFallback" FROM octalve_smart.runtime_policy WHERE singleton=true`;
  return p ?? { ...defaultConfig, revision: 0 };
}
export async function recordMetric(body: Record<string, unknown>) {
  const m = parseMetric(body);
  await prisma.$transaction(async (tx) => {
    const added =
      await tx.$executeRaw`INSERT INTO octalve_smart.turn_metrics(id,version,outcome,mode,strong_match,direct,duration_ms,retrieval_ms) VALUES(${m.id},${m.version},${m.outcome},${m.mode},${m.strongMatch},${m.direct},${m.durationMs},${m.retrievalMs}) ON CONFLICT DO NOTHING`;
    if (added)
      await tx.$executeRaw`INSERT INTO octalve_smart.provider_metrics(turn_id,ordinal,provider,model,operation,outcome,duration_ms,input_tokens,output_tokens)
      SELECT ${m.id},ordinal,provider,model,operation,outcome,duration_ms,input_tokens,output_tokens FROM jsonb_to_recordset(${JSON.stringify(m.calls.map((c, i) => ({ ordinal: i, provider: c.provider, model: c.model, operation: c.operation, outcome: c.outcome, duration_ms: c.durationMs, input_tokens: c.inputTokens, output_tokens: c.outputTokens })))}::jsonb)
      AS r(ordinal int,provider text,model text,operation text,outcome text,duration_ms int,input_tokens int,output_tokens int)`;
  });
  return { ok: true };
}
export async function recordEvaluation(body: Record<string, unknown>) {
  const e = parseEvaluation(body);
  await prisma.$executeRaw`INSERT INTO octalve_smart.evaluation_runs(id,version,mode,cases,recall,mrr,abstention,challenge_cases,challenge_recall,hybrid_cases,dataset_hash,locales) VALUES(${e.id},${e.version},${e.mode},${e.cases},${e.recall},${e.mrr},${e.abstention},${e.challengeCases},${e.challengeRecall},${e.hybridCases},${e.datasetHash},${JSON.stringify(e.locales)}::jsonb) ON CONFLICT DO NOTHING`;
  return { ok: true };
}
export async function reviewPolicy(
  actor: string,
  sessionId: string,
  body: Record<string, unknown>,
) {
  if (body.action === "propose") {
    const c = parseConfig(body.config),
      reason = cleanText(body.reason, 500);
    const p = await readPolicy();
    // An existing immutable index and a qualified hybrid evaluation are preconditions.
    if (c.approvedVersion) {
      const rows = await prisma.$queryRaw<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM octalve_smart.documents WHERE version=${c.approvedVersion}`;
      if (!rows[0]?.count) throw new Error("Version is not indexed");
    }
    await prisma.$executeRaw`INSERT INTO octalve_smart.policy_requests(id,author_id,base_revision,config,reason) VALUES(${randomUUID()},${actor},${p.revision},${JSON.stringify(c)}::jsonb,${reason})`;
    return { ok: true };
  }
  if (
    body.action !== "review" ||
    !idValid(body.id) ||
    !["APPLIED", "REJECTED"].includes(String(body.status))
  )
    throw new Error("Invalid review");
  return prisma.$transaction(async (tx) => {
    // Recheck the live actor and non-impersonated session under shared row locks.
    const [authorized] = await tx.$queryRaw<{ id: string }[]>`SELECT u.id FROM public."User" u JOIN public."Session" s ON s."userId"=u.id WHERE u.id=${actor} AND u.role='SUPER_ADMIN' AND NOT COALESCE(u.banned,false) AND u."deactivatedAt" IS NULL AND s.id=${sessionId} AND s."expiresAt">now() AND s."impersonatedBy" IS NULL FOR SHARE OF u,s`;
    if (!authorized) throw new Error("Administrator session expired");
    const [request] = await tx.$queryRaw<
      {
        id: string;
        author_id: string | null;
        base_revision: number;
        config: RuntimeConfig;
        status: string;
      }[]
    >`SELECT id,author_id,base_revision,config,status FROM octalve_smart.policy_requests WHERE id=${body.id} FOR UPDATE`;
    if (
      !request ||
      !mayReview(approvalMode(), actor, request.author_id, request.status)
    )
      throw new Error("Eligible pending review required");
    if (body.status === "REJECTED") {
      await tx.$executeRaw`UPDATE octalve_smart.policy_requests SET status='REJECTED',reviewer_id=${actor},reviewed_at=now() WHERE id=${request.id}`;
      return { ok: true };
    }
    const [prior] = await tx.$queryRaw<
      Policy[]
    >`SELECT revision,approved_version AS "approvedVersion",hybrid,preferred_provider AS "preferredProvider",allow_fallback AS "allowFallback" FROM octalve_smart.runtime_policy WHERE singleton=true FOR UPDATE`;
    if (!prior || prior.revision !== request.base_revision)
      throw new Error("Policy changed. Submit a fresh proposal.");
    const c = parseConfig(request.config);
    if (c.hybrid) {
      const [gate] = await tx.$queryRaw<
        { accepted: boolean }[]
      >`SELECT EXISTS(SELECT 1 FROM octalve_smart.evaluation_runs WHERE version=${c.approvedVersion} AND mode='hybrid' AND cases>=200 AND challenge_cases>=20 AND challenge_recall>=0.75 AND hybrid_cases>=10 AND recall>=0.85 AND mrr>=0.75 AND abstention>=0.9 AND jsonb_array_length(locales)>=3 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(locales) l WHERE (l->>'count')::int<10 OR (l->>'recall')::float8<0.75)) AS accepted`;
      if (!gate?.accepted)
        throw new Error(
          "Hybrid release requires a qualified 200-case multilingual benchmark",
        );
    }
    await tx.$executeRaw`UPDATE octalve_smart.runtime_policy SET approved_version=${c.approvedVersion},hybrid=${c.hybrid},preferred_provider=${c.preferredProvider},allow_fallback=${c.allowFallback},revision=revision+1,updated_at=now() WHERE singleton=true`;
    await tx.$executeRaw`UPDATE octalve_smart.policy_requests SET status='APPLIED',reviewer_id=${actor},reviewed_at=now(),prior_config=${JSON.stringify(prior)}::jsonb WHERE id=${request.id}`;
    return { ok: true };
  });
}

type ProviderAggregate = {
  provider: string;
  model: string;
  operation: string;
  calls: number;
  failed: number;
  duration_ms: number;
  input_tokens: number;
  output_tokens: number;
  metered: number;
};
function rateCard() {
  try {
    const parsed = JSON.parse(
      process.env.SMART_COST_RATE_JSON ?? "{}",
    ) as Record<string, { inputPerMillion: number; outputPerMillion: number }>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
export async function dashboard(days: number) {
  const [
    turns,
    trend,
    providers,
    feedback,
    tickets,
    gaps,
    versions,
    evaluations,
    policy,
    requests,
  ] = await Promise.all([
    prisma.$queryRaw<
      {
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
      }[]
    >`SELECT count(*)::int AS total,count(*) FILTER(WHERE outcome='complete')::int AS complete,count(*) FILTER(WHERE outcome='partial')::int AS partial,count(*) FILTER(WHERE outcome='failed')::int AS failed,count(*) FILTER(WHERE outcome='cancelled')::int AS cancelled,count(*) FILTER(WHERE strong_match)::int AS strong,count(*) FILTER(WHERE mode='hybrid')::int AS hybrid,count(*) FILTER(WHERE direct)::int AS direct,COALESCE(percentile_cont(.95) WITHIN GROUP(ORDER BY duration_ms),0)::int AS p95_ms,COALESCE(percentile_cont(.95) WITHIN GROUP(ORDER BY retrieval_ms),0)::int AS retrieval_p95_ms FROM octalve_smart.turn_metrics WHERE created_at>=now()-make_interval(days=>${days}::int)`,
    prisma.$queryRaw`SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,count(*)::int AS total,count(*) FILTER(WHERE outcome='complete')::int AS complete FROM octalve_smart.turn_metrics WHERE created_at>=now()-make_interval(days=>${days}::int) GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<
      ProviderAggregate[]
    >`SELECT p.provider,p.model,p.operation,count(*)::int AS calls,count(*) FILTER(WHERE p.outcome NOT IN ('complete','output_limit'))::int AS failed,COALESCE(avg(p.duration_ms),0)::int AS duration_ms,COALESCE(sum(p.input_tokens),0)::float8 AS input_tokens,COALESCE(sum(p.output_tokens),0)::float8 AS output_tokens,count(*) FILTER(WHERE p.input_tokens IS NOT NULL AND p.output_tokens IS NOT NULL)::int AS metered FROM octalve_smart.provider_metrics p JOIN octalve_smart.turn_metrics t ON t.id=p.turn_id WHERE t.created_at>=now()-make_interval(days=>${days}::int) GROUP BY 1,2,3 ORDER BY calls DESC LIMIT 50`,
    prisma.$queryRaw`SELECT rating,count(*)::int AS count FROM octalve_smart.feedback WHERE created_at>=now()-make_interval(days=>${days}::int) GROUP BY rating ORDER BY rating`,
    prisma.$queryRaw`SELECT category,status,count(*)::int AS count FROM octalve_smart.tickets GROUP BY category,status ORDER BY category,status`,
    prisma.$queryRaw`SELECT version,rating,count(*)::int AS count FROM octalve_smart.feedback WHERE created_at>=now()-make_interval(days=>${days}::int) AND rating<>'helpful' GROUP BY version,rating ORDER BY count DESC LIMIT 30`,
    prisma.$queryRaw`SELECT v.version,v.model,v.indexed_at,count(d.id)::int AS documents FROM octalve_smart.versions v LEFT JOIN octalve_smart.documents d ON d.version=v.version GROUP BY v.version ORDER BY v.indexed_at DESC LIMIT 100`,
    prisma.$queryRaw`SELECT id,version,mode,cases,recall,mrr,abstention,challenge_cases,challenge_recall,hybrid_cases,dataset_hash,locales,created_at FROM octalve_smart.evaluation_runs ORDER BY created_at DESC LIMIT 30`,
    readPolicy(),
    prisma.$queryRaw`SELECT id,author_id,reviewer_id,base_revision,config,prior_config,reason,status,created_at,reviewed_at FROM octalve_smart.policy_requests ORDER BY created_at DESC LIMIT 30`,
  ]);
  const rates = rateCard();
  const providerRows = providers.map((p) => {
    const rate = rates[p.provider + ":" + p.model];
    const valid =
      rate &&
      Number.isFinite(rate.inputPerMillion) &&
      Number.isFinite(rate.outputPerMillion) &&
      rate.inputPerMillion >= 0 &&
      rate.outputPerMillion >= 0;
    return {
      ...p,
      estimatedCostUsd:
        valid && p.metered === p.calls
          ? (p.input_tokens * rate.inputPerMillion +
              p.output_tokens * rate.outputPerMillion) /
            1000000
          : null,
    };
  });
  return {
    days,
    turns: turns[0],
    trend,
    providers: providerRows,
    feedback,
    tickets,
    gaps,
    versions,
    evaluations,
    policy,
    requests,
    adminControl: process.env.SMART_ADMIN_CONTROL_ENABLED === "true",
    approvalMode: approvalMode(),
  };
}
