import { getSessionOrThrow } from "@/lib/api-helpers";
import { auth as workspaceAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { quota } from "@/lib/smart/internal";
import { enabled, boundedJson, sameOrigin } from "@/lib/smart/policy";
import { dashboard, reviewPolicy } from "@/lib/smart/intelligence";
export const runtime = "nodejs";
export async function GET(request: Request) {
  if (!enabled())
    return Response.json({ error: "Smart is not enabled" }, { status: 503 });
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  if (auth.role !== "SUPER_ADMIN")
    return Response.json({ error: "Forbidden" }, { status: 403 });
  const requested = Number(new URL(request.url).searchParams.get("days"));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  try {
    return Response.json({ ...(await dashboard(days)), actorId: auth.user.id }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      {
        error:
          "Intelligence Centre data unavailable. Check phase 06 migration.",
      },
      { status: 503 },
    );
  }
}
export async function POST(request: Request) {
  if (!enabled())
    return Response.json({ error: "Unavailable" }, { status: 503 });
  if (!sameOrigin(request) || request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json({ error: "Forbidden" }, { status: 403 });
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  if (auth.role !== "SUPER_ADMIN")
    return Response.json({ error: "Forbidden" }, { status: 403 });
  if (!auth.session || auth.session.session.impersonatedBy)
    return Response.json({ error: "Direct administrator sign-in required" }, { status: 403 });
  try {
    const body = await boundedJson(request);
    if (!body || typeof body !== "object" || Array.isArray(body))
      return Response.json({ error: "Invalid request" }, { status: 400 });
    if (body.action === "review") {
      if (typeof body.password !== "string" || !body.password || body.password.length > 128)
        return Response.json({ error: "Re-enter your Workspace password" }, { status: 401 });
      if (!(await quota("policy-review:" + auth.user.id, 5)))
        return Response.json({ error: "Too many approval attempts. Try again shortly." }, { status: 429 });
      const credential = await prisma.account.findFirst({
        where: { userId: auth.user.id, providerId: "credential" },
        select: { password: true },
      });
      const context = await workspaceAuth.$context;
      if (!credential?.password || !(await context.password.verify({ hash: credential.password, password: body.password })))
        return Response.json({ error: "Password verification failed. Sign in directly with your Workspace password." }, { status: 401 });
      delete body.password;
    }
    return Response.json(await reviewPolicy(auth.user.id, auth.session.session.id, body), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      {
        error:
          "Policy update rejected. Check approval mode, index version, benchmark and current revision.",
      },
      { status: 409 },
    );
  }
}
