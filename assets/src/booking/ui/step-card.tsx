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
      <div className="rounded-lg border bg-card">
        <div className="flex items-center gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="text-sm font-medium break-words">{summary}</p>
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
        </div>
      </div>
    );
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {children}
      </CardContent>
    </Card>
  );
}
