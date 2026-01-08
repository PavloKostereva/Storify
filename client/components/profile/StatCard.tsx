import { cn } from "@/lib/utils";

export function StatCard({
  title,
  value,
  help,
  gradient = "from-fuchsia-600 to-purple-600",
}: {
  title: string;
  value: string | number;
  help?: string;
  gradient?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg sm:rounded-xl p-2.5 sm:p-4 text-white shadow relative overflow-hidden",
        "bg-gradient-to-br",
        gradient,
      )}
    >
      <div className="text-[10px] sm:text-xs opacity-80 leading-tight">
        {title}
      </div>
      <div className="mt-1 sm:mt-2 text-lg sm:text-2xl font-semibold tabular-nums">
        {value}
      </div>
      {help ? (
        <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs opacity-80 leading-tight">
          {help}
        </div>
      ) : null}
      <div className="absolute -right-6 sm:-right-8 -bottom-6 sm:-bottom-8 w-24 h-24 sm:w-36 sm:h-36 rounded-full bg-white/10" />
    </div>
  );
}
