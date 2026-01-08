import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import type { Listing } from "@/stores/useListingsStore";
import type mapboxgl from "mapbox-gl";

interface FiltersSectionProps {
  finalListings: Listing[];
  mapRef: React.MutableRefObject<mapboxgl.Map | null>;
  mapboxRef: React.MutableRefObject<typeof mapboxgl | null>;
  userMarkerRef: React.MutableRefObject<mapboxgl.Marker | null>;
  onNearestListingsChange: (listings: Listing[]) => void;
  unitsNearMe: boolean;
  setUnitsNearMe: (value: boolean) => void;
  priceSort: "asc" | "desc" | "none";
  setPriceSort: (value: "asc" | "desc" | "none") => void;
  sizeFilter: string;
  setSizeFilter: (value: string) => void;
  labelFilter: string;
  setLabelFilter: (value: string) => void;
  clearAllFilters: () => void;
  findNearby: () => Promise<void>;
  clearLocationFilter: () => void;
  findingNearby: boolean;
}

export function FiltersSection({
  finalListings: _finalListings,
  mapRef: _mapRef,
  mapboxRef: _mapboxRef,
  userMarkerRef: _userMarkerRef,
  onNearestListingsChange: _onNearestListingsChange,
  unitsNearMe,
  setUnitsNearMe,
  priceSort,
  setPriceSort,
  sizeFilter,
  setSizeFilter,
  labelFilter,
  setLabelFilter,
  clearAllFilters,
  findNearby,
  clearLocationFilter,
  findingNearby,
}: FiltersSectionProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [filtersOpen, setFiltersOpen] = useState<boolean>(true);

  useEffect(() => {
    setFiltersOpen(!isMobile);
  }, [isMobile]);

  const handleUnitsNearMeToggle = useCallback(async () => {
    if (findingNearby) return;
    const newValue = !unitsNearMe;
    setUnitsNearMe(newValue);
    if (newValue) {
      // Automatically find nearby when enabled
      await findNearby();
    } else {
      // Clear radius circle when disabled
      clearLocationFilter();
    }
  }, [
    findingNearby,
    unitsNearMe,
    setUnitsNearMe,
    findNearby,
    clearLocationFilter,
  ]);

  const handleClearLocationFilter = useCallback(() => {
    setUnitsNearMe(false);
    clearLocationFilter();
  }, [setUnitsNearMe, clearLocationFilter]);

  return (
    <Collapsible
      open={filtersOpen}
      onOpenChange={setFiltersOpen}
      className="w-full min-w-0"
    >
      <div className="sm:hidden flex items-center justify-center">
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-xs px-3 py-2 rounded-md hover:bg-accent/50 transition-colors"
          aria-expanded={filtersOpen}
          aria-controls="mobile-filters"
        >
          <span className="font-medium">
            {filtersOpen ? "Hide filters" : "Show filters"}
          </span>
          {filtersOpen ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
      </div>
      <CollapsibleContent
        id="mobile-filters"
        forceMount
        className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down sm:!h-auto sm:!opacity-100 sm:!pointer-events-auto overflow-visible mt-2 sm:mt-0"
        style={{
          ["--radix-accordion-content-height" as string]:
            "var(--radix-collapsible-content-height)",
        }}
      >
        <div className="flex items-center gap-2 flex-nowrap overflow-x-auto pb-2 sm:pb-0 -mx-1 px-1 sm:mx-0 sm:px-0 scrollbar-hide">
          <button
            type="button"
            disabled={findingNearby}
            onClick={handleUnitsNearMeToggle}
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 shrink-0 ${
              unitsNearMe
                ? "border-transparent bg-primary text-primary-foreground hover:bg-primary/80"
                : "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80"
            } ${findingNearby ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
          >
            {findingNearby ? "Finding..." : "Units Near Me"}
          </button>
          {unitsNearMe && (
            <button
              onClick={handleClearLocationFilter}
              className="text-xs text-muted-foreground hover:text-foreground underline shrink-0"
              title="Clear location filter"
            >
              Clear
            </button>
          )}
          <Select
            value={priceSort}
            onValueChange={(v: string) =>
              setPriceSort(v as "asc" | "desc" | "none")
            }
          >
            <SelectTrigger className="h-9 w-[106px] sm:w-[126px] shrink-0">
              <SelectValue placeholder="Price" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("common.price")}</SelectItem>
              <SelectItem value="asc">Price: Low</SelectItem>
              <SelectItem value="desc">Price: High</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sizeFilter} onValueChange={setSizeFilter}>
            <SelectTrigger className="h-9 w-[106px] sm:w-[126px] shrink-0">
              <SelectValue placeholder={t("common.size")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("common.size")}: {t("common.all")}
              </SelectItem>
              <SelectItem value="s">
                {t("common.size")}: {t("common.small")}
              </SelectItem>
              <SelectItem value="m">
                {t("common.size")}: {t("common.medium")}
              </SelectItem>
              <SelectItem value="l">
                {t("common.size")}: {t("common.large")}
              </SelectItem>
            </SelectContent>
          </Select>
          <Select value={labelFilter} onValueChange={setLabelFilter}>
            <SelectTrigger className="h-9 w-[106px] sm:w-[126px] shrink-0">
              <SelectValue placeholder={t("common.labels")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("common.labels")}: {t("common.all")}
              </SelectItem>
              <SelectItem value="new">{t("common.new")}</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            className="h-9 px-3 text-xs sm:text-sm whitespace-nowrap shrink-0"
            onClick={clearAllFilters}
          >
            {t("common.clearAll")}
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
