import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  type Actor,
  type TicketScope,
  canAccess,
  transition,
  cleanText,
  category,
  hash,
  idValid,
} from "./policy";

type Ticket = TicketScope & {
  id: string;
  category: string;
  subject: string;
  updated_at: Date;
};
type Message = {
  id: string;
  author_role: string;
  body: string;
  internal: boolean;
  created_at: Date;
};
export async function listSupport(actor: Actor, cursor: string | null) {
  const parts = cursor?.split("|");
  const date = parts?.[0] ? new Date(parts[0]) : null;
  const validCursor =
    !!date && !Number.isNaN(date.getTime()) && idValid(parts?.[1]);
  if (cursor && !validCursor) throw new Error("Invalid cursor");
  const tickets = await prisma.$queryRaw<Ticket[]>`
    SELECT id,client_id,assignee_id,category,subject,status,updated_at FROM octalve_smart.tickets
    WHERE (${actor.role}='SUPER_ADMIN' OR (${actor.role}='CLIENT' AND client_id=${actor.id})
      OR (${["STAFF", "PROJECT_MANAGER"].includes(actor.role)} AND assignee_id=${actor.id}))
    AND (${!validCursor} OR (updated_at,id)<(${date ?? new Date(0)},${parts?.[1] ?? ""}))
    ORDER BY updated_at DESC,id DESC LIMIT 51`;
  const projects =
    actor.role === "CLIENT"
      ? await prisma.project.findMany({
          where: { clientId: actor.id, deactivatedAt: null },
          select: {
            id: true,
            title: true,
            projectCode: true,
            status: true,
            phases: { select: { status: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 50,
        })
      : [];
  const staff =
    actor.role === "SUPER_ADMIN"
      ? await prisma.user.findMany({
          where: {
            role: { in: ["STAFF", "PROJECT_MANAGER"] },
            banned: false,
            deactivatedAt: null,
          },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
          take: 100,
        })
      : [];
  return {
    tickets: tickets
      .slice(0, 50)
      .map(({ client_id, assignee_id, ...t }) => ({
        ...t,
        assignee_id: actor.role === "SUPER_ADMIN" ? assignee_id : undefined,
      })),
    next:
      tickets.length > 50
        ? tickets[49].updated_at.toISOString() + "|" + tickets[49].id
        : null,
    projects,
    staff,
  };
}
export async function readTicket(
  actor: Actor,
  id: string,
  before: string | null,
) {
  if (!idValid(id)) throw new Error("Invalid ticket");
  return prisma.$transaction(async (tx) => {
    const [ticket] = await tx.$queryRaw<
      Ticket[]
    >`SELECT id,client_id,assignee_id,category,subject,status,updated_at FROM octalve_smart.tickets WHERE id=${id} FOR SHARE`;
    if (!ticket || !canAccess(actor, ticket)) return null;
    const [anchor] =
      before && idValid(before)
        ? await tx.$queryRaw<
            { created_at: Date; id: string }[]
          >`SELECT created_at,id FROM octalve_smart.messages WHERE id=${before} AND ticket_id=${id} AND (NOT internal OR ${actor.role}<> 'CLIENT')`
        : [];
    if (before && !anchor) return null;
    const messages = await tx.$queryRaw<
      Message[]
    >`SELECT id,author_role,body,internal,created_at FROM octalve_smart.messages WHERE ticket_id=${id}
      AND (NOT internal OR ${actor.role}<> 'CLIENT')
      AND (${!anchor} OR (created_at,id)<(${anchor?.created_at ?? new Date(0)},${anchor?.id ?? ""}))
      ORDER BY created_at DESC,id DESC LIMIT 51`;
    return {
      messages: messages.slice(0, 50).reverse(),
      next: messages.length > 50 ? messages[49].id : null,
      status: ticket.status,
    };
  });
}
export async function mutateSupport(
  actor: Actor,
  body: Record<string, unknown>,
) {
  const action = body.action;
  if (action === "create" || action === "redeem") {
    if (actor.role !== "CLIENT") return null;
    const subject = cleanText(body.subject, 160),
      message = cleanText(body.message, 4000);
    if (!idValid(body.requestId)) throw new Error("Missing request reference");
    const id = body.requestId;
    return prisma.$transaction(async (tx) => {
      // Serialize duplicate submissions for a single request ID before redeeming the one-time reference.
      await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended(${id},0))`;
      const [existing] = await tx.$queryRaw<
        { client_id: string }[]
      >`SELECT client_id FROM octalve_smart.tickets WHERE id=${id}`;
      if (existing) return existing.client_id === actor.id ? { id } : null;
      let c: string;
      if (action === "redeem") {
        if (
          typeof body.code !== "string" ||
          !/^[a-zA-Z0-9_-]{32}$/.test(body.code) ||
          body.consent !== true
        )
          throw new Error("Invalid reference");
        const [ref] = await tx.$queryRaw<
          { category: string }[]
        >`DELETE FROM octalve_smart.handoffs WHERE token_hash=${hash(body.code)} AND expires_at>now() RETURNING category`;
        if (!ref) throw new Error("Reference expired or already used");
        c = ref.category;
      } else c = category(body.category);
      await tx.$executeRaw`INSERT INTO octalve_smart.tickets(id,client_id,category,subject) VALUES(${id},${actor.id},${c},${subject})`;
      await tx.$executeRaw`INSERT INTO octalve_smart.messages(id,ticket_id,author_id,author_role,body) VALUES(${randomUUID()},${id},${actor.id},${actor.role},${message})`;
      await tx.$executeRaw`INSERT INTO octalve_smart.events(id,ticket_id,actor_id,action) VALUES(${randomUUID()},${id},${actor.id},'CREATE')`;
      return { id };
    });
  }
  if (!idValid(body.id)) throw new Error("Invalid ticket");
  const id = body.id;
  return prisma.$transaction(async (tx) => {
    const [t] = await tx.$queryRaw<
      Ticket[]
    >`SELECT id,client_id,assignee_id,category,subject,status,updated_at FROM octalve_smart.tickets WHERE id=${id} FOR UPDATE`;
    if (!t || !canAccess(actor, t)) return null;
    let event: string;
    if (action === "reply") {
      const internal = body.internal === true;
      if ((internal && actor.role === "CLIENT") || t.status === "RESOLVED")
        throw new Error("Invalid reply");
      const msg = cleanText(body.message, 4000);
      if (!idValid(body.messageId))
        throw new Error("Invalid message reference");
      const added =
        await tx.$executeRaw`INSERT INTO octalve_smart.messages(id,ticket_id,author_id,author_role,body,internal) VALUES(${body.messageId},${id},${actor.id},${actor.role},${msg},${internal}) ON CONFLICT DO NOTHING`;
      if (!added) return { id };
      if (actor.role === "CLIENT" && t.status === "AWAITING_CUSTOMER")
        await tx.$executeRaw`UPDATE octalve_smart.tickets SET status='ASSIGNED' WHERE id=${id}`;
      event = internal ? "INTERNAL_NOTE" : "REPLY";
    } else if (action === "assign") {
      if (
        actor.role !== "SUPER_ADMIN" ||
        !idValid(body.assignee) ||
        t.status === "RESOLVED"
      )
        return null;
      const staff = await tx.user.findFirst({
        where: {
          id: body.assignee,
          role: { in: ["STAFF", "PROJECT_MANAGER"] },
          banned: false,
          deactivatedAt: null,
        },
        select: { id: true },
      });
      if (!staff) throw new Error("Invalid assignee");
      await tx.$executeRaw`UPDATE octalve_smart.tickets SET assignee_id=${staff.id},status='ASSIGNED' WHERE id=${id}`;
      event = "ASSIGN";
    } else if (action === "status") {
      if (typeof body.status !== "string" || !transition(actor, t, body.status))
        return null;
      await tx.$executeRaw`UPDATE octalve_smart.tickets SET status=${body.status} WHERE id=${id}`;
      event = "STATUS:" + body.status;
    } else throw new Error("Invalid action");
    await tx.$executeRaw`UPDATE octalve_smart.tickets SET updated_at=now() WHERE id=${id}`;
    await tx.$executeRaw`INSERT INTO octalve_smart.events(id,ticket_id,actor_id,action) VALUES(${randomUUID()},${id},${actor.id},${event})`;
    return { id };
  });
}
