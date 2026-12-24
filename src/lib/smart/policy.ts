import { createHash, timingSafeEqual } from "node:crypto";
export const dimensions = 768;
export const embeddingModels = ["text-embedding-3-small", "gemini-embedding-001"] as const;
export const modelValid = (v: unknown): v is typeof embeddingModels[number] =>
  embeddingModels.some(model => model === v);
export const categories = ["general", "service", "project", "billing"] as const;
export const ratings = ["helpful", "incorrect", "incomplete", "other"] as const;
export const versionValid = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export const idValid = (v: unknown): v is string =>
  typeof v === "string" && /^[a-zA-Z0-9_-]{1,160}$/.test(v);
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export function tokenMatches(
  header: string | null,
  secret: string | undefined,
) {
  if (
    !secret ||
    secret.length < 32 ||
    !header?.startsWith("Bearer ") ||
    header.length > 1024
  )
    return false;
  return timingSafeEqual(
    Buffer.from(hash(header.slice(7)), "hex"),
    Buffer.from(hash(secret), "hex"),
  );
}
export function vectorText(v: unknown) {
  if (
    !Array.isArray(v) ||
    v.length !== dimensions ||
    !v.every(
      (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1,
    ) ||
    !v.some((n) => n !== 0)
  )
    throw new Error("Invalid vector");
  return JSON.stringify(v);
}
export function cleanText(v: unknown, max: number) {
  if (
    typeof v !== "string" ||
    !v.trim() ||
    v.trim().length > max ||
    /\u0000/.test(v)
  )
    throw new Error("Invalid text");
  return v.trim();
}
export function category(v: unknown) {
  if (typeof v !== "string" || !categories.some((x) => x === v))
    throw new Error("Invalid category");
  return v;
}
export type Actor = { id: string; role: string };
export type TicketScope = {
  client_id: string;
  assignee_id: string | null;
  status: string;
};
export function canAccess(a: Actor, t: TicketScope) {
  return (
    a.role === "SUPER_ADMIN" ||
    (a.role === "CLIENT" && a.id === t.client_id) ||
    (["STAFF", "PROJECT_MANAGER"].includes(a.role) && a.id === t.assignee_id)
  );
}
export function transition(a: Actor, t: TicketScope, next: string) {
  if (!canAccess(a, t)) return false;
  if (a.role === "CLIENT")
    return t.status === "RESOLVED" && next === "REOPENED";
  if (t.status === "RESOLVED") return next === "REOPENED";
  return (
    ["OPEN", "ASSIGNED", "AWAITING_CUSTOMER", "REOPENED"].includes(t.status) &&
    ["ASSIGNED", "AWAITING_CUSTOMER", "RESOLVED"].includes(next)
  );
}
export async function boundedJson(request: Request, max = 16000) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new Error("Request too large");
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {
    reader.releaseLock();
  }
}
export function sameOrigin(request: Request) {
  return (
    request.headers.get("sec-fetch-site") !== "cross-site" &&
    (!request.headers.has("origin") ||
      request.headers.get("origin") === new URL(request.url).origin)
  );
}
export function enabled() {
  const preview = process.env.VERCEL_ENV === "preview" || process.env.SMART_RELEASE_STAGE === "staging";
  const databaseUrl = preview ? process.env.SMART_STAGING_DATABASE_URL : process.env.DATABASE_URL;
  return process.env.SMART_WORKSPACE_ENABLED === "true" &&
    !!databaseUrl && !databaseUrl.startsWith("file:");
}
