import { getSessionOrThrow } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { idValid } from "@/lib/smart/policy";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const auth = await getSessionOrThrow();
  if (auth.error) return auth.error;
  const id = new URL(request.url).searchParams.get("id");
  if (id && !idValid(id))
    return Response.json({ error: "Invalid project" }, { status: 400 });
  const userId = String(auth.user.id);
  let scope: Prisma.ProjectWhereInput;
  switch (auth.role) {
    case "CLIENT":
      scope = { clientId: userId };
      break;
    case "STAFF":
      scope = { phases: { some: { assignedStaffId: userId } } };
      break;
    case "PROJECT_MANAGER":
      scope = {
        OR: [
          { projectManagerId: userId },
          { phases: { some: { assignedStaffId: userId } } },
        ],
      };
      break;
    case "SUPER_ADMIN":
      scope = {};
      break;
    default:
      return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const projects = await prisma.project.findMany({
      where: {
        AND: [
          scope,
          { deactivatedAt: null, status: { not: "DEACTIVATED" } },
          ...(id ? [{ id }] : []),
        ],
      },
      select: {
        id: true,
        title: true,
        projectCode: true,
        status: true,
        targetDate: true,
        phases: {
          select: { title: true, status: true },
          orderBy: { phaseNumber: "asc" },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: id ? 1 : 21,
    });
    if (id && !projects.length)
      return Response.json({ error: "Project not found" }, { status: 404 });
    const rows = projects.slice(0, 20).map((p) => ({
      id: p.id,
      title: p.title,
      code: p.projectCode,
      status: p.status,
      approved: p.phases.filter((x) => x.status === "APPROVED").length,
      total: p.phases.length,
      awaiting: p.phases.filter((x) => x.status === "AWAITING_APPROVAL").length,
      focus:
        p.phases.find((x) =>
          ["IN_PROGRESS", "AWAITING_APPROVAL", "CHANGES_REQUESTED"].includes(
            x.status,
          ),
        )?.title ?? null,
      targetDate: p.targetDate?.toISOString() ?? null,
    }));
    return Response.json(
      { projects: rows, truncated: projects.length > 20 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Unable to read project status" },
      { status: 503 },
    );
  }
}
