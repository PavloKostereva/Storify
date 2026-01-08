import { useState, useEffect, useMemo } from "react";
import type { Listing } from "@/stores/useListingsStore";

interface UseFiltersProps {
  finalListings: Listing[];
  nearestListings: Listing[];
}

export function useFilters({
  finalListings,
  nearestListings,
}: UseFiltersProps) {
  // Filter states
  const [showPrivate, setShowPrivate] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem("show_private");
      return raw ? JSON.parse(raw) : true;
    } catch {
      return true;
    }
  });

  const [showSelfStorage, setShowSelfStorage] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem("show_self_storage");
      return raw ? JSON.parse(raw) : true;
    } catch {
      return true;
    }
  });

  const [autoUpdateOnMove, setAutoUpdateOnMove] = useState<boolean>(() => {
    try {
      return JSON.parse(localStorage.getItem("auto_update_nearest") || "true");
    } catch {
      return true;
    }
  });

  const [unitsNearMe, setUnitsNearMe] = useState(false);
  const [priceSort, setPriceSort] = useState<"asc" | "desc" | "none">("none");
  const [sizeFilter, setSizeFilter] = useState<string>("all");
  const [labelFilter, setLabelFilter] = useState<string>("all");
  const [categoryTab, setCategoryTab] = useState<
    "all" | "self-storage" | "private"
  >("all");

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("show_private", JSON.stringify(showPrivate));
    } catch {}
  }, [showPrivate]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "show_self_storage",
        JSON.stringify(showSelfStorage),
      );
    } catch {}
  }, [showSelfStorage]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "auto_update_nearest",
        JSON.stringify(autoUpdateOnMove),
      );
    } catch {}
  }, [autoUpdateOnMove]);

  // Category toggle value
  const categoryToggleValue = useMemo(() => {
    if (showSelfStorage && showPrivate) return "both" as const;
    if (showSelfStorage) return "self-storage" as const;
    if (showPrivate) return "private" as const;
    return "both" as const;
  }, [showSelfStorage, showPrivate]);

  // Filter listings by category
  const filteredListings = useMemo(() => {
    return finalListings.filter((l) => {
      const cat = (l.category || "self-storage") as "private" | "self-storage";
      if (cat === "private") return showPrivate;
      return showSelfStorage;
    });
  }, [finalListings, showPrivate, showSelfStorage]);

  // Update category tab when filters change
  useEffect(() => {
    if (showSelfStorage && showPrivate) {
      setCategoryTab("all");
    } else if (showSelfStorage) {
      setCategoryTab("self-storage");
    } else if (showPrivate) {
      setCategoryTab("private");
    }
  }, [showSelfStorage, showPrivate]);

  // Final listings after category filtering
  const finalFilteredListings = useMemo(() => {
    if (categoryTab === "all") return filteredListings;
    return filteredListings.filter(
      (l) => (l.category || "self-storage") === categoryTab,
    );
  }, [filteredListings, categoryTab]);

  // Sort and filter listings
  const sortedListings = useMemo(() => {
    let result = finalFilteredListings;

    // Size filter
    if (sizeFilter !== "all") {
      result = result.filter((l) => {
        const sqm = l.sqm || 0;
        if (sizeFilter === "s") return sqm > 0 && sqm < 10;
        if (sizeFilter === "m") return sqm >= 10 && sqm < 20;
        if (sizeFilter === "l") return sqm >= 20;
        return true;
      });
    }

    // Label filter
    if (labelFilter !== "all") {
      result = result.filter((l) => {
        if (labelFilter === "new") {
          return l.badge && l.badge.toLowerCase().includes("new");
        }
        return l.badge === labelFilter;
      });
    }

    // Sort by nearest listings
    if (nearestListings && nearestListings.length > 0) {
      const nearestIds = new Set(nearestListings.map((n) => n.id));
      const nearest = result.filter((l) => nearestIds.has(l.id));
      const others = result.filter((l) => !nearestIds.has(l.id));
      result = [...nearest, ...others];
    }

    // Price sort
    if (priceSort === "asc") {
      result = [...result].sort((a, b) => a.pricePerDay - b.pricePerDay);
    } else if (priceSort === "desc") {
      result = [...result].sort((a, b) => b.pricePerDay - a.pricePerDay);
    }

    return result;
  }, [
    finalFilteredListings,
    nearestListings,
    priceSort,
    sizeFilter,
    labelFilter,
  ]);

  // Clear all filters
  const clearAllFilters = () => {
    setUnitsNearMe(false);
    setPriceSort("none");
    setSizeFilter("all");
    setLabelFilter("all");
  };

  // Handle category change
  const handleCategoryChange = (val: "both" | "self-storage" | "private") => {
    setShowSelfStorage(val !== "private");
    setShowPrivate(val !== "self-storage");

    // Update categoryTab to match the selection
    if (val === "both") {
      setCategoryTab("all");
    } else if (val === "self-storage") {
      setCategoryTab("self-storage");
    } else if (val === "private") {
      setCategoryTab("private");
    }

    try {
      localStorage.setItem(
        "show_self_storage",
        JSON.stringify(val !== "private"),
      );
      localStorage.setItem(
        "show_private",
        JSON.stringify(val !== "self-storage"),
      );
    } catch {}
  };

  // Handle category tab change
  const handleCategoryTabChange = (tab: "all" | "self-storage" | "private") => {
    setCategoryTab(tab);

    // Update upper filters to match the selection
    if (tab === "all") {
      setShowSelfStorage(true);
      setShowPrivate(true);
    } else if (tab === "self-storage") {
      setShowSelfStorage(true);
      setShowPrivate(false);
    } else if (tab === "private") {
      setShowSelfStorage(false);
      setShowPrivate(true);
    }
  };

  return {
    // Filter states
    showPrivate,
    setShowPrivate,
    showSelfStorage,
    setShowSelfStorage,
    autoUpdateOnMove,
    setAutoUpdateOnMove,
    unitsNearMe,
    setUnitsNearMe,
    priceSort,
    setPriceSort,
    sizeFilter,
    setSizeFilter,
    labelFilter,
    setLabelFilter,
    categoryTab,
    setCategoryTab,

    // Computed values
    categoryToggleValue,
    filteredListings,
    finalFilteredListings,
    sortedListings,

    // Actions
    clearAllFilters,
    handleCategoryChange,
    handleCategoryTabChange,
  };
}
