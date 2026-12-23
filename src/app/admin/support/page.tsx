import { PortalShell } from "@/components/portal/PortalShell";
import { SupportDesk } from "@/components/portal/smart/SupportDesk";
export default function Page() {
  return (
    <PortalShell role="SUPER_ADMIN">
      <SupportDesk role="SUPER_ADMIN" />
    </PortalShell>
  );
}
