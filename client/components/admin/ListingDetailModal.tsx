import { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { Listing } from "@/stores/useListingsStore";
import SecureImage from "@/components/ui/SecureImage";
import { Badge } from "@/components/ui/badge";
import PhotoGallery from "@/components/ui/PhotoGallery";

interface ListingDetailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listingId: string;
}

export function ListingDetailModal({
  open,
  onOpenChange,
  listingId,
}: ListingDetailModalProps) {
  const {
    data: listingData,
    isLoading,
    error,
  } = useApiQuery<{ ok: boolean; listing: Listing }>(
    ["listing-detail", listingId],
    `/api/listings/${encodeURIComponent(listingId)}`,
    {
      enabled: open && !!listingId,
    },
  );

  const listing = listingData?.listing;

  // Parse photos from listing
  const photos = useMemo(() => {
    if (!listing) return [];
    let photosArray: string[] = [];
    if (listing.photos) {
      if (typeof listing.photos === "string") {
        try {
          photosArray = JSON.parse(listing.photos);
        } catch (e) {
          photosArray = [];
        }
      } else if (Array.isArray(listing.photos)) {
        photosArray = listing.photos;
      }
    }
    if (photosArray.length === 0 && listing.image) {
      photosArray = [listing.image];
    }
    if (photosArray.length === 0) {
      photosArray = ["/placeholder.svg"];
    }
    return photosArray;
  }, [listing?.photos, listing?.image]);

  // Parse features into chips
  const featuresChips = useMemo(() => {
    if (!listing?.features) return [];
    return String(listing.features)
      .split(/[,•\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [listing?.features]);

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Listing Details</DialogTitle>
          <DialogDescription>
            Detailed information about the reported listing
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && (
          <div className="text-center py-12 text-destructive">
            Failed to load listing details
          </div>
        )}

        {listing && !isLoading && (
          <div className="space-y-6">
            {/* Photo Gallery */}
            <PhotoGallery
              photos={photos}
              className="w-full"
              maxThumbnails={4}
            />

            {/* Title and Basic Info */}
            <div>
              <h2 className="text-2xl font-semibold mb-2 break-words">
                {listing.title}
              </h2>
              {listing.subtitle && (
                <p className="text-muted-foreground mb-4 break-words">
                  {listing.subtitle}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {listing.badge && <Badge>{listing.badge}</Badge>}
                {listing.sqm && <span>{listing.sqm} m²</span>}
                {listing.rating && (
                  <span>
                    {typeof listing.rating === "number"
                      ? listing.rating.toFixed(1)
                      : listing.rating}{" "}
                    ★
                  </span>
                )}
                {listing.reviews && <span>· {listing.reviews} reviews</span>}
                {listing.address && (
                  <span className="truncate">· {listing.address}</span>
                )}
                {listing.category && <span>· {listing.category}</span>}
              </div>
            </div>

            {/* Price */}
            {listing.pricePerDay && (
              <div className="text-2xl font-semibold">
                €{((listing.pricePerDay || 0) * 30).toFixed(2)} / month
                <span className="text-sm text-muted-foreground font-normal ml-2">
                  (€{listing.pricePerDay.toFixed(2)} / day)
                </span>
              </div>
            )}

            {/* Address and Location */}
            {listing.address && (
              <div className="rounded-md border p-4">
                <h3 className="font-semibold mb-2">Location</h3>
                <p className="text-muted-foreground mb-2">{listing.address}</p>
                {listing.latitude !== undefined &&
                  listing.longitude !== undefined && (
                    <div className="flex flex-col gap-2">
                      <div className="text-xs text-muted-foreground">
                        Coordinates: {listing.latitude.toFixed(6)},{" "}
                        {listing.longitude.toFixed(6)}
                      </div>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          `${listing.latitude},${listing.longitude}`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary hover:underline inline-block"
                      >
                        Open in Maps →
                      </a>
                    </div>
                  )}
              </div>
            )}

            {/* Features */}
            {featuresChips.length > 0 && (
              <div className="rounded-md border p-4">
                <h3 className="font-semibold mb-3">Features</h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  {featuresChips.map((feature, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0" />
                      <span className="text-muted-foreground">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Description */}
            {listing.description && (
              <div className="rounded-md border p-4">
                <h3 className="font-semibold mb-2">Description</h3>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                  {listing.description}
                </p>
              </div>
            )}

            {/* Owner Information */}
            <div className="rounded-md border p-4">
              <h3 className="font-semibold mb-3">Owner Information</h3>
              <div className="space-y-2 text-sm">
                {listing.ownerEmail && (
                  <div>
                    <span className="font-medium">Email: </span>
                    <span className="text-muted-foreground">
                      {listing.ownerEmail}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Listing Metadata */}
            <div className="rounded-md border p-4">
              <h3 className="font-semibold mb-3">Listing Metadata</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="font-medium">Listing ID: </span>
                  <span className="text-muted-foreground font-mono text-xs break-all">
                    {listing.id}
                  </span>
                </div>
                {listing.status && (
                  <div>
                    <span className="font-medium">Status: </span>
                    <Badge
                      variant={
                        listing.status === "approved" ? "default" : "secondary"
                      }
                    >
                      {listing.status}
                    </Badge>
                  </div>
                )}
                {listing.category && (
                  <div>
                    <span className="font-medium">Category: </span>
                    <span className="text-muted-foreground capitalize">
                      {listing.category}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Raw Features (if different from parsed) */}
            {listing.features && featuresChips.length === 0 && (
              <div className="rounded-md border p-4">
                <h3 className="font-semibold mb-2">Features (Raw)</h3>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                  {listing.features}
                </p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
