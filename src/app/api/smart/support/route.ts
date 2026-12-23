import { getSessionOrThrow } from "@/lib/api-helpers";
import { boundedJson, enabled, sameOrigin } from "@/lib/smart/policy";
import { listSupport, readTicket, mutateSupport } from "@/lib/smart/support";
import { notifyWorkspace } from "@/lib/notification-service";
import { prisma } from "@/lib/prisma";
import { quota } from "@/lib/smart/internal";
export const runtime = "nodejs";
export async function GET(request: Request) {
  if (!enabled())
    return Response.json(
      { error: "Support desk is not enabled" },
      { status: 503 },
    );
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  const actor = { id: auth.user.id as string, role: auth.role };
  try {
    const p = new URL(request.url).searchParams,
      id = p.get("id");
    const result = id
      ? await readTicket(actor, id, p.get("before"))
      : await listSupport(actor, p.get("cursor"));
    return result
      ? Response.json(result, { headers: { "Cache-Control": "no-store" } })
      : Response.json({ error: "Not found" }, { status: 404 });
  } catch {
    return Response.json({ error: "Unable to load support" }, { status: 503 });
  }
}
export async function POST(request: Request) {
  if (!enabled())
    return Response.json({ error: "Unavailable" }, { status: 503 });
  if (!sameOrigin(request))
    return Response.json({ error: "Forbidden" }, { status: 403 });
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  try {
    if (!(await quota("support:" + auth.user.id, 30)))
      return Response.json({ error: "Please wait and retry" }, { status: 429 });
    const body = await boundedJson(request);
    const result = await mutateSupport(
      { id: auth.user.id, role: auth.role },
      body,
    );
    if (
      result &&
      body.internal !== true &&
      ["create", "redeem", "assign", "reply", "status"].includes(body.action)
    ) {
      try {
        const [ticket] = await prisma.$queryRaw<
          { client_id: string; assignee_id: string | null }[]
        >`SELECT client_id,assignee_id FROM octalve_smart.tickets WHERE id=${result.id}`;
        if (ticket) {
          const target =
            body.action === "assign"
              ? ticket.assignee_id
              : auth.role === "CLIENT"
                ? ticket.assignee_id
                : ticket.client_id;
          if (target && target !== auth.user.id)
            await notifyWorkspace({
              userId: target,
              title: "Support request updated",
              body: "A support request has been updated in Workspace.",
              href:
                body.action === "assign" || auth.role === "CLIENT"
                  ? "/staff/support"
                  : "/client/support",
              eventKey: "SUPPORT_MESSAGE_RECEIVED",
            });
          else if (auth.role === "CLIENT")
            await notifyWorkspace({
              role: "SUPER_ADMIN",
              title: "Support request updated",
              body: "A client support request needs attention.",
              href: "/admin/support",
              eventKey: "SUPPORT_MESSAGE_RECEIVED",
            });
        }
      } catch {
        /* The committed ticket is still authoritative. */
      }
    }
    return result
      ? Response.json(result)
      : Response.json({ error: "Not found or forbidden" }, { status: 404 });
  } catch {
    return Response.json(
      {
        error:
          "Unable to complete request. Check the fields or reference and retry.",
      },
      { status: 400 },
    );
  }
}
