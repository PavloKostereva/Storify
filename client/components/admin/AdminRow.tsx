import * as React from "react";
import { useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { geocodeAddress } from "@/lib/geocode";
import { formatCurrency } from "@/lib/currency";
import ListingPhotoUploader from "@/components/ui/ListingPhotoUploader";
import { useQueryClient } from "@tanstack/react-query";
import { fetchApi } from "@/hooks/useAdminData";
import SecureImage from "@/components/ui/SecureImage";
import { FeaturesSelector } from "@/components/ui/FeaturesSelector";
import ListingDetailsDialog from "./ListingDetailsDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertTriangle, Trash2, Loader2 } from "lucide-react";

type Row = {
  id: string;
  title?: string;
  subtitle?: string;
  priceperday?: number;
  pricePerDay?: number;
  image?: string;
  sqm?: number;
  address?: string;
  features?: string | null;
  created_at?: string | number | Date;
  owner_email?: string;
  ownerEmail?: string;
  [key: string]: unknown;
};

interface AdminRowProps {
  row: Row;
  token: string;
  onChanged: () => void;
  canModify: boolean;
  onShowChat: (listingId: string) => void;
  onContactOwner?: (email: string) => void;
}

export default function AdminRow({
  row,
  token,
  onChanged,
  canModify,
  onShowChat,
  onContactOwner,
}: AdminRowProps) {
  const [editing, setEditing] = React.useState(false);
  const [title, setTitle] = React.useState(row.title || "");
  const [subtitle, setSubtitle] = React.useState(row.subtitle || "");
  const [price, setPrice] = React.useState(
    String(
      Math.round(Number(row.priceperday ?? row.pricePerDay ?? 0) * 30 * 100) /
        100,
    ),
  );
  const [sqm, setSqm] = React.useState(row.sqm != null ? String(row.sqm) : "");
  const [image, setImage] = React.useState<string>(row.image || "");
  const [imagePreview, setImagePreview] = React.useState<string | null>(
    row.image && /^https?:/i.test(row.image) ? row.image : null,
  );
  const [busy, setBusy] = React.useState(false);
  const [features, setFeatures] = React.useState<string>(row.features || "");
  const [address, setAddress] = React.useState<string>(row.address || "");
  const [expandedTitle, setExpandedTitle] = React.useState(false);
  const [expandedSubtitle, setExpandedSubtitle] = React.useState(false);
  const [expandedFeatures, setExpandedFeatures] = React.useState(false);
  const [expandedAddress, setExpandedAddress] = React.useState(false);
  const [showDetailsDialog, setShowDetailsDialog] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [photos, setPhotos] = React.useState<
    Array<{
      id: string;
      photo_url: string;
      caption?: string;
      is_primary: boolean;
      uploading?: boolean;
    }>
  >([]);
  const [photosLoading, setPhotosLoading] = React.useState(false);
  const queryClient = useQueryClient();

  // Load photos when entering edit mode
  React.useEffect(() => {
    if (editing && row.id) {
      setPhotosLoading(true);
      console.log(
        "📷 Loading photos for listing:",
        row.id,
        "row.photos:",
        (row as { photos?: unknown }).photos,
      );
      // Try to load from listing_photos API
      queryClient
        .fetchQuery<{
          ok?: boolean;
          photos?: Array<{
            id: string;
            photo_url?: string;
            url?: string;
            is_primary?: boolean;
            caption?: string;
          }>;
        }>({
          queryKey: ["listing-photos", row.id],
          queryFn: async () => {
            const response = await fetch(`/api/listing-photos/${row.id}`);
            if (!response.ok) {
              throw new Error(`Failed to load photos: ${response.status}`);
            }
            return await response.json();
          },
          staleTime: 30000,
          retry: 1,
        })
        .then((data) => {
          if (
            data.ok &&
            data.photos &&
            Array.isArray(data.photos) &&
            data.photos.length > 0
          ) {
            console.log("✅ Loaded photos from API:", data.photos.length);
            const photoItems = data.photos.map((photo) => ({
              id: photo.id || `temp-${Date.now()}-${Math.random()}`,
              photo_url: photo.photo_url || photo.url || "",
              is_primary: photo.is_primary || false,
              caption: photo.caption || "",
            }));
            setPhotos(photoItems);
            setPhotosLoading(false);
            return;
          }

          console.log("⚠️ No photos from API, trying row.photos field");
          // Fallback 1: Try to parse photos from row.photos field
          let photosArray: string[] = [];
          if ((row as { photos?: string | string[] }).photos) {
            const rowPhotos = (row as { photos?: string | string[] }).photos;
            if (typeof rowPhotos === "string") {
              try {
                const firstParse = JSON.parse(rowPhotos);
                if (typeof firstParse === "string") {
                  // Double JSON encoding
                  photosArray = JSON.parse(firstParse);
                } else if (Array.isArray(firstParse)) {
                  photosArray = firstParse;
                }
              } catch {
                // Try as single string (not JSON)
                photosArray = [rowPhotos];
              }
            } else if (Array.isArray(rowPhotos)) {
              photosArray = rowPhotos;
            }
          }

          if (photosArray && photosArray.length > 0) {
            console.log(
              "✅ Loaded photos from row.photos:",
              photosArray.length,
            );
            const photoItems = photosArray.map((url, index) => ({
              id: `temp-${row.id}-${index}-${Date.now()}`,
              photo_url: url,
              is_primary: index === 0,
              caption: "",
            }));
            setPhotos(photoItems);
            setPhotosLoading(false);
            return;
          }

          // Fallback 2: create photo item from row.image if exists
          if (row.image) {
            setPhotos([
              {
                id: `temp-${row.id}-${Date.now()}`,
                photo_url: row.image,
                is_primary: true,
              },
            ]);
          } else {
            setPhotos([]);
          }
          setPhotosLoading(false);
        })
        .catch(() => {
          // Fallback: Try to parse photos from row.photos field
          let photosArray: string[] = [];
          if ((row as { photos?: string | string[] }).photos) {
            const rowPhotos = (row as { photos?: string | string[] }).photos;
            if (typeof rowPhotos === "string") {
              try {
                const firstParse = JSON.parse(rowPhotos);
                if (typeof firstParse === "string") {
                  // Double JSON encoding
                  photosArray = JSON.parse(firstParse);
                } else if (Array.isArray(firstParse)) {
                  photosArray = firstParse;
                }
              } catch {
                // Try as single string (not JSON)
                photosArray = [rowPhotos];
              }
            } else if (Array.isArray(rowPhotos)) {
              photosArray = rowPhotos;
            }
          }

          if (photosArray && photosArray.length > 0) {
            const photoItems = photosArray.map((url, index) => ({
              id: `temp-${row.id}-${index}-${Date.now()}`,
              photo_url: url,
              is_primary: index === 0,
              caption: "",
            }));
            setPhotos(photoItems);
          } else if (row.image) {
            // Fallback: create photo item from row.image if exists
            setPhotos([
              {
                id: `temp-${row.id}-${Date.now()}`,
                photo_url: row.image,
                is_primary: true,
              },
            ]);
          } else {
            setPhotos([]);
          }
          setPhotosLoading(false);
        });
    } else if (!editing) {
      // Reset photos when exiting edit mode
      setPhotos([]);
      setPhotosLoading(false);
    }
  }, [editing, row.id, row.image, row, queryClient]);

  const TruncatedText = ({
    text,
    maxLength,
    expanded,
    onToggle,
    className = "",
  }: {
    text: string | null | undefined;
    maxLength: number;
    expanded: boolean;
    onToggle: () => void;
    className?: string;
  }) => {
    if (!text || text === "-") return <div className={className}>-</div>;
    const shouldTruncate = text.length > maxLength;
    const displayText =
      expanded || !shouldTruncate ? text : text.slice(0, maxLength) + "...";

    return (
      <div className={className}>
        <span>{displayText}</span>
        {shouldTruncate && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            className="ml-1 text-primary hover:underline text-xs"
          >
            {expanded ? "less" : "more"}
          </button>
        )}
      </div>
    );
  };

  const save = useCallback(async () => {
    setBusy(true);
    try {
      interface UpdateBody {
        title: string;
        subtitle: string;
        image?: string;
        priceperday?: number;
        sqm?: number | null;
        features?: string | null;
        address?: string | null;
        latitude?: number | null;
        longitude?: number | null;
      }
      const body: UpdateBody = { title, subtitle };
      // Update image with primary photo from photos array
      const primaryPhoto = photos.find((p) => p.is_primary);
      if (primaryPhoto) {
        body.image = primaryPhoto.photo_url;
      } else if (photos.length > 0) {
        // If no primary, use first photo
        body.image = photos[0].photo_url;
      } else if (image != null) {
        body.image = image;
      }
      if (price)
        body.priceperday = Math.round((Number(price) / 30) * 100) / 100;
      if (sqm === "") body.sqm = null;
      else body.sqm = Number(sqm);
      body.features = features || null;
      if ((address || "") !== (row.address || "")) {
        body.address = address || null;
        try {
          if (address) {
            const g = await geocodeAddress(address);
            if (g && g.latitude && g.longitude) {
              body.latitude = g.latitude;
              body.longitude = g.longitude;
            }
          } else {
            body.latitude = null;
            body.longitude = null;
          }
        } catch {}
      }
      const resp = await fetchApi(
        `/api/admin/listings/${encodeURIComponent(row.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-admin-token": token,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        },
      );
      const js = await resp.json();
      if (!resp.ok || js.ok === false)
        throw new Error(js?.error || resp.statusText);
      toast.success("Saved");
      setEditing(false);
      onChanged();
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
    } finally {
      setBusy(false);
    }
  }, [
    title,
    subtitle,
    image,
    photos,
    price,
    sqm,
    features,
    address,
    row,
    token,
    onChanged,
  ]);

  const handleDeleteClick = () => {
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    setDeleteDialogOpen(false);
    setBusy(true);
    try {
      const resp = await fetchApi(
        `/api/admin/listings/${encodeURIComponent(row.id)}`,
        {
          method: "DELETE",
          headers: { "x-admin-token": token, Authorization: `Bearer ${token}` },
        },
      );
      interface DeleteResponse {
        ok?: boolean;
        error?: string;
      }
      let js: DeleteResponse | null = null;
      try {
        const text = await resp.text();
        js = text ? JSON.parse(text) : null;
      } catch {}
      if (!resp.ok || (js && js.ok === false))
        throw new Error((js && js.error) || resp.statusText || "Delete failed");
      toast.success("Deleted");
      onChanged();
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <tr className="border-t">
        <td className="px-2 py-2 w-[280px]">
          {editing ? (
            <div className="space-y-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-w-[200px] max-w-[280px] text-xs"
              />
              <Input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Subtitle"
                className="w-full min-w-[200px] max-w-[280px] text-xs"
              />
              <div className="pt-2">
                <Label className="text-xs">Photos</Label>
                {photosLoading ? (
                  <div className="text-xs text-muted-foreground py-2">
                    Loading photos...
                  </div>
                ) : (
                  <div className="w-full max-w-[600px]">
                    <ListingPhotoUploader
                      listingId={row.id}
                      value={photos}
                      hidePrimaryControls={true}
                      onChange={(newPhotos) => {
                        setPhotos(newPhotos);
                        // Update image field with primary photo URL
                        const primaryPhoto = newPhotos.find(
                          (p) => p.is_primary,
                        );
                        if (primaryPhoto) {
                          setImage(primaryPhoto.photo_url);
                          setImagePreview(
                            primaryPhoto.photo_url.startsWith("http")
                              ? primaryPhoto.photo_url
                              : null,
                          );
                        } else if (newPhotos.length > 0) {
                          // If no primary, use first photo
                          setImage(newPhotos[0].photo_url);
                          setImagePreview(
                            newPhotos[0].photo_url.startsWith("http")
                              ? newPhotos[0].photo_url
                              : null,
                          );
                        } else {
                          setImage("");
                          setImagePreview(null);
                        }
                      }}
                      maxPhotos={10}
                      className="w-full"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowDetailsDialog(true);
                }}
                className="flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
              >
                <SecureImage
                  src={row.image}
                  alt=""
                  className="h-8 w-12 rounded object-cover"
                />
              </button>
              <div className="min-w-0 flex-1">
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowDetailsDialog(true);
                  }}
                  className="w-full text-left cursor-pointer hover:underline"
                >
                  <TruncatedText
                    text={row.title}
                    maxLength={50}
                    expanded={expandedTitle}
                    onToggle={() => setExpandedTitle(!expandedTitle)}
                    className="font-medium text-xs break-words"
                  />
                </div>
                <TruncatedText
                  text={row.subtitle}
                  maxLength={50}
                  expanded={expandedSubtitle}
                  onToggle={() => setExpandedSubtitle(!expandedSubtitle)}
                  className="text-xs text-muted-foreground break-words"
                />
              </div>
            </div>
          )}
        </td>
        <td className="px-2 py-2 w-[100px]">
          {editing ? (
            <Input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              type="number"
              className="w-full min-w-[80px] max-w-[120px] text-xs"
            />
          ) : (
            <div className="text-xs">
              {formatCurrency(
                Number((row.priceperday ?? row.pricePerDay) || 0) * 30,
              )}
            </div>
          )}
        </td>
        <td className="px-2 py-2 w-[60px]">
          {editing ? (
            <Input
              value={sqm}
              onChange={(e) => setSqm(e.target.value)}
              type="number"
              min="0"
              step="0.1"
              className="w-full min-w-[50px] max-w-[80px] text-xs"
            />
          ) : (
            <div className="text-xs">{row.sqm ?? "-"}</div>
          )}
        </td>
        <td className="px-2 py-2 w-[250px] min-w-[250px]">
          {editing ? (
            <div className="w-full">
              <FeaturesSelector
                value={features}
                onChange={setFeatures}
                label=""
                className="w-full"
              />
            </div>
          ) : (
            <TruncatedText
              text={row.features}
              maxLength={80}
              expanded={expandedFeatures}
              onToggle={() => setExpandedFeatures(!expandedFeatures)}
              className="text-xs text-muted-foreground break-words"
            />
          )}
        </td>
        <td className="px-2 py-2 w-[180px]">
          {editing ? (
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="123 Main St, City"
              className="w-full min-w-[140px] max-w-[220px] text-xs"
            />
          ) : (
            <TruncatedText
              text={row.address}
              maxLength={50}
              expanded={expandedAddress}
              onToggle={() => setExpandedAddress(!expandedAddress)}
              className="text-xs break-words"
            />
          )}
        </td>
        <td className="px-2 py-2 w-[100px] text-xs text-muted-foreground">
          {row.created_at ? new Date(row.created_at).toLocaleDateString() : ""}
        </td>
        <td className="px-2 py-2 w-[70px]">
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              // Try multiple field name variations
              const ownerEmail =
                (row as { owner_email?: string; ownerEmail?: string })
                  ?.owner_email ||
                (row as { owner_email?: string; ownerEmail?: string })
                  ?.ownerEmail ||
                ((row as Record<string, unknown>).owner_email as
                  | string
                  | undefined) ||
                ((row as Record<string, unknown>).ownerEmail as
                  | string
                  | undefined);

              console.log("🔍 Chat button clicked for listing:", row.id, {
                owner_email: (row as { owner_email?: string })?.owner_email,
                ownerEmail: (row as { ownerEmail?: string })?.ownerEmail,
                allKeys: Object.keys(row),
              });

              if (ownerEmail && onContactOwner) {
                // Use onContactOwner if email is available
                onContactOwner(ownerEmail);
              } else {
                // Fallback to onShowChat (which will try to fetch email)
                onShowChat(row.id);
              }
            }}
            className="w-full text-xs px-2"
            type="button"
          >
            Chat
          </Button>
        </td>
        <td className="px-2 py-2 w-[140px]">
          {editing ? (
            <div className="flex gap-1 flex-nowrap">
              <Button
                size="sm"
                onClick={save}
                disabled={busy || !canModify}
                className="flex-1 text-xs px-2 min-w-[50px]"
              >
                Save
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditing(false)}
                disabled={busy}
                className="flex-1 text-xs px-2 min-w-[50px]"
              >
                Cancel
              </Button>
            </div>
          ) : (
            <div className="flex gap-1 flex-nowrap">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditing(true)}
                disabled={!canModify}
                className="flex-1 text-xs px-2 min-w-[50px]"
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={handleDeleteClick}
                disabled={busy || !canModify}
                className="flex-1 text-xs px-2 min-w-[50px]"
              >
                Del
              </Button>
            </div>
          )}
        </td>
      </tr>
      {showDetailsDialog && (
        <ListingDetailsDialog
          listing={row}
          open={showDetailsDialog}
          onOpenChange={setShowDetailsDialog}
          token={token}
          onContactOwner={onContactOwner}
        />
      )}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Confirm Deletion
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3 pt-2">
              <p>
                Are you sure you want to permanently delete this listing? This
                action cannot be undone.
              </p>
              <div className="rounded-md border bg-muted p-3 space-y-2 text-sm">
                {row.title && (
                  <div>
                    <span className="font-medium">Title:</span>{" "}
                    <span className="text-foreground">{row.title}</span>
                  </div>
                )}
                {row.subtitle && (
                  <div>
                    <span className="font-medium">Subtitle:</span>{" "}
                    <span className="text-foreground">{row.subtitle}</span>
                  </div>
                )}
                {row.address && (
                  <div>
                    <span className="font-medium">Address:</span>{" "}
                    <span className="text-foreground">{row.address}</span>
                  </div>
                )}
                {row.priceperday && (
                  <div>
                    <span className="font-medium">Price:</span>{" "}
                    <span className="text-foreground">
                      {formatCurrency(Number(row.priceperday) * 30)}/month
                    </span>
                  </div>
                )}
                <div>
                  <span className="font-medium">Listing ID:</span>{" "}
                  <span className="font-mono text-xs text-foreground">
                    {row.id}
                  </span>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Listing
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
