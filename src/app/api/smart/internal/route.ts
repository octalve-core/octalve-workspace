import { boundedJson, enabled, tokenMatches } from "@/lib/smart/policy";
import { internalAction, quota } from "@/lib/smart/internal";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!enabled())
    return Response.json({ error: "Unavailable" }, { status: 503 });
  const header = request.headers.get("authorization");
  const index = tokenMatches(header, process.env.SMART_WORKSPACE_INDEX_TOKEN);
  const service = tokenMatches(
    header,
    process.env.SMART_WORKSPACE_SERVICE_TOKEN,
  );
  if (index === service)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await boundedJson(request, index ? 6000000 : 32000);
    if (!body || (body.action !== "index-status" && ["index", "evaluation"].includes(body.action) !== index))
      return Response.json({ error: "Forbidden" }, { status: 403 });
    if (!index && !(await quota("service", 180)))
      return Response.json({ error: "Temporarily busy" }, { status: 429 });
    return Response.json(await internalAction(body), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Request failed" }, { status: 400 });
  }
}
