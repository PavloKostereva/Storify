import { useState, useEffect, useRef, useCallback } from "react";
import { MAPBOX_TOKEN } from "@/lib/mapbox";
import { geocodeAddress } from "@/lib/geocode";
import type { Listing } from "@/stores/useListingsStore";

interface GeocodeSuggestion {
  id?: string;
  place_name?: string;
  text?: string;
  center?: [number, number];
  place_type?: string[];
  bbox?: number[];
}

interface UseSearchSuggestionsProps {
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

export function useSearchSuggestions({
  finalListings,
  onSearchResult,
}: UseSearchSuggestionsProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchDebounceRef = useRef<number | null>(null);

  // Safe fetch helper to avoid noisy fetch errors from third-party scripts
  const safeFetch = async (
    url: string,
    opts?: RequestInit,
  ): Promise<Response | null> => {
    try {
      return await fetch(url, opts);
    } catch {
      return null;
    }
  };

  // Track previous search term to detect clearing
  const prevSearchTermRef = useRef<string>("");

  // Reset search results when search term is cleared
  useEffect(() => {
    const wasEmpty =
      !prevSearchTermRef.current ||
      prevSearchTermRef.current.trim().length === 0;
    const isEmpty = !searchTerm || searchTerm.trim().length === 0;

    // Only reset if search term was cleared (had value before, now empty)
    if (!wasEmpty && isEmpty) {
      onSearchResult([], undefined);
    }

    prevSearchTermRef.current = searchTerm;
  }, [searchTerm, onSearchResult]);

  // Fetch suggestions while typing (debounced)
  useEffect(() => {
    if (!searchTerm || searchTerm.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    // Debounce
    if (searchDebounceRef.current)
      window.clearTimeout(searchDebounceRef.current);

    searchDebounceRef.current = window.setTimeout(async () => {
      try {
        const token = MAPBOX_TOKEN;
        const countries =
          "al,ad,at,by,be,ba,bg,hr,cy,cz,dk,ee,fi,fr,de,gr,hu,is,ie,it,lv,li,lt,lu,mt,md,mc,me,nl,mk,no,pl,pt,ro,ru,sm,rs,sk,si,es,se,ch,tr,ua,gb,va,xk";

        if (!token) {
          // Server-side proxy fallback
          const url = `/api/geocode?address=${encodeURIComponent(searchTerm)}&suggest=1&limit=5&countries=${encodeURIComponent(countries)}`;
          const resp = await safeFetch(url);
          if (!resp || !resp.ok) {
            setSuggestions([]);
            return;
          }
          const data = await resp.json();
          if (!data || !data.features) {
            setSuggestions([]);
            return;
          }

          try {
            const { EUROPEAN_CITIES } = await import("@/lib/european-cities");
            const q = searchTerm.trim().toLowerCase();
            interface EuropeanCity {
              place_name: string;
              center: number[];
              text: string;
            }
            const matches = (EUROPEAN_CITIES || ([] as EuropeanCity[])).filter(
              (c) =>
                c.place_name?.toLowerCase().includes(q) ||
                c.text?.toLowerCase().includes(q),
            );
            const mapped = matches.map((m) => ({
              id: m.place_name,
              place_name: m.place_name,
              center:
                m.center.length >= 2
                  ? ([m.center[0], m.center[1]] as [number, number])
                  : undefined,
              text: m.text,
              place_type: ["place"],
            }));
            const combined = [...mapped, ...(data.features || [])];
            const seen = new Set<string>();
            const deduped = combined.filter((f: GeocodeSuggestion) => {
              if (!f || !f.place_name) return false;
              const key = String(f.place_name);
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
            setSuggestions(deduped.slice(0, 7));
            return;
          } catch {
            setSuggestions(data.features || []);
            return;
          }
        }
      } catch {
        setSuggestions([]);
      }
    }, 300);

    return () => {
      if (searchDebounceRef.current)
        window.clearTimeout(searchDebounceRef.current);
    };
  }, [searchTerm]);

  const handleSearch = useCallback(
    async (term: string) => {
      try {
        const res = await geocodeAddress(term);
        if (res) {
          onSearchResult([], {
            lat: res.latitude,
            lng: res.longitude,
            place_type: res.place_type,
            bbox: res.bbox,
          });
          return;
        }

        // Fallback: search listings by title/subtitle/address
        const q = term.trim().toLowerCase();
        const matches = finalListings.filter((l) => {
          const t = (l.title || "").toLowerCase();
          const s2 = (l.subtitle || "").toLowerCase();
          const a = (l.address || "").toLowerCase();
          return (q && t.includes(q)) || s2.includes(q) || a.includes(q);
        });

        if (matches.length) {
          onSearchResult(matches);
          const focus = matches.find(
            (m) => Number.isFinite(m.latitude) && Number.isFinite(m.longitude),
          );
          if (focus) {
            onSearchResult(matches, {
              lat: focus.latitude as number,
              lng: focus.longitude as number,
            });
          }
        } else {
          onSearchResult([]);
        }
      } catch (err) {
        console.error("Search failed:", err);
        onSearchResult([]);
      }
    },
    [finalListings, onSearchResult],
  );

  const handleSuggestionClick = useCallback(
    (suggestion: GeocodeSuggestion) => {
      const placeName = suggestion.place_name || suggestion.text || "";
      setSearchTerm(placeName);
      setShowSuggestions(false);
      setSuggestions([]);

      if (suggestion.center && suggestion.center.length >= 2) {
        const [lng, lat] = suggestion.center;
        const place_type = suggestion.place_type || [];
        const bbox = suggestion.bbox;
        // Log selected location (commented out to avoid console warnings)
        // console.log("🗺️ Selected location:", {
        //   place_name: suggestion.place_name,
        //   place_type,
        //   bbox,
        //   center: [lng, lat],
        // });
        onSearchResult([], { lat, lng, place_type, bbox });
      } else {
        handleSearch(placeName);
      }
    },
    [handleSearch, onSearchResult],
  );

  const clearSearch = useCallback(() => {
    setSearchTerm("");
    setSuggestions([]);
    setShowSuggestions(false);
    onSearchResult([], undefined);
  }, [onSearchResult]);

  return {
    searchTerm,
    setSearchTerm,
    suggestions,
    showSuggestions,
    setShowSuggestions,
    handleSearch,
    handleSuggestionClick,
    clearSearch,
  };
}
