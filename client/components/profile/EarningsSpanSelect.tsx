import React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type EarningsSpan = "quarter" | "1y" | "3y" | "5y";

export function EarningsSpanSelect({
  value,
  onChange,
  className,
}: {
  value: EarningsSpan;
  onChange: (v: EarningsSpan) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v: EarningsSpan) => onChange(v)}>
      <SelectTrigger
        className={
          (className ? className + " " : "") +
          "h-5 sm:h-6 md:h-7 w-[70px] sm:w-[85px] md:w-[100px] border-border bg-muted text-[9px] sm:text-[10px] md:text-xs text-muted-foreground px-1 sm:px-1.5 md:px-2 py-0.5 sm:py-1"
        }
      >
        <SelectValue placeholder="Quarter" />
      </SelectTrigger>
      <SelectContent className="z-[10003] min-w-[70px] sm:min-w-[85px] md:min-w-[100px]">
        <SelectItem value="quarter" className="text-[10px] sm:text-xs py-1.5">
          Quarter
        </SelectItem>
        <SelectItem value="1y" className="text-[10px] sm:text-xs py-1.5">
          1 year
        </SelectItem>
        <SelectItem value="3y" className="text-[10px] sm:text-xs py-1.5">
          3 years
        </SelectItem>
        <SelectItem value="5y" className="text-[10px] sm:text-xs py-1.5">
          5 years
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
