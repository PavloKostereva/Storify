import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useListings, type Listing } from "@/stores/useListingsStore";
import { extractIdFromSlug, listingPath } from "@shared/slug";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CheckoutDialog } from "@/components/checkout/CheckoutDialog";
import { useTranslation } from "react-i18next";
import { Calendar } from "@/components/ui/calendar";
import { toast } from "sonner";
import SecureImage from "@/components/ui/SecureImage";
import PhotoGallery from "@/components/ui/PhotoGallery";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ReportListingDialog } from "@/components/ReportListingDialog";

function toChips(features?: string) {
  if (!features) return [] as string[];
  return String(features)
    .split(/[,•\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function ListingDetail() {
  const { t } = useTranslation();
  const { slugId = "" } = useParams();
  const id = extractIdFromSlug(slugId);
  const { listings, updateListing, refreshListings } = useListings();
  const navigate = useNavigate();

  // ALL hooks must be called before any conditional returns
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();

  // State for photos - must be before any conditional returns
  const [photos, setPhotos] = useState<string[]>([]);
  const [photosLoading, setPhotosLoading] = useState(true);

  const fromState = useMemo(() => {
    const found = listings.find((l) => l.id === id);

    // Update photos if we have them and they're different from current photos
    if (found) {
      if (
        found.photos &&
        Array.isArray(found.photos) &&
        found.photos.length > 0
      ) {
        // Check if photos are different from current state
        const currentPhotosStr = JSON.stringify(photos);
        const newPhotosStr = JSON.stringify(found.photos);
        if (currentPhotosStr !== newPhotosStr) {
          setPhotos(found.photos);
          setPhotosLoading(false);
        }
      } else if (
        found.image &&
        (!photos.length || photos.includes("/placeholder.svg"))
      ) {
        setPhotos([found.image]);
        setPhotosLoading(false);
      }
    }

    return found;
  }, [listings, id, photos]);
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const [openCheckout, setOpenCheckout] = useState(false);
  const [openCalendarDialog, setOpenCalendarDialog] = useState(false);
  const [openReportDialog, setOpenReportDialog] = useState(false);

  // Update listing and loading based on fromState
  useEffect(() => {
    if (fromState) {
      setListing(fromState);
      setLoading(false);
    }
  }, [fromState, listing?.pricePerDay]);

  const DATE_KEY = useMemo(
    () => (listing ? `listing_start_date_${listing.id}` : ""),
    [listing?.id],
  );

  useEffect(() => {
    if (!listing) return;
    try {
      const raw = localStorage.getItem(`listing_start_date_${listing.id}`);
      if (raw) {
        const js = JSON.parse(raw) as {
          startDate?: string | null;
        };
        const startDate = js.startDate ? new Date(js.startDate) : undefined;
        if (startDate) setSelectedDate(startDate);
      }
    } catch {}
  }, [listing?.id]);

  useEffect(() => {
    let mounted = true;
    if (fromState) {
      return;
    }
    const safeFetch = async (url: string, opts?: any) => {
      try {
        return await fetch(url, opts);
      } catch {
        return null as any;
      }
    };
    const run = async () => {
      const timeout = new Promise<Response | null>((resolve) =>
        setTimeout(() => resolve(null), 5000),
      );
      const req = safeFetch(`/api/listings/${encodeURIComponent(id)}`);
      const resp = (await Promise.race([
        req as any,
        timeout,
      ])) as Response | null;
      if (!mounted) return;
      try {
        if (resp && resp.ok) {
          const js = await resp.json().catch(() => null);
          if (js && js.ok && js.listing) {
            console.log("ListingDetail - Fetched listing:", {
              id: js.listing.id,
              title: js.listing.title,
              subtitle: js.listing.subtitle,
              description: js.listing.description,
              features: js.listing.features,
            });
            setListing(js.listing);
            // Update the listings context with this listing
            // Exclude ownerEmail to prevent accidentally updating owner information
            const {
              ownerEmail,
              owner_email,
              ownerId,
              owner_id,
              ...listingData
            } = js.listing as any;
            updateListing(js.listing.id, listingData);
          } else {
          }
        } else {
        }
      } catch (e) {}
      setLoading(false);
    };
    run();
    return () => {
      mounted = false;
    };
  }, [id, fromState]);

  // Safety check - if listing becomes null somehow, redirect
  useEffect(() => {
    if (!listing && !loading) {
      console.warn("Listing is null, redirecting to home");
      navigate("/");
    }
  }, [listing, loading, navigate]);

  // Auto-refresh listings when component mounts
  useEffect(() => {
    refreshListings();
    // Force a re-render after a short delay to allow listings to update
    setTimeout(() => {
      setPhotosLoading(false);
    }, 100);
  }, []); // Empty dependency array - only run once on mount

  // Watch for changes in listings and update photos accordingly
  useEffect(() => {
    if (
      fromState &&
      fromState.photos &&
      Array.isArray(fromState.photos) &&
      fromState.photos.length > 0
    ) {
      setPhotos(fromState.photos);
      setPhotosLoading(false);
    } else if (fromState && fromState.image && photos.length === 0) {
      setPhotos([fromState.image]);
      setPhotosLoading(false);
    }
  }, [fromState?.photos, fromState?.image, fromState?.id, photos.length]);

  // Force update when listings change (after refreshListings)
  useEffect(() => {
    const currentListing = listings.find((l) => l.id === id);
    if (
      currentListing &&
      currentListing.photos &&
      Array.isArray(currentListing.photos) &&
      currentListing.photos.length > 0
    ) {
      setPhotos(currentListing.photos);
      setPhotosLoading(false);
    } else if (currentListing && currentListing.image && photos.length === 0) {
      setPhotos([currentListing.image]);
      setPhotosLoading(false);
    }
  }, [listings, id, photos.length]);

  // Function to refresh expired photo URLs
  const refreshPhotoUrls = useCallback(async (photoUrls: string[]) => {
    try {
      // Check if URLs are expired by trying to fetch them
      const refreshedUrls = await Promise.all(
        photoUrls.map(async (url, index) => {
          try {
            // Try to fetch the image to check if it's still valid
            const response = await fetch(url, { method: "HEAD" });
            if (response.ok) {
              return url; // URL is still valid
            } else {
              // URL is expired, try to get a new signed URL
              // Extract the file path from the URL
              const urlParts = url.split("/");
              const fileName = urlParts[urlParts.length - 1].split("?")[0];

              // Request a new signed URL from the server
              const refreshResponse = await fetch(
                `/api/refresh-photo-url?file=${encodeURIComponent(fileName)}`,
              );
              if (refreshResponse.ok) {
                const data = await refreshResponse.json();
                return data.url;
              }
              return url; // Fallback to original URL
            }
          } catch (e) {
            return url; // Fallback to original URL
          }
        }),
      );
      return refreshedUrls;
    } catch (e) {
      return photoUrls;
    }
  }, []);

  // Use photos from listings.photos field directly
  useEffect(() => {
    // If we have fromState, use it immediately
    if (fromState && !listing) {
      if (
        fromState.photos &&
        Array.isArray(fromState.photos) &&
        fromState.photos.length > 0
      ) {
        setPhotos(fromState.photos);
        setPhotosLoading(false);
        return;
      } else if (fromState.image && photos.length === 0) {
        setPhotos([fromState.image]);
        setPhotosLoading(false);
        return;
      }
    }

    if (!listing) {
      return;
    }

    // Parse photos from JSON string if needed
    let photosArray = [];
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

    if (photosArray && photosArray.length > 0) {
      setPhotos(photosArray);
    } else if (listing.image && photos.length === 0) {
      // Fallback to single image ONLY if we don't have photos yet
      setPhotos([listing.image]);
    } else if (photos.length === 0) {
      // No photos at all, use placeholder
      setPhotos(["/placeholder.svg"]);
    } else {
      // Keep existing photos
    }

    setPhotosLoading(false);
  }, [listing?.id, listing?.photos, listing?.image, fromState, photos.length]);

  // Refresh photo URLs when photos change (to handle expired tokens)
  useEffect(() => {
    if (photos.length > 0) {
      refreshPhotoUrls(photos)
        .then((refreshedUrls) => {
          // Only update if URLs actually changed
          if (JSON.stringify(refreshedUrls) !== JSON.stringify(photos)) {
            setPhotos(refreshedUrls);
          }
        })
        .catch((error) => {
          console.error("Error refreshing photo URLs:", error);
        });
    }
  }, [photos, refreshPhotoUrls]);

  // NOW we can do conditional returns - all hooks are called
  if (loading) return <div className="container py-10">Loading…</div>;
  if (!listing) {
    return (
      <div className="container py-10">
        <h1 className="text-xl font-semibold">Listing not found</h1>
        <Button onClick={() => navigate("/")} className="mt-4">
          Go to Home
        </Button>
      </div>
    );
  }

  const pricePerMonth = (listing.pricePerDay || 0) * 30;

  // Ensure we have at least one photo
  if (photos.length === 0) {
    photos.push("/placeholder.svg");
  }

  const chips = toChips(listing.features);

  const startCheckout = () => {
    try {
      sessionStorage.setItem("open_checkout_listing", listing.id);
    } catch {}
    navigate("/");
  };

  function providerKey(l: Listing): string {
    if (l.ownerEmail) return `owner:${l.ownerEmail.toLowerCase()}`;
    const name = String(l.title || "").trim();
    const tokens = name.split(/\s+/);
    const last = tokens[tokens.length - 1] || name;
    return `brand:${last.toLowerCase()}`;
  }

  let similars = listings.filter(
    (l) => l.id !== listing.id && providerKey(l) === providerKey(listing),
  );
  if (!similars.length) {
    similars = listings.filter(
      (l) =>
        l.id !== listing.id &&
        (l.category || "self-storage") === (listing.category || "self-storage"),
    );
  }
  similars = similars.slice(0, 8);

  return (
    <div className="container grid gap-6 sm:gap-8 py-6 sm:py-8 md:grid-cols-[1.6fr_1fr] overflow-x-hidden">
      <div className="overflow-hidden">
        <PhotoGallery photos={photos} className="w-full" maxThumbnails={4} />

        <h1 className="mt-4 text-xl sm:text-2xl font-semibold break-words">
          {listing.title}
        </h1>
        {listing.subtitle &&
          listing.subtitle.length < 100 &&
          listing.subtitle !== listing.description &&
          !listing.description?.includes(listing.subtitle) && (
            <p className="text-sm sm:text-base text-muted-foreground break-words">
              {listing.subtitle}
            </p>
          )}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-muted-foreground">
          {listing.badge && <Badge>{listing.badge}</Badge>}
          {listing.sqm && <span>{listing.sqm} m²</span>}
          <span>
            {(listing.rating as any)?.toFixed?.(1) ?? listing.rating} ★
          </span>
          {listing.address && (
            <span className="truncate">• {listing.address}</span>
          )}
          {listing.category && <span>• {listing.category}</span>}
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
                toast.success("Link copied");
              } catch {
                toast.message("Copy the URL from your browser");
              }
            }}
            className="text-xs sm:text-sm"
          >
            Share
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setOpenReportDialog(true)}
            className="text-xs sm:text-sm underline"
          >
            Report
          </Button>
        </div>

        {/* Mobile buttons: Choose date and Book Now */}
        <div className="md:hidden mt-4 sm:mt-6 space-y-3">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => setOpenCalendarDialog(true)}
          >
            {t("booking.chooseDate")}
          </Button>
          <Button
            className="w-full"
            size="lg"
            onClick={() => setOpenCheckout(true)}
          >
            {t("booking.bookNow")}
          </Button>
        </div>

        {/* Features */}
        <div className="mt-4 sm:mt-6">
          <h2 className="mb-2 text-base sm:text-lg font-semibold">Features</h2>
          {chips.length ? (
            <ul className="grid grid-cols-1 gap-2 text-xs sm:text-sm sm:grid-cols-2">
              {chips.map((c, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-sm text-muted-foreground">
              No features listed.
            </div>
          )}
        </div>

        {/* About this space */}
        <div className="mt-4 sm:mt-6">
          <h2 className="mb-2 text-base sm:text-lg font-semibold">
            About this space
          </h2>
          <div className="prose prose-invert text-xs sm:text-sm opacity-90 overflow-hidden">
            <p>
              {listing.description && listing.description.trim()
                ? listing.description
                : listing.features && listing.features.length > 120
                  ? listing.features
                  : listing.features
                    ? listing.features
                    : "Clean, secure space suitable for personal storage."}
            </p>
          </div>
        </div>

        {/* Access */}
        <div className="mt-4 sm:mt-6 rounded-md border p-3 sm:p-4">
          <h3 className="mb-2 text-sm sm:text-base font-semibold">Access</h3>
          <div className="space-y-1 text-xs sm:text-sm text-muted-foreground">
            <div>Daily • 24/7</div>
            <div>Appointment required before each visit</div>
          </div>
        </div>

        {/* Cancellation */}
        <div className="mt-6">
          <h3 className="mb-1 text-base font-semibold">Cancellation</h3>
          <div className="text-sm text-muted-foreground">
            Full refund up to 24 hours after reservation approval.
          </div>
        </div>

        {/* Vehicle restrictions */}
        <div className="mt-4">
          <h3 className="mb-1 text-base font-semibold">Vehicle restrictions</h3>
          <div className="text-sm text-muted-foreground">
            This host hasn't specified restrictions.
          </div>
        </div>

        {/* Policies */}
        <div className="mt-4">
          <h3 className="mb-2 text-base font-semibold">Policies</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>No living in the space.</li>
            <li>No working in the space.</li>
          </ul>
        </div>

        {/* Host profile */}
        <div className="mt-8 rounded-md border p-4">
          <h3 className="mb-3 text-base font-semibold">
            Hosted by{" "}
            {String((listing.ownerEmail || "host").split("@")[0]).replace(
              /\.+$/,
              "",
            )}
          </h3>
          <div className="text-sm">
            <span className="text-green-500 font-medium">
              {(listing.rating as any)?.toFixed?.(1) ?? listing.rating} ★
            </span>
            <span className="text-green-500">
              {" "}
              · {listing.reviews ?? 0} review
              {(listing.reviews ?? 0) === 1 ? "" : "s"}
            </span>
          </div>
          {listing.ownerEmail && (
            <div className="mt-3">
              <Button asChild variant="outline" size="sm">
                <a
                  href={`mailto:${encodeURIComponent(listing.ownerEmail)}?subject=${encodeURIComponent("Question about your listing")}`}
                >
                  Contact host
                </a>
              </Button>
            </div>
          )}
        </div>

        {/* Similar (desktop/tablet) */}
        <div className="mt-6 sm:mt-8 hidden md:block">
          <h2 className="mb-2 text-base sm:text-lg font-semibold">
            Similar listings
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {similars.map((l) => (
              <Link
                key={l.id}
                to={listingPath(l.title, l.id)}
                className="rounded-md border p-2 sm:p-3 hover:bg-accent/30"
              >
                <div className="flex gap-2 sm:gap-3 overflow-hidden">
                  <SecureImage
                    src={l.image}
                    alt=""
                    className="h-16 w-20 sm:h-20 sm:w-28 flex-shrink-0 rounded-md object-cover"
                  />
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <div className="truncate text-xs sm:text-sm font-semibold">
                      {l.title}
                    </div>
                    <div className="truncate text-[10px] sm:text-xs text-muted-foreground">
                      {l.subtitle}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
            {!similars.length && (
              <div className="text-sm text-muted-foreground">
                No similar listings yet.
              </div>
            )}
          </div>
        </div>
      </div>

      <aside className="hidden md:block space-y-4 self-start rounded-md border p-3 sm:p-4 overflow-hidden">
        <div className="text-xl sm:text-2xl font-semibold truncate">
          {new Intl.NumberFormat(undefined, {
            style: "currency",
            currency: "EUR",
          }).format(pricePerMonth)}
          <span className="text-sm sm:text-base text-muted-foreground">
            {" "}
            / month
          </span>
        </div>
        <div className="-mb-2 overflow-hidden">
          <div className="flex justify-center h-[280px] sm:h-[330px] items-start">
            <Calendar
              mode="single"
              selected={selectedDate}
              month={currentMonth}
              onMonthChange={setCurrentMonth}
              onSelect={(date) => {
                setSelectedDate(date);
                try {
                  if (listing) {
                    const payload = {
                      startDate: date ? date.toISOString() : null,
                    };
                    localStorage.setItem(
                      `listing_start_date_${listing.id}`,
                      JSON.stringify(payload),
                    );
                    sessionStorage.setItem(
                      `listing_start_date_${listing.id}`,
                      JSON.stringify(payload),
                    );
                  }
                } catch {}
              }}
              numberOfMonths={1}
              disabled={(date) => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                return date < today;
              }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => {
              const newMonth = new Date(currentMonth);
              newMonth.setMonth(newMonth.getMonth() - 1);
              setCurrentMonth(newMonth);
            }}
            className="shrink-0"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            onClick={() => setOpenCheckout(true)}
            className="flex-1 text-xs sm:text-sm"
          >
            {t("common.bookAndPay")}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => {
              const newMonth = new Date(currentMonth);
              newMonth.setMonth(newMonth.getMonth() + 1);
              setCurrentMonth(newMonth);
            }}
            className="shrink-0"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        {listing.ownerEmail && (
          <div className="text-xs sm:text-sm text-muted-foreground text-center truncate">
            Owner: {listing.ownerEmail}
          </div>
        )}
        {listing.latitude !== undefined && listing.longitude !== undefined && (
          <a
            className="block text-sm text-muted-foreground underline text-center"
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${listing.latitude},${listing.longitude}`,
            )}`}
            target="_blank"
            rel="noreferrer"
          >
            Open in Maps
          </a>
        )}
      </aside>
      {/* Similar (mobile below calendar) */}
      <div className="md:hidden mt-1">
        <h2 className="mb-2 text-base font-semibold">Similar listings</h2>
        <div className="grid gap-3">
          {similars.map((l) => (
            <Link
              key={l.id}
              to={listingPath(l.title, l.id)}
              className="rounded-md border p-2 hover:bg-accent/30"
            >
              <div className="flex gap-2 overflow-hidden">
                <SecureImage
                  src={l.image}
                  alt=""
                  className="h-16 w-20 flex-shrink-0 rounded-md object-cover"
                />
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="truncate text-xs font-semibold">
                    {l.title}
                  </div>
                  <div className="truncate text-[10px] text-muted-foreground">
                    {l.subtitle}
                  </div>
                </div>
              </div>
            </Link>
          ))}
          {!similars.length && (
            <div className="text-sm text-muted-foreground">
              No similar listings yet.
            </div>
          )}
        </div>
      </div>
      {listing && (
        <CheckoutDialog
          open={openCheckout}
          onOpenChange={setOpenCheckout}
          listing={listing}
          similar={similars || []}
          startDate={selectedDate}
        />
      )}

      {/* Mobile calendar dialog */}
      <Dialog open={openCalendarDialog} onOpenChange={setOpenCalendarDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("booking.chooseDate")}</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center items-start py-4">
            <Calendar
              mode="single"
              selected={selectedDate}
              month={currentMonth}
              onMonthChange={setCurrentMonth}
              onSelect={(date) => {
                setSelectedDate(date);
                try {
                  if (listing) {
                    const payload = {
                      startDate: date ? date.toISOString() : null,
                    };
                    localStorage.setItem(
                      `listing_start_date_${listing.id}`,
                      JSON.stringify(payload),
                    );
                    sessionStorage.setItem(
                      `listing_start_date_${listing.id}`,
                      JSON.stringify(payload),
                    );
                  }
                } catch {}
                setOpenCalendarDialog(false);
              }}
              numberOfMonths={1}
              disabled={(date) => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                return date < today;
              }}
            />
          </div>
          <div className="flex items-center justify-center gap-2 pt-4 border-t">
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                const newMonth = new Date(currentMonth);
                newMonth.setMonth(newMonth.getMonth() - 1);
                setCurrentMonth(newMonth);
              }}
              className="shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                const newMonth = new Date(currentMonth);
                newMonth.setMonth(newMonth.getMonth() + 1);
                setCurrentMonth(newMonth);
              }}
              className="shrink-0"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {listing && (
        <ReportListingDialog
          open={openReportDialog}
          onOpenChange={setOpenReportDialog}
          listing={listing}
        />
      )}
    </div>
  );
}
