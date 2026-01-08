import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSearchSuggestions } from "@/hooks/useSearchSuggestions";
import type { Listing } from "@/stores/useListingsStore";

interface SearchSectionProps {
  finalListings: Listing[];
  onSearchResult: (
    listings: Listing[],
    center?: {
      lat: number;
      lng: number;
      place_type?: string[];
      bbox?: number[];
    },
  ) => void;
}

export function SearchSection({
  finalListings,
  onSearchResult,
}: SearchSectionProps) {
  const { t } = useTranslation();

  const {
    searchTerm,
    setSearchTerm,
    suggestions,
    showSuggestions,
    setShowSuggestions,
    handleSearch,
    handleSuggestionClick,
  } = useSearchSuggestions({
    finalListings,
    onSearchResult,
  });

  return (
    <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full min-w-0">
      <div className="relative flex-1 min-w-0">
        <Input
          id="search"
          name="search"
          type="search"
          autoComplete="off"
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setShowSuggestions(true);
          }}
          onKeyDown={async (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              await handleSearch(searchTerm);
            }
          }}
          placeholder={t("home.searchPlaceholder")}
          className="h-11 w-full text-sm min-w-0"
        />

        {showSuggestions && suggestions && suggestions.length ? (
          <div className="absolute z-50 mt-1 w-full rounded-md border bg-card shadow-lg max-h-[300px] overflow-y-auto">
            {suggestions.map(
              (s: {
                id?: string;
                place_name?: string;
                text?: string;
                center?: [number, number];
              }) => (
                <button
                  key={s.id || s.place_name}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-accent/30"
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                  }}
                  onClick={() => handleSuggestionClick(s)}
                >
                  {s.place_name}
                </button>
              ),
            )}
          </div>
        ) : null}
      </div>

      <Button
        className="h-11 px-6 sm:px-8 w-full sm:w-auto shrink-0 font-medium whitespace-nowrap min-w-fit"
        onClick={async () => {
          await handleSearch(searchTerm);
        }}
      >
        {t("common.search")}
      </Button>
    </div>
  );
}
