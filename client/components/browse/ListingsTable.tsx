import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/currency";
import { listingPath } from "@shared/slug";
import type { Listing } from "@/stores/useListingsStore";
import SecureImage from "@/components/ui/SecureImage";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { Badge } from "@/components/ui/badge";
import { useState, useEffect, useCallback } from "react";
import {
  ListingCardSkeletonList,
  ListingCardSkeletonGridList,
} from "@/components/ui/ListingCardSkeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ListingsTableProps {
  sortedListings: Listing[];
  finalListings: Listing[];
  nearestListings: Listing[];
  visibleCount: number;
  availableCount: number;
  rentedOutCount: number;
  categoryTab: "all" | "self-storage" | "private";
  viewMode: "list" | "grid";
  loadMoreRef: React.RefObject<HTMLDivElement>;
  imageReloadKey: number;
  loading?: boolean;
  onCategoryChange: (tab: "all" | "self-storage" | "private") => void;
  onViewModeChange: (mode: "list" | "grid") => void;
  onLoadMore: () => void;
  onCheckout: (listing: Listing) => void;
  priceSort: "asc" | "desc" | "none";
  setPriceSort: (value: "asc" | "desc" | "none") => void;
  sizeFilter: string;
  setSizeFilter: (value: string) => void;
  labelFilter: string;
  setLabelFilter: (value: string) => void;
  clearAllFilters: () => void;
}

