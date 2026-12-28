import * as m from "@/paraglide/messages";
import type { SubscriptionPlan } from "@/shared/types/subscriptions";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { formatDurationWithUnit } from "@/shared/utils/subscriptions-utils";

export function SubscriptionPlansTable({ items }: Readonly<{ items: SubscriptionPlan[] }>) {
  const rows = items.map(({ id, name, duration, priceAmount }) => ({
    id,
    name: name || "—",
    duration:
      duration?.code && duration.value
        ? formatDurationWithUnit(Number(duration.value), duration.code)
        : "—",
    price: priceAmount?.amount != null ? `${priceAmount.amount} ${priceAmount.currency}` : "—",
  }));
  return (
    <>
      <div className="space-y-3 lg:hidden">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex min-w-0 flex-col gap-1 rounded-lg border border-border/60 bg-card px-4 py-3 shadow-sm"
          >
            <span className="font-medium wrap-anywhere">{row.name}</span>
            <span className="text-sm text-muted-foreground">{row.duration}</span>
            <span className="text-sm text-muted-foreground">{row.price}</span>
          </div>
        ))}
      </div>
      <div className="hidden lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{m.subscriptions_col_name()}</TableHead>
              <TableHead>{m.subscriptions_col_duration()}</TableHead>
              <TableHead>{m.subscriptions_col_price()}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium">{row.name}</TableCell>
                <TableCell>{row.duration}</TableCell>
                <TableCell>{row.price}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
