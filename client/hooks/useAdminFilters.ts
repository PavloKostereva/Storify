import { useState, useMemo } from "react";

interface AdminListingItem {
  id: string;
  title?: string;
  subtitle?: string;
  address?: string;
  features?: string;
  priceperday?: number;
  pricePerDay?: number;
  sqm?: number;
  category?: string;
  type?: string;
  created_at?: string | number | Date;
  [key: string]: unknown;
}

interface IbanItem {
  id: string;
  email?: string;
  iban?: string;
  iban_submitted_at?: string | number | Date;
  submitted_at?: string;
  [key: string]: unknown;
}

export function useAdminFilters() {
  // Filter and sort state
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<
    "title" | "price" | "sqm" | "created_at"
  >("created_at");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [priceRange, setPriceRange] = useState<{
    min: string;
    max: string;
  }>({ min: "", max: "" });
  const [sqmRange, setSqmRange] = useState<{ min: string; max: string }>({
    min: "",
    max: "",
  });
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // IBAN filter state
  const [ibanSearchTerm, setIbanSearchTerm] = useState("");
  const [ibanSortBy, setIbanSortBy] = useState<
    "email" | "iban" | "submitted_at"
  >("submitted_at");
  const [ibanSortOrder, setIbanSortOrder] = useState<"asc" | "desc">("desc");
  const [ibanDateRange, setIbanDateRange] = useState<{
    from: string;
    to: string;
  }>({ from: "", to: "" });

  // Filter and sort data
  const filteredAndSortedData = useMemo(() => {
    return (data: AdminListingItem[] | null | undefined) => {
      if (!data) return [];

      const filtered = data.filter((item) => {
        // Search filter
        if (searchTerm) {
          const searchLower = searchTerm.toLowerCase();
          const matchesSearch =
            item.title?.toLowerCase().includes(searchLower) ||
            item.subtitle?.toLowerCase().includes(searchLower) ||
            item.address?.toLowerCase().includes(searchLower) ||
            item.features?.toLowerCase().includes(searchLower);
          if (!matchesSearch) return false;
        }

        // Price range filter
        const monthlyPrice = (item.priceperday ?? item.pricePerDay ?? 0) * 30;
        if (priceRange.min && monthlyPrice < Number(priceRange.min))
          return false;
        if (priceRange.max && monthlyPrice > Number(priceRange.max))
          return false;

        // Size range filter
        if (sqmRange.min && (item.sqm ?? 0) < Number(sqmRange.min))
          return false;
        if (sqmRange.max && (item.sqm ?? 0) > Number(sqmRange.max))
          return false;

        // Category filter (check both 'category' and 'type' fields)
        if (categoryFilter !== "all") {
          const category = (item.category ?? item.type ?? "self-storage")
            .toString()
            .toLowerCase();
          if (categoryFilter === "self-storage" && category !== "self-storage")
            return false;
          if (categoryFilter === "private" && category !== "private")
            return false;
        }

        return true;
      });

      // Sort data
      filtered.sort((a, b) => {
        let aValue: string | number;
        let bValue: string | number;

        switch (sortBy) {
          case "title":
            aValue = a.title || "";
            bValue = b.title || "";
            break;
          case "price":
            aValue = (a.priceperday ?? a.pricePerDay ?? 0) * 30;
            bValue = (b.priceperday ?? b.pricePerDay ?? 0) * 30;
            break;
          case "sqm":
            aValue = a.sqm ?? 0;
            bValue = b.sqm ?? 0;
            break;
          case "created_at":
            aValue = new Date(a.created_at || 0).getTime();
            bValue = new Date(b.created_at || 0).getTime();
            break;
          default:
            return 0;
        }

        if (aValue < bValue) return sortOrder === "asc" ? -1 : 1;
        if (aValue > bValue) return sortOrder === "asc" ? 1 : -1;
        return 0;
      });

      return filtered;
    };
  }, [searchTerm, sortBy, sortOrder, priceRange, sqmRange, categoryFilter]);

  // Filter and sort IBAN data
  const filteredAndSortedIbanData = useMemo(() => {
    return (data: IbanItem[] | null | undefined) => {
      if (!data) return [];

      const filtered = data.filter((item) => {
        // Search filter
        if (ibanSearchTerm) {
          const searchLower = ibanSearchTerm.toLowerCase();
          const matchesSearch =
            item.email?.toLowerCase().includes(searchLower) ||
            item.iban?.toLowerCase().includes(searchLower);
          if (!matchesSearch) return false;
        }

        // Date range filter
        if (ibanDateRange.from) {
          const fromDate = new Date(ibanDateRange.from);
          const itemDate = new Date(item.iban_submitted_at);
          if (itemDate < fromDate) return false;
        }
        if (ibanDateRange.to) {
          const toDate = new Date(ibanDateRange.to);
          const itemDate = new Date(item.iban_submitted_at);
          if (itemDate > toDate) return false;
        }

        return true;
      });

      // Sort data
      filtered.sort((a, b) => {
        let aValue: string | number;
        let bValue: string | number;

        switch (ibanSortBy) {
          case "email":
            aValue = a.email || "";
            bValue = b.email || "";
            break;
          case "iban":
            aValue = a.iban || "";
            bValue = b.iban || "";
            break;
          case "submitted_at":
          default:
            aValue = new Date(a.iban_submitted_at || 0).getTime();
            bValue = new Date(b.iban_submitted_at || 0).getTime();
            break;
        }

        if (ibanSortOrder === "asc") {
          return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
        } else {
          return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
        }
      });

      return filtered;
    };
  }, [ibanSearchTerm, ibanSortBy, ibanSortOrder, ibanDateRange]);

  const clearFilters = () => {
    setSearchTerm("");
    setPriceRange({ min: "", max: "" });
    setSqmRange({ min: "", max: "" });
    setCategoryFilter("all");
    setSortBy("created_at");
    setSortOrder("desc");
  };

  const clearIbanFilters = () => {
    setIbanSearchTerm("");
    setIbanDateRange({ from: "", to: "" });
    setIbanSortBy("submitted_at");
    setIbanSortOrder("desc");
  };

  return {
    // Listings filters
    searchTerm,
    setSearchTerm,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    priceRange,
    setPriceRange,
    sqmRange,
    setSqmRange,
    categoryFilter,
    setCategoryFilter,
    filteredAndSortedData,
    clearFilters,

    // IBAN filters
    ibanSearchTerm,
    setIbanSearchTerm,
    ibanSortBy,
    setIbanSortBy,
    ibanSortOrder,
    setIbanSortOrder,
    ibanDateRange,
    setIbanDateRange,
    filteredAndSortedIbanData,
    clearIbanFilters,
  };
}
