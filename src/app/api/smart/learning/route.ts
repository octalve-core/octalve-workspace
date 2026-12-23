import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getSessionOrThrow } from "@/lib/api-helpers";
import {
  boundedJson,
  cleanText,
  enabled,
  idValid,
  sameOrigin,
} from "@/lib/smart/policy";
export const runtime = "nodejs";
export async function GET() {
  if (!enabled())
    return Response.json(
      { error: "Learning review not enabled" },
      { status: 503 },
    );
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  if (auth.role !== "SUPER_ADMIN")
    return Response.json({ error: "Forbidden" }, { status: 403 });
  try {
    const feedback =
      await prisma.$queryRaw`SELECT version,rating,count(*)::int AS count FROM octalve_smart.feedback GROUP BY version,rating ORDER BY version,rating LIMIT 200`;
    const proposals =
      await prisma.$queryRaw`SELECT id,title,source_path,draft,status,created_at FROM octalve_smart.proposals ORDER BY created_at DESC LIMIT 100`;
    return Response.json(
      { feedback, proposals },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Unable to load learning review" },
      { status: 503 },
    );
  }
}
export async function POST(request: Request) {
  if (!enabled())
    return Response.json({ error: "Unavailable" }, { status: 503 });
  if (!sameOrigin(request))
    return Response.json({ error: "Forbidden" }, { status: 403 });
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  if (auth.role !== "SUPER_ADMIN")
    return Response.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await boundedJson(request);
    if (body.action === "propose") {
      const title = cleanText(body.title, 160),
        source = cleanText(body.source, 250),
        draft = cleanText(body.draft, 4000);
      if (!/^\/[a-zA-Z0-9/_-]*$/.test(source))
        throw new Error("Source must be a public Octalve path");
      await prisma.$executeRaw`INSERT INTO octalve_smart.proposals(id,author_id,title,source_path,draft) VALUES(${randomUUID()},${auth.user.id},${title},${source},${draft})`;
    } else if (
      body.action === "review" &&
      idValid(body.id) &&
      ["APPROVED", "REJECTED"].includes(body.status)
    ) {
      const count =
        await prisma.$executeRaw`UPDATE octalve_smart.proposals SET status=${body.status},reviewer_id=${auth.user.id},reviewed_at=now() WHERE id=${body.id} AND status='PENDING' AND author_id<>${auth.user.id}`;
      if (!count)
        return Response.json(
          {
            error: "A different administrator must review a pending proposal.",
          },
          { status: 409 },
        );
    } else throw new Error("Invalid action");
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Unable to save proposal" }, { status: 400 });
  }
}
