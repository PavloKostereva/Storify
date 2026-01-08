import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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

interface IbanFiltersProps {
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  sortBy: "email" | "iban" | "submitted_at";
  setSortBy: (value: "email" | "iban" | "submitted_at") => void;
  sortOrder: "asc" | "desc";
  setSortOrder: (value: "asc" | "desc") => void;
  dateRange: { from: string; to: string };
  setDateRange: (value: { from: string; to: string }) => void;
  filteredCount: number;
  totalCount: number;
}

export default function IbanFilters({
  searchTerm,
  setSearchTerm,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
  dateRange,
  setDateRange,
  filteredCount,
  totalCount,
}: IbanFiltersProps) {
  const clearFilters = () => {
    setSearchTerm("");
    setDateRange({ from: "", to: "" });
    setSortBy("submitted_at");
    setSortOrder("desc");
  };

  const hasActiveFilters = searchTerm || dateRange.from || dateRange.to;

  return (
    <Card className="mb-4 overflow-hidden">
      <CardHeader className="pb-2 sm:pb-3 p-3 sm:p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-4">
          <CardTitle className="text-base sm:text-lg">
            Filters & Sorting
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-xs">
              {filteredCount} of {totalCount}
            </Badge>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearFilters}
                className="text-xs"
              >
                Clear Filters
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-3 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="space-y-2">
            <Label htmlFor="search" className="text-xs sm:text-sm">
              Search
            </Label>
            <Input
              id="search"
              placeholder="Email, IBAN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-xs sm:text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs sm:text-sm">Sort by</Label>
            <Select
              value={sortBy}
              onValueChange={(value: "email" | "iban" | "submitted_at") =>
                setSortBy(value)
              }
            >
              <SelectTrigger className="text-xs sm:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="submitted_at">Submitted Date</SelectItem>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="iban">IBAN</SelectItem>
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
            <div className="h-9 flex items-center">
              <Button
                variant="outline"
                size="sm"
                onClick={clearFilters}
                disabled={!hasActiveFilters}
                className="w-full text-xs"
              >
                Clear All
              </Button>
            </div>
          </div>
        </div>

        {/* Date Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <div className="space-y-2">
            <Label htmlFor="dateFrom" className="text-xs sm:text-sm">
              From Date
            </Label>
            <Input
              id="dateFrom"
              type="date"
              value={dateRange.from}
              onChange={(e) =>
                setDateRange({ ...dateRange, from: e.target.value })
              }
              className="text-xs sm:text-sm"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dateTo" className="text-xs sm:text-sm">
              To Date
            </Label>
            <Input
              id="dateTo"
              type="date"
              value={dateRange.to}
              onChange={(e) =>
                setDateRange({ ...dateRange, to: e.target.value })
              }
              className="text-xs sm:text-sm"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
