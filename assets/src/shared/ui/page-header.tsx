import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  testId?: string;
  count?: number;
  description?: string | undefined;
  children?: ReactNode;
}

export function PageHeader({
  title,
  testId,
  count,
  description,
  children,
}: Readonly<PageHeaderProps>) {
  return (
    <header className="flex items-start justify-between gap-3 pt-7">
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex items-baseline gap-2">
          <h1 className="text-xl leading-9 font-bold text-foreground" data-testid={testId}>
            {title}
          </h1>
          {count !== undefined ? (
            <span className="text-sm text-muted-foreground">({count})</span>
          ) : null}
        </div>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children ? (
        <div className="flex shrink-0 items-center justify-end gap-2">{children}</div>
      ) : null}
    </header>
  );
}
