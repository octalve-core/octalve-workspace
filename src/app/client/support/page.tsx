import { PortalShell } from "@/components/portal/PortalShell";
import { ClientSupport } from "@/components/portal/client/support/ClientSupport";

import { SupportDesk } from "@/components/portal/smart/SupportDesk";

export default function Page() {
  return (
    <PortalShell role="CLIENT">
      {process.env.SMART_WORKSPACE_ENABLED === "true" && <SupportDesk role="CLIENT" />}
      <ClientSupport />
    </PortalShell>
  );
}
