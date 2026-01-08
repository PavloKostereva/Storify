import * as React from "react";
import { cn } from "@/lib/utils";
import { toggleVariants } from "./toggle";
import { useTranslation } from "react-i18next";

export type SegmentedValue = "self-storage" | "private" | "both";

export function SegmentedToggle({
  value,
  onChange,
  size = "sm",
  className,
  labels,
}: {
  value: SegmentedValue;
  onChange: (v: SegmentedValue) => void;
  size?: "sm" | "default" | "lg";
  className?: string;
  labels?: Record<SegmentedValue, string>;
}) {
  const { t } = useTranslation();

  const defaultLabels = {
    "self-storage": t("storage.selfStorage"),
    private: t("storage.private"),
    both: t("common.all"),
  };

  const finalLabels = labels || defaultLabels;
  const seg = (val: SegmentedValue) => {
    return (
      <button
        type="button"
        data-state={value === val ? "on" : "off"}
        onClick={() => onChange(val)}
        className={cn(
          toggleVariants({ size, className: "rounded-none" }),
          "flex-1 border px-2 sm:px-3 text-xs sm:text-sm first:rounded-l-md last:rounded-r-md data-[state=on]:bg-accent data-[state=on]:text-accent-foreground whitespace-nowrap text-center",
        )}
      >
        {finalLabels[val]}
      </button>
    );
  };

  return (
    <div
      className={cn("flex w-full overflow-hidden rounded-md border", className)}
    >
      {seg("self-storage")}
      {seg("private")}
      {seg("both")}
    </div>
  );
}

export default SegmentedToggle;
