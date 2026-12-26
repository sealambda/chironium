import { AlertCircle } from "lucide-react";

/** Explains why a change was refused, next to the button that caused it. */
export function ActionError({ message }: Readonly<{ message: string | null }>) {
  if (!message) {
    return null;
  }
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive-muted p-3 text-sm text-destructive-muted-foreground"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {message}
    </p>
  );
}
