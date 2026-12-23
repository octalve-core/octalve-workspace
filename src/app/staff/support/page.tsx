import { PortalShell } from "@/components/portal/PortalShell";
import { SupportDesk } from "@/components/portal/smart/SupportDesk";
import { requireRole } from "@/lib/auth-server";
export default async function Page() {
  const s = await requireRole("STAFF", "PROJECT_MANAGER");
  return (
    <PortalShell role={s.user.role}>
      <SupportDesk role={s.user.role} />
    </PortalShell>
  );
}
