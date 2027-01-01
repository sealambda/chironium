import { addDays, parseISO } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Calendar } from "@/shared/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { getDateLocale } from "@/shared/utils/date-locale";
import { toDateInput } from "@/shared/utils/date-time-input";
import { cn } from "@/shared/utils/utils";
import { formatDay } from "@/shared/utils/zoned-format";

export const shift = (date: string, days: number) => toDateInput(addDays(parseISO(date), days));

interface DateNavigationProps {
  date: string;
  today: string;
  view: "day" | "week";
  monday: string;
  onChange: (date: string) => void;
}

export function DateNavigation({
  date,
  today,
  view,
  monday,
  onChange,
}: Readonly<DateNavigationProps>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full items-center gap-1 lg:w-auto">
      {([1, 7] as const).map((step) => (
        <div
          key={step}
          className={cn(
            "flex items-center gap-1",
            step === 7 && "hidden",
            step === 7 && view === "week" && "lg:flex",
            step === 1 && view === "week" && "lg:hidden",
          )}
        >
          <Button
            size="icon"
            variant="outline"
            aria-label={m.scheduling_previous()}
            onClick={() => onChange(shift(date, -step))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" disabled={date === today} onClick={() => onChange(today)}>
            {m.scheduling_today()}
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label={m.scheduling_next()}
            onClick={() => onChange(shift(date, step))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={<Button variant="ghost" className="px-1 text-sm" data-testid="schedule-date" />}
        >
          <CalendarDays className="hidden sm:block" aria-hidden />
          <span className={cn(view === "week" && "lg:hidden")}>
            {formatDay(date, "EEE d MMM yyyy")}
          </span>
          {view === "week" ? (
            <span className="hidden lg:inline">
              {formatDay(monday, "d MMM")} – {formatDay(shift(monday, 6), "d MMM yyyy")}
            </span>
          ) : null}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar
            mode="single"
            locale={getDateLocale()}
            weekStartsOn={1}
            selected={parseISO(date)}
            defaultMonth={parseISO(date)}
            endMonth={addDays(parseISO(today), 3650)}
            onSelect={(day) => {
              if (day) {
                onChange(toDateInput(day));
                setOpen(false);
              }
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
