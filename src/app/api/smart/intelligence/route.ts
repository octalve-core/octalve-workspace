import { getSessionOrThrow } from "@/lib/api-helpers";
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
    return Response.json(await dashboard(days), {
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
  if (!sameOrigin(request))
    return Response.json({ error: "Forbidden" }, { status: 403 });
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  if (auth.role !== "SUPER_ADMIN")
    return Response.json({ error: "Forbidden" }, { status: 403 });
  try {
    return Response.json(
      await reviewPolicy(auth.user.id, await boundedJson(request)),
    );
  } catch {
    return Response.json(
      {
        error:
          "Policy update rejected. Check independent review, index version, benchmark and current revision.",
      },
      { status: 409 },
    );
  }
}
