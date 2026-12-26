import { AlertCircle } from "lucide-react";

import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";

interface LoadErrorProps {
  message: string;
  onRetry: () => void;
}

/** Says that something could not be loaded, so that it is never mistaken for empty. */
export function LoadError({ message, onRetry }: Readonly<LoadErrorProps>) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/20 bg-destructive-muted p-3 text-sm text-destructive-muted-foreground"
    >
      <AlertCircle className="size-4 shrink-0" aria-hidden />
      {message}
      <Button type="button" size="sm" variant="outline" onClick={onRetry}>
        {m.booking_retry()}
      </Button>
    </div>
  );
}
