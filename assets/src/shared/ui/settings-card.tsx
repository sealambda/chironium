import { Plus } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "./button";
import { Card, CardContent, CardHeader, CardTitle } from "./card";

interface SettingsCardProps {
  title: string;
  testId?: string;
  action?: { label: string; onClick: () => void; testId?: string } | undefined;
  children: ReactNode;
}
export function SettingsCard({ title, action, testId, children }: Readonly<SettingsCardProps>) {
  return (
    <Card data-testid={testId}>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="min-w-0 font-semibold">
          <h2>{title}</h2>
        </CardTitle>
        {action ? (
          <Button type="button" onClick={action.onClick} data-testid={action.testId}>
            <Plus data-icon="inline-start" aria-hidden />
            <span className="sr-only sm:not-sr-only">{action.label}</span>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-6">{children}</CardContent>
    </Card>
  );
}
