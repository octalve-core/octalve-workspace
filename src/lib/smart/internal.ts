import { readPolicy, recordEvaluation, recordMetric } from "./intelligence";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isIsolatedPreview } from "@/lib/database-target";
import {
  modelValid,
  versionValid,
  idValid,
  vectorText,
  hash,
  category,
  ratings,
} from "./policy";

export async function quota(action: string, limit: number) {
  const bucket = Math.floor(Date.now() / 60000);
  if (bucket % 60 === 0)
    await prisma.$executeRaw`DELETE FROM octalve_smart.rate_limits WHERE bucket < ${bucket - 1440}`;
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO octalve_smart.rate_limits(action,bucket,count) VALUES (${action},${bucket},1)
    ON CONFLICT(action,bucket) DO UPDATE SET count=octalve_smart.rate_limits.count+1
    WHERE octalve_smart.rate_limits.count<${limit} RETURNING count`;
  return rows.length > 0;
}
export async function internalAction(body: Record<string, unknown>) {
  const { action, version, model } = body;
  if (action === "telemetry") return recordMetric(body);
  if (action === "evaluation") return recordEvaluation(body);
  if (action === "policy") return readPolicy();
  if (action === "index-status") {
    if (!versionValid(version) || !modelValid(model)) throw new Error("Invalid version");
    const [state] = await prisma.$queryRaw<{ count: number; model: string | null }[]>`
      SELECT count(d.id)::int AS count, max(v.model) AS model
      FROM octalve_smart.versions v LEFT JOIN octalve_smart.documents d ON d.version=v.version
      WHERE v.version=${version}`;
    return { version, count: state.count, model: state.model, environment: isIsolatedPreview() ? "staging" : "production" };
  }
  if (action === "search") {
    if (!versionValid(version) || !modelValid(model))
      throw new Error("Invalid version");
    const vector = vectorText(body.vector);
    const hits = await prisma.$queryRaw<{ id: string; score: number }[]>`
      SELECT d.id, (1-(d.embedding <=> ${vector}::vector))::float8 AS score
      FROM octalve_smart.documents d JOIN octalve_smart.versions v ON v.version=d.version
      WHERE d.version=${version} AND v.model=${model} ORDER BY d.embedding <=> ${vector}::vector LIMIT 8`;
    return { version, hits };
  }
  if (action === "index") {
    if (
      !versionValid(version) ||
      !modelValid(model) ||
      !Array.isArray(body.documents) ||
      body.documents.length < 1 ||
      body.documents.length > 250
    )
      throw new Error("Invalid index");
    const seen = new Set<string>();
    const records = body.documents.map((d) => {
      if (!d || !idValid(d.id) || seen.has(d.id))
        throw new Error("Invalid document");
      seen.add(d.id);
      return { id: d.id, embedding: vectorText(d.embedding) };
    });
    await prisma.$transaction(
      async (tx) => {
        // An immutable version is activated atomically; repeated imports cannot alter a released version.
        const inserted =
          await tx.$executeRaw`INSERT INTO octalve_smart.versions(version,model) VALUES(${version},${model}) ON CONFLICT DO NOTHING`;
        if (inserted === 0) {
          const [existing] = await tx.$queryRaw<
            { count: number; total: number }[]
          >`SELECT (SELECT count(*)::int FROM octalve_smart.documents WHERE version=${version}) AS total, count(*)::int AS count FROM octalve_smart.documents d
          JOIN jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS r(id text,embedding text) ON d.id=r.id AND d.embedding::text=(r.embedding::vector)::text
          WHERE d.version=${version}`;
          const [existingVersion] = await tx.$queryRaw<{ model: string }[]>`SELECT model FROM octalve_smart.versions WHERE version=${version}`;
          if (existingVersion?.model !== model || existing.count !== records.length || existing.total !== records.length)
            throw new Error("Version conflict");
          return;
        }
        await tx.$executeRaw`INSERT INTO octalve_smart.documents(version,id,embedding)
        SELECT ${version},r.id,r.embedding::vector FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS r(id text,embedding text)`;
      },
      { timeout: 30000 },
    );
    return { version, count: records.length };
  }
  if (action === "handoff") {
    const c = category(body.category);
    if (!(await quota("handoff", 30))) throw new Error("Rate limit");
    const code = randomBytes(24).toString("base64url");
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM octalve_smart.handoffs WHERE expires_at<=now()`;
      await tx.$executeRaw`INSERT INTO octalve_smart.handoffs(token_hash,category,expires_at) VALUES(${hash(code)},${c},now()+interval '15 minutes')`;
    });
    return { code };
  }
  if (action === "feedback") {
    if (
      !idValid(body.id) ||
      !versionValid(version) ||
      !ratings.some((r) => r === body.rating)
    )
      throw new Error("Invalid feedback");
    await prisma.$executeRaw`INSERT INTO octalve_smart.feedback(id,version,rating) VALUES(${body.id},${version},${String(body.rating)}) ON CONFLICT DO NOTHING`;
    return { ok: true };
  }
  throw new Error("Invalid action");
}
