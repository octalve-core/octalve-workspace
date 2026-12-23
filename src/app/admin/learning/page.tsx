import { PortalShell } from "@/components/portal/PortalShell";
import { LearningReview } from "@/components/portal/smart/LearningReview";
export default function Page() {
  return (
    <PortalShell role="SUPER_ADMIN">
      <LearningReview />
    </PortalShell>
  );
}
