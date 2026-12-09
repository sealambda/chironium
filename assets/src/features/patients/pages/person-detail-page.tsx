import { getRouteApi } from "@tanstack/react-router";
import { useCallback, useState } from "react";

import { usePersonDetail } from "@/features/patients/hooks/use-person-detail";
import { AddRecordDialog } from "@/features/patients/ui/detail/add-record-dialog";
import type { RecordType } from "@/features/patients/ui/detail/add-record-types";
import { PersonDetailHeader } from "@/features/patients/ui/detail/person-detail-header";
import { useDetailModeEffect } from "@/shared/layout/detail-context";
import { Loading } from "@/shared/ui/loading";

import { PersonDetailContent } from "./person-detail-content";

// getRouteApi avoids importing the Route object from the route module, which would form a
// route<->page dependency cycle (the route lazy-loads this page).
const route = getRouteApi("/_app/patients_/$personId");

// ─── Page component ─────────────────────────────────────────────────

/** Uses detail mode to replace standard navigation with a custom header. */
export function PersonDetailPage() {
  const { personId } = route.useParams();

  const detail = usePersonDetail(personId);
  const [addRecordOpen, setAddRecordOpen] = useState(false);
  const [activeRecordType, setActiveRecordType] = useState<RecordType | null>(null);
  const openAddRecord = useCallback(() => setAddRecordOpen(true), []);

  useDetailModeEffect(
    <PersonDetailHeader person={detail.person} personId={personId} />,
    `patient-detail-${detail.person?.id ?? ""}-${String(detail.hasPatient)}`,
  );

  if (detail.isLoading) {
    return <Loading />;
  }

  return (
    <div className="flex flex-col gap-4 pt-4 lg:pt-6">
      <PersonDetailContent personId={personId} detail={detail} openAddRecord={openAddRecord} />
      {detail.hasPatient ? (
        <AddRecordDialog
          personId={personId}
          patientId={detail.patientId ?? null}
          open={addRecordOpen}
          onOpenChange={setAddRecordOpen}
          activeType={activeRecordType}
          onActiveTypeChange={setActiveRecordType}
          latestAnthropometry={detail.anthropometryHistory.data?.[0] ?? null}
          currentSubscription={detail.currentSubscription}
          dateOfBirth={detail.person?.birthDate ?? null}
          sex={detail.person?.gender ?? null}
        />
      ) : null}
    </div>
  );
}
