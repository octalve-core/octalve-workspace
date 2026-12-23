import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOfficialPaymentBankDetails } from "@/lib/payment-settings";
import {
  getSessionOrThrow,
  requireRoles,
  errorResponse,
  makeProjectCode,
  makePaymentRef,
} from "@/lib/api-helpers";
import { validateProjectPaymentSplit } from "@/lib/payment-policy";
import type { Prisma } from "@prisma/client";

const projectIncludes = {
  template: {
    select: {
      id: true,
      name: true,
      packageType: true,
      category: true,
      color: true,
      iconKey: true,
      sortOrder: true,
      isOfficial: true,
      isActive: true,
      description: true,
    },
  },
  phases: {
    orderBy: { phaseNumber: "asc" as const },
    include: {
      deliverables: { orderBy: { createdAt: "asc" as const } },
      messages: { orderBy: { createdAt: "asc" as const } },
    },
  },
  payments: true,
} satisfies Prisma.ProjectInclude;

/**
 * GET /api/projects — List projects filtered by role.
 */
export async function GET() {
  const result = await getSessionOrThrow();
  if (result.error) return result.error;

  const { user, role } = result;

  let where: Prisma.ProjectWhereInput = {};

  switch (role) {
    case "CLIENT":
      where = { clientId: user.id };
      break;
    case "STAFF":
      where = { phases: { some: { assignedStaffId: user.id } } };
      break;
    case "PROJECT_MANAGER":
      where = {
        OR: [
          { projectManagerId: user.id },
          { phases: { some: { assignedStaffId: user.id } } },
        ],
      };
      break;
    case "SUPER_ADMIN":
      break;
    default:
      return errorResponse("Forbidden",403);
  }

  if (role !== "SUPER_ADMIN") {
    where = where
      ? { AND: [where, { status: { not: "DEACTIVATED" } }] }
      : { status: { not: "DEACTIVATED" } };
  }

  const projects = await prisma.project.findMany({
    where,
    include: projectIncludes,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(role==="CLIENT"?projects.map(p=>({...p,internalNotes:null,deactivationReason:null,phases:p.phases.map(phase=>({...phase,deliverables:phase.deliverables.filter(d=>d.visibleToClient)}))})):projects);
}

/**
 * POST /api/projects — Admin creates a project from an active template.
 * Role: SUPER_ADMIN only.
 */
export async function POST(request: Request) {
  const result = await getSessionOrThrow();
  if (result.error) return result.error;

  const forbidden = requireRoles(result.role, "SUPER_ADMIN");
  if (forbidden) return forbidden;

  const body = await request.json();
  const {
    packageType,
    templateId,
    title,
    clientName,
    clientEmail,
    targetDate,
    totalAmount,
    depositAmount,
    balanceAmount,
    projectManagerId,
    internalNotes,
  } = body;

  if (!title?.trim()) return errorResponse("Project title is required", 400);
  if (!clientEmail?.trim())
    return errorResponse("Client email is required", 400);

  const paymentValidation = validateProjectPaymentSplit({
    totalAmount,
    depositAmount,
    balanceAmount,
  });

  if (!paymentValidation.ok) {
    return errorResponse(paymentValidation.message, 400);
  }

  const paymentSplit = paymentValidation.split;

  const templateInclude = {
    phases: {
      orderBy: { order: "asc" as const },
      include: { deliverables: { orderBy: { order: "asc" as const } } },
    },
  };

  const template = templateId
    ? await prisma.projectTemplate.findFirst({
        where: { id: templateId, isActive: true },
        include: templateInclude,
      })
    : await prisma.projectTemplate.findFirst({
        where: { packageType: packageType ?? "Launch", isActive: true },
        include: templateInclude,
      });

  if (!template) {
    return errorResponse(
      "Active template not found. Please choose another template.",
      400,
    );
  }

  const code = makeProjectCode();
  const paymentBank = await getOfficialPaymentBankDetails();

  const project = await prisma.$transaction(async (tx) => {
    let client = await tx.user.findUnique({
      where: { email: clientEmail.toLowerCase() },
    });

    if (!client) {
      client = await tx.user.create({
        data: {
          name: clientName ?? clientEmail.split("@")[0],
          email: clientEmail.toLowerCase(),
          role: "CLIENT",
          company: clientName ?? null,
        },
      });
    }

    const proj = await tx.project.create({
      data: {
        clientId: client.id,
        templateId: template.id,
        title: title.trim(),
        businessName: clientName ?? client.company ?? client.name,
        clientEmail: client.email,
        packageType: template.packageType,
        status: "APPROVED_AWAITING_DEPOSIT",
        targetDate: targetDate ? new Date(targetDate) : null,
        projectCode: code,
        projectManagerId: projectManagerId ?? null,
        totalAmount: paymentSplit.totalAmount,
        depositAmount: paymentSplit.depositAmount,
        balanceAmount: paymentSplit.balanceAmount,
        internalNotes: internalNotes ?? null,
      },
    });

    for (let i = 0; i < template.phases.length; i++) {
      const tPhase = template.phases[i];

      await tx.projectPhase.create({
        data: {
          projectId: proj.id,
          phaseNumber: i + 1,
          title: tPhase.title,
          description: tPhase.description ?? "",
          status: i === 0 ? "NOT_STARTED" : "LOCKED",
          deliverables: {
            create: tPhase.deliverables.map((deliverable) => ({
              name: deliverable.name,
              status: "DRAFT",
              visibleToClient: false,
            })),
          },
        },
      });
    }

    await tx.projectPayment.createMany({
      data: [
        {
          projectId: proj.id,
          type: "DEPOSIT",
          amount: paymentSplit.depositAmount,
          status: "UNPAID",
          reference: makePaymentRef(code, "DEP"),
          bankName: paymentBank.bankName,
          accountName: paymentBank.accountName,
          accountNumber: paymentBank.accountNumber,
        },
        {
          projectId: proj.id,
          type: "BALANCE",
          amount: paymentSplit.balanceAmount,
          status: "UNPAID",
          reference: makePaymentRef(code, "BAL"),
          bankName: paymentBank.bankName,
          accountName: paymentBank.accountName,
          accountNumber: paymentBank.accountNumber,
        },
      ],
    });

    return proj;
  });

  const full = await prisma.project.findUnique({
    where: { id: project.id },
    include: projectIncludes,
  });

  return NextResponse.json(full, { status: 201 });
}
