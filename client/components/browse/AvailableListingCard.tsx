import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/currency";
import type { Listing } from "@/stores/useListingsStore";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";
import { listingPath } from "@shared/slug";
import SecureImage from "@/components/ui/SecureImage";
import { useTranslation } from "react-i18next";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { Badge } from "@/components/ui/badge";

const MAX_TITLE_LENGTH = 60;

export function AvailableListingCard({
  listing,
  onCenter,
  onBook,
  className,
}: {
  listing: Listing;
  onCenter?: (l: Listing) => void;
  onBook?: (l: Listing) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const detailUrl = listingPath(listing.title, listing.id);
  const navigate = useNavigate();
  const [showFullTitle, setShowFullTitle] = useState(false);

  const handleCardClick = useCallback(
    (e: React.MouseEvent) => {
      // Prevent navigating when clicking interactive controls
      const target = e.target as HTMLElement;
      if (target.closest("a, button, [role='button']")) return;
      navigate(detailUrl);
    },
    [navigate, detailUrl],
  );
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row gap-3 rounded-lg border bg-card/60 p-3 shadow-sm cursor-pointer",
        className,
      )}
      onClick={handleCardClick}
    >
      <div className="relative">
        <Link to={detailUrl} className="block">
          <SecureImage
            src={listing.image}
            alt=""
            className="h-32 w-full sm:h-24 sm:w-32 flex-none rounded-md object-cover"
          />
        </Link>
        <div className="absolute -top-1 -left-1">
          <div className="rounded-full bg-background/90 backdrop-blur-sm p-0.5 shadow-md">
            <FavoriteButton listing={listing} size="xs" />
          </div>
        </div>
        {listing.status && listing.status !== "approved" && (
          <div className="absolute top-1 right-[-300px] md:right-[-500px]">
            <Badge
              variant={
                listing.status === "rejected" ? "destructive" : "outline"
              }
              className={
                listing.status === "pending"
                  ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800 text-xs"
                  : ""
              }
            >
              {listing.status === "rejected" ? "Rejected" : "Pending"}
            </Badge>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="break-words">
              <Link
                to={detailUrl}
                className="block text-sm font-semibold leading-tight hover:underline break-words"
              >
                {showFullTitle || listing.title.length <= MAX_TITLE_LENGTH
                  ? listing.title
                  : `${listing.title.slice(0, MAX_TITLE_LENGTH)}...`}
              </Link>
              {listing.title.length > MAX_TITLE_LENGTH && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowFullTitle(!showFullTitle);
                  }}
                  className="text-xs text-primary hover:underline mt-0.5"
                >
                  {showFullTitle ? t("common.showLess") : t("common.showMore")}
                </button>
              )}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {listing.subtitle}
            </div>
          </div>
          <div className="text-right text-sm font-semibold whitespace-nowrap">
            {formatCurrency(listing.pricePerDay * 30)}
            <span className="text-xs text-muted-foreground">/m²</span>
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-2">
          <div className="text-xs text-muted-foreground">
            {listing.sqm ? `${listing.sqm} m²` : "—"} •{" "}
            {listing.rating.toFixed(1)} ⭐️ · {listing.reviews} reviews
          </div>
          <div className="flex flex-col sm:flex-row gap-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onCenter?.(listing)}
              className="w-full sm:w-auto sm:flex-none"
            >
              {t("common.center")}
            </Button>
            <div className="grid grid-cols-2 gap-1 sm:contents">
              <Button
                asChild
                size="sm"
                variant="secondary"
                className="w-full sm:flex-none"
              >
                <Link to={detailUrl} aria-label={`Open ${listing.title}`}>
                  {t("common.view")}
                </Link>
              </Button>
              <Button
                size="sm"
                onClick={() => onBook?.(listing)}
                className="w-full sm:flex-none"
              >
                {t("common.bookAndPay")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
