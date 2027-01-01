import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CreditCard } from "lucide-react";
import { useState } from "react";

import { AddSubscriptionPlanDialog } from "@/features/org/ui/add-subscription-plan-dialog";
import { SubscriptionPlansTable } from "@/features/org/ui/subscription-plans-table";
import { fetchSubscriptionPlans } from "@/features/patients/api/subscriptions-api";
import * as m from "@/paraglide/messages";
import { EmptyState } from "@/shared/ui/empty-state";
import { Loading } from "@/shared/ui/loading";
import { SettingsCard } from "@/shared/ui/settings-card";
import { subscriptionPlansQueryKey } from "@/shared/utils/query-keys";

export function SubscriptionsPage({
  organizationId,
  canAddPlans,
}: Readonly<{ organizationId: string; canAddPlans: boolean }>) {
  const [addOpen, setAddOpen] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = subscriptionPlansQueryKey(organizationId);
  const {
    data: plans = [],
    isLoading,
    error,
  } = useQuery({ queryKey, queryFn: () => fetchSubscriptionPlans(organizationId) });
  return (
    <SettingsCard
      title={m.subscriptions_title()}
      action={
        canAddPlans
          ? { label: m.subscriptions_add_plan(), onClick: () => setAddOpen(true) }
          : undefined
      }
    >
      {isLoading ? <Loading /> : null}
      {error ? (
        <EmptyState
          icon={AlertCircle}
          title={m.subscriptions_error()}
          description={error.message}
        />
      ) : null}
      {!isLoading && !error && plans.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title={m.subscriptions_empty()}
          description={m.subscriptions_empty_desc()}
        />
      ) : null}
      {plans.length > 0 ? <SubscriptionPlansTable items={plans} /> : null}
      {canAddPlans ? (
        <AddSubscriptionPlanDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          organizationId={organizationId}
          onCreated={() => queryClient.invalidateQueries({ queryKey })}
        />
      ) : null}
    </SettingsCard>
  );
}
