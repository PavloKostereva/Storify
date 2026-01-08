import * as React from "react";
import { useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Filter, ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface AdminFiltersProps {
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  sortBy: "title" | "price" | "sqm" | "created_at";
  setSortBy: (value: "title" | "price" | "sqm" | "created_at") => void;
  sortOrder: "asc" | "desc";
  setSortOrder: (value: "asc" | "desc") => void;
  priceRange: { min: string; max: string };
  setPriceRange: (value: { min: string; max: string }) => void;
  sqmRange: { min: string; max: string };
  setSqmRange: (value: { min: string; max: string }) => void;
  categoryFilter: string;
  setCategoryFilter: (value: string) => void;
  filteredCount: number;
  totalCount: number;
}

export default function AdminFilters({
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
  filteredCount: _filteredCount,
  totalCount: _totalCount,
}: AdminFiltersProps) {
  const clearFilters = useCallback(() => {
    setSearchTerm("");
    setPriceRange({ min: "", max: "" });
    setSqmRange({ min: "", max: "" });
    setCategoryFilter("all");
    setSortBy("created_at");
    setSortOrder("desc");
  }, [
    setSearchTerm,
    setPriceRange,
    setSqmRange,
    setCategoryFilter,
    setSortBy,
    setSortOrder,
  ]);

  const hasActiveFilters =
    searchTerm ||
    priceRange.min ||
    priceRange.max ||
    sqmRange.min ||
    sqmRange.max ||
    categoryFilter !== "all";

  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <Card className="mb-4 overflow-hidden">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <CardHeader className="p-4 sm:p-6 bg-accent/20 border-b cursor-pointer hover:bg-accent/30 transition-colors min-h-[60px] flex items-center">
            <CardTitle className="text-lg flex items-center justify-between w-full">
              <div className="flex items-center gap-3">
                <Filter className="h-5 w-5 flex-shrink-0" />
                <span className="flex items-center">Filters & Sorting</span>
                {hasActiveFilters && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearFilters();
                    }}
                    className="text-xs ml-2"
                  >
                    Clear Filters
                  </Button>
                )}
              </div>
              <ChevronDown
                className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 ${
                  isOpen ? "transform rotate-180" : ""
                }`}
              />
            </CardTitle>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="space-y-4 p-3 sm:p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="space-y-2">
                <Label htmlFor="search" className="text-xs sm:text-sm">
                  Search
                </Label>
                <Input
                  id="search"
                  placeholder="Title, address, features..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm">Sort by</Label>
                <Select
                  value={sortBy}
                  onValueChange={(
                    value: "title" | "price" | "sqm" | "created_at",
                  ) => setSortBy(value)}
                >
                  <SelectTrigger className="text-xs sm:text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="created_at">Created Date</SelectItem>
                    <SelectItem value="title">Title</SelectItem>
                    <SelectItem value="price">Price</SelectItem>
                    <SelectItem value="sqm">Size (m²)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm">Order</Label>
                <Select
                  value={sortOrder}
                  onValueChange={(value: "asc" | "desc") => setSortOrder(value)}
                >
                  <SelectTrigger className="text-xs sm:text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="desc">Newest first</SelectItem>
                    <SelectItem value="asc">Oldest first</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm">Actions</Label>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSortOrder(sortOrder === "asc" ? "desc" : "asc")
                    }
                    className="text-xs flex-1 sm:flex-none"
                  >
                    {sortOrder === "asc" ? "↓" : "↑"}{" "}
                    {sortBy === "created_at"
                      ? "Date"
                      : sortBy === "title"
                        ? "Title"
                        : sortBy === "price"
                          ? "Price"
                          : "Size"}
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              <div className="space-y-2">
                <Label className="text-xs sm:text-sm">Monthly Price (€)</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    placeholder="Min price"
                    value={priceRange.min}
                    onChange={(e) =>
                      setPriceRange({ ...priceRange, min: e.target.value })
                    }
                    className="text-xs sm:text-sm"
                  />
                  <Input
                    type="number"
                    placeholder="Max price"
                    value={priceRange.max}
                    onChange={(e) =>
                      setPriceRange({ ...priceRange, max: e.target.value })
                    }
                    className="text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm">Size (m²)</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    placeholder="Min size"
                    value={sqmRange.min}
                    onChange={(e) =>
                      setSqmRange({ ...sqmRange, min: e.target.value })
                    }
                    className="text-xs sm:text-sm"
                  />
                  <Input
                    type="number"
                    placeholder="Max size"
                    value={sqmRange.max}
                    onChange={(e) =>
                      setSqmRange({ ...sqmRange, max: e.target.value })
                    }
                    className="text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm">Category</Label>
                <Select
                  value={categoryFilter}
                  onValueChange={setCategoryFilter}
                >
                  <SelectTrigger className="text-xs sm:text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="self-storage">Self-Storage</SelectItem>
                    <SelectItem value="private">Private</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
