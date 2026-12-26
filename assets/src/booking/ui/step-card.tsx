import type { ReactNode } from "react";

import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";

interface StepCardProps {
  title: string;
  /** What was chosen. A finished step shows only this, with a way back. */
  summary?: string | null;
  onChange?: () => void;
  children?: ReactNode;
}

export function StepCard({ title, summary, onChange, children }: Readonly<StepCardProps>) {
  if (summary) {
    return (
      <Card>
        <CardContent className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="font-medium">{summary}</p>
          </div>
          {onChange ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label={m.booking_change_step({ step: title })}
              onClick={onChange}
            >
              {m.booking_change()}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        {children}
      </CardContent>
    </Card>
  );
}
