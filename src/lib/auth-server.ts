import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/lib/types";

/**
 * Get the current session (may be null).
 * Only call from Server Components / Route Handlers / Server Actions.
 */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/**
 * Require an authenticated session. Redirects to /login if not authenticated.
 */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/**
 * Require the authenticated user to have one of the given roles.
 * Redirects to /login if not authenticated or role does not match.
 */
export async function requireRole(...roles: Role[]) {
  const session = await requireSession();
  const user = await prisma.user.findUnique({where:{id:session.user.id},select:{role:true,banned:true,deactivatedAt:true}});
  if (!user || user.banned || user.deactivatedAt || !roles.includes(user.role as Role)) redirect("/login");
  return {...session,user:{...session.user,role:user.role as Role}};
}