export function ListingsTable({
  sortedListings,
  finalListings,
  nearestListings,
  visibleCount,
  availableCount,
  rentedOutCount,
  categoryTab,
  viewMode,
  loadMoreRef,
  imageReloadKey,
  loading = false,
  onCategoryChange,
  onViewModeChange,
  onLoadMore,
  onCheckout,
  priceSort,
  setPriceSort,
  sizeFilter,
  setSizeFilter,
  labelFilter,
  setLabelFilter,
  clearAllFilters,
}: ListingsTableProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [showNoListingsMessage, setShowNoListingsMessage] = useState(false);

  // Show "no listings" message after 5 seconds if no private listings and not loading
  useEffect(() => {
    if (categoryTab === "private" && sortedListings.length === 0 && !loading) {
      const timer = setTimeout(() => {
        setShowNoListingsMessage(true);
      }, 5000);

      return () => clearTimeout(timer);
    } else {
      setShowNoListingsMessage(false);
    }
  }, [categoryTab, sortedListings.length, loading]);

  // Memoized click handler factory to avoid recreating functions in map
  const createRowClickHandler = useCallback(
    (detailUrl: string) => (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("a, button, [role='button']")) return;
      navigate(detailUrl);
    },
    [navigate],
  );

  const createCardClickHandler = useCallback(
    (detailUrl: string) => (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("a, button, [role='button']")) return;
      navigate(detailUrl);
    },
    [navigate],
  );

  return (
    <section className="container pb-12 overflow-hidden">
      <div className="mb-6">
        <div className="flex flex-col gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-foreground">
            {t("home.selectUnits")}
          </h2>

          {/* Mobile: 4 rows, Desktop: 1 row */}
          <div className="flex flex-col md:flex-row md:flex-wrap gap-3 md:gap-2 md:items-center">
            {/* Row 1: Category tabs */}
            <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
              <Button
                size="sm"
                variant={categoryTab === "self-storage" ? "default" : "outline"}
                onClick={() => onCategoryChange("self-storage")}
                className="h-9 px-4 text-xs sm:text-sm font-medium transition-all duration-200 flex-1 md:flex-none"
              >
                {t("storage.selfStorage")}
              </Button>
              <Button
                size="sm"
                variant={categoryTab === "private" ? "default" : "outline"}
                onClick={() => onCategoryChange("private")}
                className="h-9 px-4 text-xs sm:text-sm font-medium transition-all duration-200 flex-1 md:flex-none"
              >
                {t("storage.private")}
              </Button>
              <Button
                size="sm"
                variant={categoryTab === "all" ? "default" : "outline"}
                onClick={() => onCategoryChange("all")}
                className="h-9 px-4 text-xs sm:text-sm font-medium transition-all duration-200 flex-1 md:flex-none"
              >
                {t("common.all")}
              </Button>
            </div>

            {/* Row 2: Count badges */}
            <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
              <div className="inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-600 px-3 py-1.5 text-xs sm:text-sm font-medium flex-1 md:flex-none justify-center">
                <div className="h-2 w-2 rounded-full bg-emerald-500 mr-2" />
                {t("common.available")}: {availableCount}
              </div>
              <div className="inline-flex items-center rounded-full bg-rose-500/15 text-rose-600 px-3 py-1.5 text-xs sm:text-sm font-medium flex-1 md:flex-none justify-center">
                <div className="h-2 w-2 rounded-full bg-rose-500 mr-2" />
                {t("common.rentedOut")}: {rentedOutCount}
              </div>
            </div>

            {/* Row 3: Filters */}
            <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
              <Select
                value={priceSort}
                onValueChange={(v: string) =>
                  setPriceSort(v as "asc" | "desc" | "none")
                }
              >
                <SelectTrigger className="h-9 flex-1 md:w-[130px] md:flex-none text-xs sm:text-sm">
                  <SelectValue placeholder="Price" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("common.price")}</SelectItem>
                  <SelectItem value="asc">Price: Low</SelectItem>
                  <SelectItem value="desc">Price: High</SelectItem>
                </SelectContent>
              </Select>
              <Select value={sizeFilter} onValueChange={setSizeFilter}>
                <SelectTrigger className="h-9 flex-1 md:w-[130px] md:flex-none text-xs sm:text-sm">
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
                <SelectTrigger className="h-9 flex-1 md:w-[130px] md:flex-none text-xs sm:text-sm">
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
                size="sm"
                className="h-9 px-3 text-xs sm:text-sm whitespace-nowrap flex-1 md:flex-none"
                onClick={clearAllFilters}
              >
                {t("common.clearAll")}
              </Button>
            </div>

            {/* Row 4: View Toggle */}
            <div className="flex items-center gap-2 w-full md:w-auto">
              <Button
                size="sm"
                variant={viewMode === "list" ? "default" : "outline"}
                onClick={() => onViewModeChange("list")}
                className="h-9 px-4 text-xs sm:text-sm font-medium transition-all duration-200 flex-1 md:flex-none"
              >
                {t("common.list")}
              </Button>
              <Button
                size="sm"
                variant={viewMode === "grid" ? "default" : "outline"}
                onClick={() => onViewModeChange("grid")}
                className="h-9 px-4 text-xs sm:text-sm font-medium transition-all duration-200 flex-1 md:flex-none"
              >
                {t("common.grid")}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        {categoryTab === "private" &&
        sortedListings.length === 0 &&
        !loading &&
        !showNoListingsMessage ? (
          <div className="p-2 sm:p-4">
            {viewMode === "list" ? (
              <ListingCardSkeletonList count={4} />
            ) : (
              <ListingCardSkeletonGridList count={8} />
            )}
          </div>
        ) : categoryTab === "private" &&
          sortedListings.length === 0 &&
          !loading &&
          showNoListingsMessage ? (
          <div className="p-8 text-center">
            <p className="text-muted-foreground">
              {t("user.noPrivateListingsYet")}
            </p>
          </div>
        ) : viewMode === "list" ? (
          <>
            <div className="hidden sm:grid grid-cols-12 items-center gap-3 border-b px-4 py-3 text-xs text-muted-foreground">
              <div className="sm:col-span-7 md:col-span-4 lg:col-span-3">
                {t("common.unit")}
              </div>
              <div className="sm:col-span-2 md:col-span-2 lg:col-span-2">
                {t("common.size")}
              </div>
              <div className="hidden lg:block lg:col-span-2">
                {t("common.features")}
              </div>
              <div className="sm:col-span-3 md:col-span-2 lg:col-span-2">
                {t("common.price")}/m²
              </div>
              <div className="hidden md:block md:col-span-1 text-center">
                {t("common.type")}
              </div>
              <div className="hidden sm:block sm:col-span-12 md:col-span-3 lg:col-span-2 sm:text-left md:text-right">
                {t("common.action")}
              </div>
            </div>
            {sortedListings.slice(0, visibleCount).map((l, i) => {
              const isNearby = nearestListings.some((n) => n.id === l.id);
              const detailUrl = listingPath(l.title, l.id);

              return (
                <div
                  key={l.id}
                  onClick={createRowClickHandler(detailUrl)}
                  className={
                    "fade-up grid grid-cols-1 sm:grid-cols-12 items-center gap-3 border-b px-4 py-4 last:border-0 relative cursor-pointer hover:bg-accent/50 transition-colors " +
                    (isNearby ? "bg-primary/5" : "")
                  }
                >
                  <div className="sm:col-span-7 md:col-span-4 lg:col-span-3">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <Link
                          to={detailUrl}
                          onClick={(e) => e.stopPropagation()}
                          className="block"
                        >
                          <SecureImage
                            key={`${l.id}-${imageReloadKey}`}
                            src={l.image}
                            alt=""
                            className="h-12 w-16 rounded-md object-cover cursor-pointer hover:opacity-80 transition-opacity"
                            forceReload={imageReloadKey > 0}
                          />
                        </Link>
                        <div className="absolute -top-1 -left-1 sm:hidden">
                          <div className="rounded-full bg-background/90 backdrop-blur-sm p-0.5 shadow-md">
                            <FavoriteButton listing={l} size="xs" />
                          </div>
                        </div>
                        {l.status && l.status !== "approved" && (
                          <div className="absolute top-1 right-[-300px] z-10 md:right-[-500px]">
                            <Badge
                              variant={
                                l.status === "rejected"
                                  ? "destructive"
                                  : "outline"
                              }
                              className={
                                l.status === "pending"
                                  ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800 text-xs"
                                  : ""
                              }
                            >
                              {l.status === "rejected" ? "Rejected" : "Pending"}
                            </Badge>
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium flex items-start gap-2 flex-wrap">
                          <Link
                            to={detailUrl}
                            onClick={(e) => e.stopPropagation()}
                            className="line-clamp-2 break-words min-w-0 flex-1 hover:underline cursor-pointer"
                          >
                            {l.title}
                          </Link>
                          {isNearby ? (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium flex-shrink-0">
                              Nearby
                            </span>
                          ) : null}
                          {finalListings.filter(
                            (x) =>
                              x.id !== l.id &&
                              x.title.trim().toLowerCase() ===
                                l.title.trim().toLowerCase(),
                          ).length ? (
                            <span className="inline-block rounded-full bg-secondary/10 px-2 py-0.5 text-xs font-medium flex-shrink-0">
                              {
                                finalListings.filter(
                                  (x) =>
                                    x.id !== l.id &&
                                    x.title.trim().toLowerCase() ===
                                      l.title.trim().toLowerCase(),
                                ).length
                              }{" "}
                              more
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground line-clamp-1">
                          {l.subtitle}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {l.rating.toFixed(1)} ⭐️{" "}
                          {l.reviews > 0 ? `(${l.reviews})` : ""}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="sm:col-span-2 md:col-span-2 lg:col-span-2 text-sm">
                    {l.sqm ? `${l.sqm} m²` : ["12 m²", "12 m²", "8 m²"][i]}
                  </div>
                  <div className="hidden lg:block lg:col-span-2 text-xs text-muted-foreground">
                    {l.features ?? ["Cold storage", "Lockers", "Climate"][i]}
                  </div>
                  <div className="sm:col-span-3 md:col-span-2 lg:col-span-2 font-semibold mt-1 sm:mt-0">
                    {formatCurrency(l.pricePerDay * 30)}
                  </div>
                  <div className="hidden md:flex md:col-span-1 items-center justify-start md:justify-center mt-1 md:mt-0">
                    <span
                      className={
                        "inline-flex items-center gap-2 text-xs font-semibold px-3 py-1 rounded-full " +
                        (l.category === "private"
                          ? "bg-amber-600 text-white"
                          : "bg-cyan-600 text-white")
                      }
                    >
                      {l.category === "private" ? "Private" : "Self‑storage"}
                    </span>
                  </div>
                  <div className="sm:col-span-12 md:col-span-3 lg:col-span-2 flex flex-wrap md:flex-nowrap sm:justify-start md:justify-end gap-2 mt-2 sm:mt-0 w-full">
                    <Button
                      asChild
                      size="sm"
                      variant="secondary"
                      className="w-full sm:w-auto"
                    >
                      <Link to={listingPath(l.title, l.id)}>
                        {t("common.view")}
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => onCheckout(l)}
                      className="w-full sm:w-auto"
                    >
                      {t("common.bookAndPay")}
                    </Button>
                    <div className="hidden sm:block">
                      <FavoriteButton listing={l} size="xs" />
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          <div className="p-2 sm:p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
              {sortedListings.slice(0, visibleCount).map((l) => {
                const isNearby = nearestListings.some((n) => n.id === l.id);
                const detailUrl = listingPath(l.title, l.id);

                return (
                  <div
                    key={l.id}
                    onClick={createCardClickHandler(detailUrl)}
                    className={
                      "fade-up rounded-lg border bg-background p-2 sm:p-3 hover:shadow-md transition-shadow cursor-pointer " +
                      (isNearby ? "ring-2 ring-primary/30" : "")
                    }
                  >
                    <div className="relative overflow-hidden rounded-md">
                      <Link
                        to={detailUrl}
                        onClick={(e) => e.stopPropagation()}
                        className="block"
                      >
                        <SecureImage
                          key={`${l.id}-${imageReloadKey}`}
                          src={l.image}
                          alt=""
                          className="h-32 sm:h-40 w-full object-cover cursor-pointer hover:opacity-80 transition-opacity"
                          forceReload={imageReloadKey > 0}
                        />
                      </Link>
                      {l.badge ? (
                        <div className="absolute left-2 top-2 sm:left-3 sm:top-3 rounded-full bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">
                          {l.badge}
                        </div>
                      ) : null}
                      {isNearby ? (
                        <div className="absolute right-2 top-2 sm:right-3 sm:top-3 rounded-full bg-primary/90 px-2 py-1 text-xs font-semibold text-primary-foreground">
                          Nearby
                        </div>
                      ) : null}
                      <div className="absolute -top-1 -left-1">
                        <div className="rounded-full bg-background/90 backdrop-blur-sm p-0.5 shadow-md">
                          <FavoriteButton listing={l} size="xs" />
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 sm:mt-3 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <Link
                          to={detailUrl}
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs sm:text-sm font-semibold truncate block hover:underline cursor-pointer"
                        >
                          {l.title}
                        </Link>
                        <div className="text-xs text-muted-foreground truncate">
                          {l.subtitle}
                        </div>
                      </div>
                      <div className="text-right text-xs sm:text-sm font-semibold whitespace-nowrap">
                        {formatCurrency(l.pricePerDay * 30)}
                        <span className="text-xs text-muted-foreground">
                          /m²
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 sm:mt-3 flex items-center justify-between gap-1 sm:gap-2">
                      <div className="text-xs text-muted-foreground">
                        {l.sqm ? `${l.sqm} m²` : ""} • {l.rating.toFixed(1)} ⭐️{" "}
                        {l.reviews > 0 ? `(${l.reviews})` : ""}
                      </div>
                      <div className="flex items-center gap-1 sm:gap-2 flex-1 justify-end">
                        <Button
                          asChild
                          size="sm"
                          variant="secondary"
                          className="text-xs px-2 py-1 h-7 sm:h-8"
                        >
                          <Link to={listingPath(l.title, l.id)}>
                            {t("common.view")}
                          </Link>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => onCheckout(l)}
                          className="text-xs px-2 py-1 h-7 sm:h-8"
                        >
                          {t("common.bookAndPay")}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div ref={loadMoreRef} className="h-1" />
        {visibleCount < sortedListings.length ? (
          <div className="p-4 flex justify-center">
            <Button variant="outline" onClick={onLoadMore}>
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
