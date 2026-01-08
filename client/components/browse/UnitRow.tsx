import { Button } from "@/components/ui/button";

export type UnitOption = {
  sizeSqm: number;
  label: string;
  features: string[];
  pricePerMonth: number;
};

export function UnitRow({
  option,
  onSelectDate,
}: {
  option: UnitOption;
  onSelectDate: (o: UnitOption) => void;
}) {
  return (
    <div className="grid grid-cols-[100px_1fr_120px_120px] items-center gap-4 rounded-md border px-3 py-2 text-sm md:grid-cols-[120px_1fr_140px_140px]">
      <div className="font-medium">{option.label}</div>
      <div className="text-muted-foreground">
        {option.sizeSqm} m² · {option.features.join(" · ")}
      </div>
      <div className="text-right font-semibold">
        {new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: "EUR",
        }).format(option.pricePerMonth)}
      </div>
      <div className="text-right">
        <Button
          size="sm"
          variant="outline"
          onClick={() => onSelectDate(option)}
        >
          Select Date
        </Button>
      </div>
    </div>
  );
}
