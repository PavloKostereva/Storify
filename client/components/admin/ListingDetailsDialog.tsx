import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/currency";
import SecureImage from "@/components/ui/SecureImage";
import { Badge } from "@/components/ui/badge";
import {
  Eye,
  MapPin,
  User,
  Calendar,
  Euro,
  Ruler,
  FileText,
  ChevronRight,
  Image as ImageIcon,
  Download,
} from "lucide-react";
import { fetchApi } from "@/hooks/useAdminData";

interface Listing {
  id: string;
  title?: string;
  subtitle?: string;
  priceperday?: number;
  pricePerDay?: number;
  image?: string;
  photos?: string | string[];
  status?: string;
  was_approved_before?: boolean;
  owner_email?: string;
  owner_id?: string;
  ownerEmail?: string;
  ownerId?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  sqm?: number;
  [key: string]: unknown;
}

interface Photo {
  id?: string;
  photo_url?: string;
  url?: string;
  is_primary?: boolean;
}

interface ListingDetailsDialogProps {
  listing: Listing;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  onContactOwner?: (email: string) => void;
}

export default function ListingDetailsDialog({
  listing,
  open,
  onOpenChange,
  token,
  onContactOwner,
}: ListingDetailsDialogProps) {
  const [loading, setLoading] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [fullListingData, setFullListingData] = useState<Listing | null>(null);
  const [ownerListings, setOwnerListings] = useState<Listing[]>([]);
  const [loadingOwnerListings, setLoadingOwnerListings] = useState(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(
    null,
  );

  // Fetch full listing details and photos when dialog opens or when listing changes
  useEffect(() => {
    const currentListing = fullListingData || listing;
    if (open && currentListing?.id) {
      setLoading(true);
      Promise.all([
        // Fetch full listing details - use listing detail endpoint which should include all fields
        fetchApi(`/api/listings/${encodeURIComponent(currentListing.id)}`)
          .then((res) => res.json())
          .catch(() => ({ ok: false })),
        // Fetch listing photos
        fetchApi(`/api/listing-photos/${encodeURIComponent(currentListing.id)}`)
          .then((res) => res.json())
          .catch(() => ({ ok: false, photos: [] })),
      ])
        .then(([listingRes, photosRes]) => {
          if (listingRes.ok && listingRes.listing) {
            const mergedData = {
              ...listingRes.listing,
              ...currentListing, // Override with admin data if available
              owner_email:
                currentListing?.owner_email ||
                listingRes.listing.owner_email ||
                listingRes.listing.ownerEmail ||
                undefined,
              owner_id:
                currentListing?.owner_id ||
                listingRes.listing.owner_id ||
                listingRes.listing.ownerId ||
                undefined,
            };

            setFullListingData(mergedData);
          } else {
            setFullListingData(currentListing);
          }
          if (
            photosRes.ok &&
            photosRes.photos &&
            Array.isArray(photosRes.photos) &&
            photosRes.photos.length > 0
          ) {
            setPhotos(photosRes.photos || []);
          } else {
            // Fallback: parse photos from listing.photos field or fullListingData
            try {
              const listingPhotos = fullListingData?.photos || listing.photos;
              if (listingPhotos) {
                let parsedPhotos: string[] = [];
                if (typeof listingPhotos === "string") {
                  try {
                    parsedPhotos = JSON.parse(listingPhotos);
                  } catch {
                    try {
                      const firstParse = JSON.parse(listingPhotos);
                      if (typeof firstParse === "string") {
                        parsedPhotos = JSON.parse(firstParse);
                      } else {
                        parsedPhotos = Array.isArray(firstParse)
                          ? firstParse
                          : [];
                      }
                    } catch {
                      parsedPhotos = [];
                    }
                  }
                } else if (Array.isArray(listingPhotos)) {
                  parsedPhotos = listingPhotos;
                }
                if (parsedPhotos.length > 0) {
                  setPhotos(
                    parsedPhotos.map((url: string, idx: number) => ({
                      id: `photo-${idx}`,
                      photo_url: url,
                      url: url,
                      is_primary: idx === 0,
                    })),
                  );
                } else if (fullListingData?.image || listing.image) {
                  setPhotos([
                    {
                      id: "photo-0",
                      photo_url: fullListingData?.image || listing.image,
                      url: fullListingData?.image || listing.image,
                      is_primary: true,
                    },
                  ]);
                } else {
                  setPhotos([]);
                }
              } else if (fullListingData?.image || listing.image) {
                setPhotos([
                  {
                    id: "photo-0",
                    photo_url: fullListingData?.image || listing.image,
                    url: fullListingData?.image || listing.image,
                    is_primary: true,
                  },
                ]);
              } else {
                setPhotos([]);
              }
            } catch (e) {
              console.error("Failed to parse photos:", e);
              // If parsing fails, try to use main image
              if (fullListingData?.image || listing.image) {
                setPhotos([
                  {
                    id: "photo-0",
                    photo_url: fullListingData?.image || listing.image,
                    url: fullListingData?.image || listing.image,
                    is_primary: true,
                  },
                ]);
              } else {
                setPhotos([]);
              }
            }
          }
        })
        .finally(() => {
          setLoading(false);
        });
    } else if (!open) {
      setFullListingData(null);
      setPhotos([]);
      setOwnerListings([]);
    }
  }, [open, listing?.id]);

  useEffect(() => {
    const currentListingData = fullListingData || listing;
    if (
      open &&
      currentListingData &&
      (currentListingData.owner_email || currentListingData.owner_id) &&
      token
    ) {
      setLoadingOwnerListings(true);
      const ownerEmail = currentListingData.owner_email;
      const ownerId = currentListingData.owner_id;

      const queryParams = new URLSearchParams();
      queryParams.append("limit", "50"); // Increase limit to get all owner's listings
      if (ownerEmail) {
        queryParams.append("owner_email", ownerEmail.toLowerCase().trim());
      }
      if (ownerId) {
        queryParams.append("owner_id", ownerId.trim());
      }

      fetchApi(`/api/admin/listings?${queryParams.toString()}`, {
        headers: {
          "x-admin-token": token,
          Authorization: `Bearer ${token}`,
        },
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.ok && data.rows) {
            const currentListingId = currentListingData?.id;
            const otherListings = (data.rows as Listing[]).filter(
              (r: Listing) => {
                if (r.id === currentListingId) {
                  return false;
                }

                // Double-check owner match (case-insensitive for email)
                if (ownerEmail) {
                  const listingEmail = (r.owner_email || "")
                    .toLowerCase()
                    .trim();
                  const expectedEmail = ownerEmail.toLowerCase().trim();
                  if (listingEmail !== expectedEmail) {
                    console.warn("Listing owner_email mismatch:", {
                      listingId: r.id,
                      listingTitle: r.title,
                      expected: expectedEmail,
                      actual: listingEmail,
                    });
                    return false;
                  }
                }

                if (ownerId) {
                  const listingId = (r.owner_id || "").trim();
                  const expectedId = ownerId.trim();
                  if (listingId !== expectedId) {
                    console.warn("Listing owner_id mismatch:", {
                      listingId: r.id,
                      listingTitle: r.title,
                      expected: expectedId,
                      actual: listingId,
                    });
                    return false;
                  }
                }

                return true;
              },
            );

            setOwnerListings(otherListings || []);
          } else {
            console.warn("Owner listings response not ok:", data);
            setOwnerListings([]);
          }
        })
        .catch((e) => {
          console.error("Failed to fetch owner listings:", e);
          setOwnerListings([]);
        })
        .finally(() => {
          setLoadingOwnerListings(false);
        });
    } else if (!open) {
      setOwnerListings([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    fullListingData?.owner_email,
    fullListingData?.owner_id,
    fullListingData?.id,
    listing?.owner_email,
    listing?.owner_id,
    listing?.id,
    token,
  ]);

  const displayData = fullListingData || listing;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {displayData?.title || "Listing Details"}
            </DialogTitle>
            <DialogDescription>
              {displayData?.subtitle || "View full listing information"}
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="py-8 text-center text-muted-foreground">
              Loading listing details...
            </div>
          ) : (
            <div className="space-y-6">
              {/* Status Badge */}
              {displayData?.status && (
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      displayData.status === "approved"
                        ? "default"
                        : displayData.status === "rejected"
                          ? "destructive"
                          : "outline"
                    }
                    className={
                      displayData.status === "pending"
                        ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800"
                        : ""
                    }
                  >
                    Status: {displayData.status}
                  </Badge>
                  {displayData?.was_approved_before && (
                    <Badge variant="outline" className="text-xs">
                      Previously Approved
                    </Badge>
                  )}
                </div>
              )}

              {/* Photos Gallery */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Eye className="h-4 w-4" />
                  Photos (
                  {photos.length > 0 ? photos.length : "No photos available"})
                </h3>
                {photos.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {photos.map((photo: Photo, idx: number) => {
                      const photoUrl =
                        typeof photo === "string"
                          ? photo
                          : photo.photo_url || photo.url || "";
                      const handleDownload = (e: React.MouseEvent) => {
                        e.stopPropagation();
                        if (photoUrl) {
                          const link = document.createElement("a");
                          link.href = photoUrl;
                          link.download = `photo-${idx + 1}.jpg`;
                          link.target = "_blank";
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                        }
                      };

                      return (
                        <div
                          key={photo.id || idx}
                          className="relative aspect-square rounded-lg overflow-hidden border cursor-pointer hover:opacity-80 transition-opacity group"
                          onClick={() => setSelectedPhotoIndex(idx)}
                          title="Click to view full size"
                        >
                          <SecureImage
                            src={photoUrl}
                            alt={`Photo ${idx + 1} of ${photos.length}`}
                            className="w-full h-full object-cover"
                          />
                          {photo.is_primary && (
                            <div className="absolute top-1 left-1">
                              <Badge variant="secondary" className="text-xs">
                                Primary
                              </Badge>
                            </div>
                          )}
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                            <Eye className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                          <button
                            onClick={handleDownload}
                            className="absolute bottom-2 right-2 p-2 bg-black/70 hover:bg-black/90 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Download photo"
                          >
                            <Download className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground py-4 border rounded-lg text-center">
                    No photos available for this listing
                    {displayData?.image && (
                      <div className="mt-2">
                        <div className="text-xs mb-2">Using main image:</div>
                        <div className="relative aspect-video rounded-lg overflow-hidden border max-w-md mx-auto">
                          <SecureImage
                            src={displayData.image}
                            alt="Main listing image"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Main Information Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Price */}
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <Euro className="h-4 w-4" />
                    Monthly Price
                  </div>
                  <div className="text-lg font-semibold">
                    {formatCurrency(
                      Number(
                        (displayData?.priceperday ??
                          displayData?.pricePerDay ??
                          0) * 30,
                      ),
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatCurrency(
                      Number(
                        displayData?.priceperday ??
                          displayData?.pricePerDay ??
                          0,
                      ),
                    )}{" "}
                    per day
                  </div>
                </div>

                {/* Size */}
                {displayData?.sqm && (
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                      <Ruler className="h-4 w-4" />
                      Size
                    </div>
                    <div className="text-lg font-semibold">
                      {displayData.sqm} m²
                    </div>
                  </div>
                )}

                {/* Address */}
                {displayData?.address && (
                  <div className="space-y-1 md:col-span-2">
                    <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                      <MapPin className="h-4 w-4" />
                      Address
                    </div>
                    <div className="text-sm">{displayData.address}</div>
                    {(displayData?.latitude || displayData?.longitude) && (
                      <div className="text-xs text-muted-foreground">
                        Coordinates: {displayData.latitude?.toFixed(6)},{" "}
                        {displayData.longitude?.toFixed(6)}
                      </div>
                    )}
                  </div>
                )}

                {/* Owner Information */}
                <div className="space-y-2 md:col-span-2 border rounded-lg p-3 bg-muted/30">
                  <div className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <User className="h-4 w-4" />
                    Owner Information
                  </div>
                  <div className="space-y-2 text-sm">
                    {displayData?.owner_email ? (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground min-w-[80px]">
                          Email:
                        </span>
                        <a
                          href={`mailto:${displayData.owner_email}`}
                          className="text-primary hover:underline font-medium"
                        >
                          {displayData.owner_email}
                        </a>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <span className="min-w-[80px]">Email:</span>
                        <span>Not available</span>
                      </div>
                    )}
                    {displayData?.owner_id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground min-w-[80px]">
                          User ID:
                        </span>
                        <span className="font-mono text-xs break-all">
                          {displayData.owner_id}
                        </span>
                      </div>
                    ) : displayData?.owner_email ? (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <span className="min-w-[80px]">User ID:</span>
                        <span className="text-xs italic">
                          Not set (listing created before user ID tracking)
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <span className="min-w-[80px]">User ID:</span>
                        <span>Not available</span>
                      </div>
                    )}
                    {displayData?.owner_email && (
                      <div className="pt-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (onContactOwner && displayData.owner_email) {
                              onContactOwner(displayData.owner_email);
                              onOpenChange(false);
                            } else {
                              window.location.href = `mailto:${displayData.owner_email}`;
                            }
                          }}
                          className="text-xs"
                        >
                          <User className="h-3 w-3 mr-1" />
                          Contact Owner
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Created Date */}
                {displayData?.created_at && (
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      Created
                    </div>
                    <div className="text-sm">
                      {displayData.created_at
                        ? new Date(
                            String(displayData.created_at),
                          ).toLocaleString()
                        : "-"}
                    </div>
                  </div>
                )}

                {/* Category */}
                {displayData?.category && (
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-muted-foreground">
                      Category
                    </div>
                    <div className="text-sm capitalize">
                      {String(displayData.category || displayData.type || "-")}
                    </div>
                  </div>
                )}
              </div>

              {/* Features */}
              {displayData?.features && (
                <div className="space-y-2">
                  <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    Features
                  </div>
                  <div className="text-sm whitespace-pre-wrap">
                    {String(displayData.features || "")}
                  </div>
                </div>
              )}

              {/* About this space */}
              {displayData?.description && (
                <div className="space-y-2">
                  <div className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    About this space
                  </div>
                  <div className="text-sm whitespace-pre-wrap prose prose-invert max-w-none">
                    {String(displayData.description || "")}
                  </div>
                </div>
              )}

              {/* Additional Details */}
              <div className="pt-4 border-t space-y-2">
                <h4 className="text-sm font-semibold">
                  Additional Information
                </h4>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Rating: </span>
                    <span>
                      {displayData?.rating ? String(displayData.rating) : "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Reviews: </span>
                    <span>
                      {displayData?.reviews ? String(displayData.reviews) : 0}
                    </span>
                  </div>
                  {displayData?.badge && (
                    <div>
                      <span className="text-muted-foreground">Badge: </span>
                      <span>{String(displayData.badge)}</span>
                    </div>
                  )}
                  {displayData?.id && (
                    <div>
                      <span className="text-muted-foreground">
                        Listing ID:{" "}
                      </span>
                      <span className="text-xs font-mono">
                        {displayData.id}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Map Link */}
              {displayData?.latitude && displayData?.longitude && (
                <div className="pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      window.open(
                        `https://www.google.com/maps?q=${displayData.latitude},${displayData.longitude}`,
                        "_blank",
                      );
                    }}
                    className="w-full"
                  >
                    <MapPin className="h-4 w-4 mr-2" />
                    Open in Google Maps
                  </Button>
                </div>
              )}

              {/* Owner's Other Listings */}
              {(displayData?.owner_email || displayData?.owner_id) && (
                <div className="pt-4 border-t space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-base font-semibold flex items-center gap-2">
                      <User className="h-4 w-4 text-primary" />
                      Owner&apos;s Other Listings
                      {ownerListings.length > 0 && (
                        <Badge
                          variant="secondary"
                          className="text-xs font-medium"
                        >
                          {ownerListings.length}
                        </Badge>
                      )}
                    </h4>
                  </div>
                  {loadingOwnerListings ? (
                    <div className="py-8 text-center">
                      <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        Loading owner&apos;s listings...
                      </div>
                    </div>
                  ) : ownerListings.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 max-h-[400px] overflow-y-auto pr-2 -mr-2">
                      {ownerListings.map((otherListing: Listing) => (
                        <div
                          key={otherListing.id}
                          className="group relative border rounded-lg bg-card hover:border-primary/50 hover:shadow-md transition-all duration-200 cursor-pointer overflow-hidden"
                          onClick={async () => {
                            // Load the clicked listing's details
                            setLoading(true);

                            try {
                              // Fetch details and photos for the clicked listing
                              const [listingRes, photosRes] = await Promise.all(
                                [
                                  fetchApi(
                                    `/api/listings/${encodeURIComponent(otherListing.id)}`,
                                  )
                                    .then((res) => res.json())
                                    .catch(() => ({ ok: false })),
                                  fetchApi(
                                    `/api/listing-photos/${encodeURIComponent(otherListing.id)}`,
                                  )
                                    .then((res) => res.json())
                                    .catch(() => ({ ok: false, photos: [] })),
                                ],
                              );

                              if (listingRes.ok && listingRes.listing) {
                                const mergedData = {
                                  ...listingRes.listing,
                                  ...otherListing,
                                  owner_email:
                                    otherListing?.owner_email ||
                                    listingRes.listing.owner_email ||
                                    listingRes.listing.ownerEmail ||
                                    undefined,
                                  owner_id:
                                    otherListing?.owner_id ||
                                    listingRes.listing.owner_id ||
                                    listingRes.listing.ownerId ||
                                    undefined,
                                };
                                setFullListingData(mergedData);
                              } else {
                                setFullListingData(otherListing);
                              }

                              if (
                                photosRes.ok &&
                                photosRes.photos &&
                                Array.isArray(photosRes.photos) &&
                                photosRes.photos.length > 0
                              ) {
                                setPhotos(photosRes.photos || []);
                              } else {
                                // Fallback to photos from listing
                                try {
                                  const listingPhotos = otherListing.photos;
                                  if (listingPhotos) {
                                    let parsedPhotos: string[] = [];
                                    if (typeof listingPhotos === "string") {
                                      try {
                                        parsedPhotos =
                                          JSON.parse(listingPhotos);
                                      } catch {
                                        try {
                                          const firstParse =
                                            JSON.parse(listingPhotos);
                                          parsedPhotos = Array.isArray(
                                            firstParse,
                                          )
                                            ? firstParse
                                            : [];
                                        } catch {
                                          parsedPhotos = [];
                                        }
                                      }
                                    } else if (Array.isArray(listingPhotos)) {
                                      parsedPhotos = listingPhotos;
                                    }
                                    if (parsedPhotos.length > 0) {
                                      setPhotos(
                                        parsedPhotos.map(
                                          (url: string, idx: number) => ({
                                            id: `photo-${idx}`,
                                            photo_url: url,
                                            url: url,
                                            is_primary: idx === 0,
                                          }),
                                        ),
                                      );
                                    } else if (otherListing.image) {
                                      setPhotos([
                                        {
                                          id: "photo-0",
                                          photo_url: otherListing.image,
                                          url: otherListing.image,
                                          is_primary: true,
                                        },
                                      ]);
                                    } else {
                                      setPhotos([]);
                                    }
                                  } else if (otherListing.image) {
                                    setPhotos([
                                      {
                                        id: "photo-0",
                                        photo_url: otherListing.image,
                                        url: otherListing.image,
                                        is_primary: true,
                                      },
                                    ]);
                                  } else {
                                    setPhotos([]);
                                  }
                                } catch (e) {
                                  console.error("Failed to parse photos:", e);
                                  setPhotos([]);
                                }
                              }
                            } catch (e) {
                              console.error("Failed to load listing:", e);
                              setFullListingData(otherListing);
                            } finally {
                              setLoading(false);
                            }

                            // Scroll to top of dialog
                            const dialogContent =
                              document.querySelector('[role="dialog"]');
                            if (dialogContent) {
                              dialogContent.scrollTop = 0;
                            }
                          }}
                        >
                          <div className="flex items-start gap-4 p-4">
                            {/* Image */}
                            <div className="relative flex-shrink-0">
                              {otherListing.image ? (
                                <SecureImage
                                  src={otherListing.image}
                                  alt={otherListing.title || "Listing"}
                                  className="h-20 w-24 sm:h-24 sm:w-28 rounded-md object-cover border bg-muted"
                                />
                              ) : (
                                <div className="h-20 w-24 sm:h-24 sm:w-28 rounded-md border bg-muted flex items-center justify-center">
                                  <ImageIcon className="h-6 w-6 text-muted-foreground" />
                                </div>
                              )}
                              {/* Status badge on image */}
                              {otherListing.status && (
                                <div className="absolute -top-1 -right-1">
                                  <Badge
                                    variant={
                                      otherListing.status === "approved"
                                        ? "default"
                                        : otherListing.status === "rejected"
                                          ? "destructive"
                                          : "outline"
                                    }
                                    className={`text-[10px] px-1.5 py-0 ${
                                      otherListing.status === "pending"
                                        ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800"
                                        : ""
                                    }`}
                                  >
                                    {otherListing.status === "approved"
                                      ? "Approved"
                                      : otherListing.status === "rejected"
                                        ? "Rejected"
                                        : "Pending"}
                                  </Badge>
                                </div>
                              )}
                            </div>

                            {/* Content */}
                            <div className="flex-1 min-w-0 space-y-2">
                              {/* Title and Subtitle */}
                              <div className="space-y-1">
                                <div className="font-semibold text-sm leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                                  {otherListing.title || "Untitled Listing"}
                                </div>
                                {otherListing.subtitle && (
                                  <div className="text-xs text-muted-foreground line-clamp-1">
                                    {otherListing.subtitle}
                                  </div>
                                )}
                              </div>

                              {/* Details Grid */}
                              <div className="flex flex-wrap items-center gap-3 text-xs">
                                {/* Price */}
                                <div className="flex items-center gap-1">
                                  <Euro className="h-3 w-3 text-muted-foreground" />
                                  <span className="font-semibold text-foreground">
                                    {formatCurrency(
                                      Number(
                                        (otherListing.priceperday ??
                                          otherListing.pricePerDay ??
                                          0) * 30,
                                      ),
                                    )}
                                  </span>
                                  <span className="text-muted-foreground">
                                    /month
                                  </span>
                                </div>

                                {/* Size */}
                                {otherListing.sqm && (
                                  <div className="flex items-center gap-1">
                                    <Ruler className="h-3 w-3 text-muted-foreground" />
                                    <span className="text-muted-foreground">
                                      {otherListing.sqm} m²
                                    </span>
                                  </div>
                                )}

                                {/* Address */}
                                {otherListing.address && (
                                  <div className="flex items-center gap-1 text-muted-foreground">
                                    <MapPin className="h-3 w-3" />
                                    <span className="truncate max-w-[200px]">
                                      {otherListing.address}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Additional info */}
                              {(otherListing.rating ||
                                otherListing.reviews) && (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  {otherListing.rating && (
                                    <span>
                                      ⭐{" "}
                                      {Number(otherListing.rating).toFixed(1)}
                                    </span>
                                  )}
                                  {otherListing.reviews && (
                                    <span>
                                      ({String(otherListing.reviews)} reviews)
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Arrow indicator */}
                            <div className="flex-shrink-0 self-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-8 text-center border-2 border-dashed rounded-lg">
                      <User className="h-8 w-8 text-muted-foreground/50 mx-auto mb-2" />
                      <p className="text-sm font-medium text-foreground mb-1">
                        No other listings
                      </p>
                      <p className="text-xs text-muted-foreground">
                        This owner doesn&apos;t have any other listings
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Image Preview Modal */}
      <Dialog
        open={selectedPhotoIndex !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedPhotoIndex(null);
        }}
      >
        <DialogContent
          className="max-w-5xl max-h-[95vh] p-0 bg-black/95 border-none [&>button]:bg-black/70 [&>button]:text-white [&>button]:hover:bg-black/90 [&>button]:border [&>button]:border-white/30 [&>button]:shadow-lg"
          hideCloseButton={false}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>
              Photo {selectedPhotoIndex !== null ? selectedPhotoIndex + 1 : 0}{" "}
              of {photos.length}
            </DialogTitle>
            <DialogDescription>
              Viewing photo from listing gallery
            </DialogDescription>
          </DialogHeader>
          {selectedPhotoIndex !== null && photos[selectedPhotoIndex] && (
            <div className="relative">
              <SecureImage
                src={
                  typeof photos[selectedPhotoIndex] === "string"
                    ? photos[selectedPhotoIndex]
                    : photos[selectedPhotoIndex].photo_url ||
                      photos[selectedPhotoIndex].url ||
                      ""
                }
                alt={`Photo ${selectedPhotoIndex + 1} of ${photos.length}`}
                className="w-full h-auto max-h-[90vh] object-contain"
              />
              {photos.length > 1 && (
                <>
                  <Button
                    variant="secondary"
                    size="icon"
                    className="absolute left-4 top-1/2 -translate-y-1/2 bg-black/70 hover:bg-black/90 text-white border-white/30"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPhotoIndex(
                        selectedPhotoIndex === 0
                          ? photos.length - 1
                          : selectedPhotoIndex - 1,
                      );
                    }}
                  >
                    <ChevronRight className="h-5 w-5 rotate-180" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    className="absolute right-4 top-1/2 -translate-y-1/2 bg-black/70 hover:bg-black/90 text-white border-white/30"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPhotoIndex(
                        (selectedPhotoIndex + 1) % photos.length,
                      );
                    }}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </>
              )}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/70 text-white px-3 py-1 rounded text-sm">
                {selectedPhotoIndex + 1} / {photos.length}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
