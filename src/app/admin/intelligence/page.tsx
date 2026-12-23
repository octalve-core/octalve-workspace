import { PortalShell } from "@/components/portal/PortalShell";
import { IntelligenceCentre } from "@/components/portal/smart/intelligence/IntelligenceCentre";
export default function Page() {
  return (
    <PortalShell role="SUPER_ADMIN">
      <IntelligenceCentre />
    </PortalShell>
  );
}
