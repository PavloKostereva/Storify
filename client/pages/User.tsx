import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type FormEvent,
} from "react";
import { Input } from "@/components/ui/input";
import { geocodeAddress } from "@/lib/geocode";
import { generateUUID } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useListings } from "@/stores/useListingsStore";
import { toast } from "sonner";
import { Trash2, Edit2, CheckCircle2, Package } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import ListingPhotoUploader from "@/components/ui/ListingPhotoUploader";
import SecureImage from "@/components/ui/SecureImage";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { useTranslation } from "react-i18next";
import { CoordinateMapPicker } from "@/components/ui/CoordinateMapPicker";
import { detectCurrency, detectCurrencyFromCoordinates } from "@/lib/currency";
import { FeaturesSelector } from "@/components/ui/FeaturesSelector";
import { Badge } from "@/components/ui/badge";
import { getSupabase } from "@/lib/supabase";
import { PhoneNumberReminder } from "@/components/profile/PhoneNumberReminder";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";
import type { AxiosError } from "axios";

const ALLOWED_EMAILS = ["markus.evardson@gmail.com", "dolinskiian25@gmail.com"];

export default function User() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const auth = useAuth();
  const {
    addListing,
    listings,
    deleteListing,
    updateListing,
    refreshListings,
  } = useListings();

  const userEmail = auth?.user?.email?.toLowerCase() || "";
  const canAddListings = useMemo(
    () => ALLOWED_EMAILS.some((email) => email.toLowerCase() === userEmail),
    [userEmail],
  );
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [monthlyPrice, setMonthlyPrice] = useState<string>("");
  const [sqm, setSqm] = useState<string>("");
  const [features, setFeatures] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [photos, setPhotos] = useState<
    Array<{
      id: string;
      photo_url: string;
      caption?: string;
      is_primary: boolean;
    }>
  >([]);

  const [geocoding, setGeocoding] = useState(false);
  const addressGeocodeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isManualCoordinateChangeRef = useRef(false);
  const [userPhone, setUserPhone] = useState<string>("");
  const [loadingPhone, setLoadingPhone] = useState(true);

  // Types for mutations
  interface ImportedListing {
    title?: string;
    subtitle?: string;
    address?: string;
    priceperday?: number;
    image?: string;
    sqm?: number;
    features?: string;
    description?: string;
    latitude?: number;
    longitude?: number;
    category?: string;
    [key: string]: unknown;
  }

  interface ImportResponse {
    ok?: boolean;
    error?: string;
    listings?: ImportedListing[];
    photos?: Array<{
      id?: string;
      photo_url?: string;
      url?: string;
      is_primary?: boolean;
      caption?: string;
    }>;
  }

  // Mutations
  const notifyMutation = useMutation<
    { ok: boolean },
    AxiosError,
    {
      userEmail: string;
      subject: string;
      message: string;
      meta: { listingId: string; action: string };
    }
  >({
    mutationFn: async (data) => {
      const response = await api.post("/notify", data);
      return response.data;
    },
    onError: () => {
      // Don't fail if email fails - silent error
    },
  });

  const importMutation = useMutation<
    ImportResponse,
    AxiosError,
    { data?: string; url?: string }
  >({
    mutationFn: async (data) => {
      if (data.url) {
        // GET request for URL import
        const response = await api.get(
          `/import-listings?url=${encodeURIComponent(data.url)}`,
        );
        return response.data;
      } else {
        // POST request for file import
        const response = await api.post("/import-listings", data);
        return response.data;
      }
    },
    onSuccess: (data) => {
      if (data && data.ok) {
        toast.success(t("user.importSuccessful"));
        refreshListings();
      } else {
        toast.error(data?.error || t("user.importFailed"));
      }
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            t("user.importFailed")
          : error.message || t("user.importFailed");
      toast.error(errorMessage);
    },
  });

  // Admin seeding UI state (for one-off migrate)
  const [seedServiceRole, _setSeedServiceRole] = useState("");
  const [seedAdminToken, _setSeedAdminToken] = useState("");
  const [, setSeeding] = useState(false);
  const [, setSeedResult] = useState<string | null>(null);

  const seedMigrationMutation = useMutation<
    { ok: boolean; migrated?: number; error?: string },
    AxiosError,
    { serviceRole: string; action: string; token: string }
  >({
    mutationFn: async ({ serviceRole, action, token }) => {
      const response = await api.post(
        "/admin/run",
        { serviceRole, action },
        {
          headers: { "x-admin-token": token },
        },
      );
      return response.data;
    },
    onSuccess: (data) => {
      if (data.ok) {
        setSeedResult(`Migrated ${data.migrated || 0} rows`);
        toast.success(t("user.migrationSuccessful"));
      } else {
        setSeedResult(data.error || t("user.migrationFailed"));
        toast.error(t("user.migrationFailed"));
      }
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            t("user.migrationError")
          : error.message || t("user.migrationError");
      setSeedResult(errorMessage);
      toast.error(t("user.migrationError"));
    },
  });

  useEffect(() => {
    return () => {
      if (addressGeocodeTimeoutRef.current) {
        clearTimeout(addressGeocodeTimeoutRef.current);
      }
    };
  }, []);
  const [latitude, setLatitude] = useState<string>("");
  const [longitude, setLongitude] = useState<string>("");
  const [address, setAddress] = useState<string>("");

  const currency = useMemo(() => {
    if (latitude && longitude) {
      const lat = parseFloat(latitude);
      const lng = parseFloat(longitude);
      if (!isNaN(lat) && !isNaN(lng)) {
        return detectCurrencyFromCoordinates(lat, lng);
      }
    }
    return detectCurrency();
  }, [latitude, longitude]);
  // Only private listings allowed
  const [_category] = useState<"private" | "self-storage">("private");

  const [uploading, _setUploading] = useState(false);

  // Image edit UI state for existing listings
  const [imageEditingId, setImageEditingId] = useState<string | null>(null);
  const [, setImageEditPath] = useState<string>("");
  const [, setImageEditPreview] = useState<string | null>(null);
  const [, setImageEditUrl] = useState<string>("");
  const [editingPhotos, setEditingPhotos] = useState<
    Array<{
      id: string;
      photo_url: string;
      caption?: string;
      is_primary: boolean;
    }>
  >([]);
  const [pendingPhotos, setPendingPhotos] = useState<
    Array<{
      id: string;
      photo_url: string;
      caption?: string;
      is_primary: boolean;
    }>
  >([]);

  // Delete confirmation dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [listingToDelete, setListingToDelete] = useState<string | null>(null);

  // Load user phone number
  useEffect(() => {
    const loadPhone = async () => {
      if (!auth?.user?.id) {
        setLoadingPhone(false);
        return;
      }
      try {
        const supa = getSupabase();
        if (!supa) {
          setLoadingPhone(false);
          return;
        }
        const { data } = await supa
          .from("profiles")
          .select("phone")
          .eq("id", auth.user.id)
          .maybeSingle();
        interface ProfileData {
          phone?: string | null;
        }
        setUserPhone((data as ProfileData | null)?.phone || "");
      } catch (e) {
        console.error("Error loading phone:", e);
      } finally {
        setLoadingPhone(false);
      }
    };
    loadPhone();
  }, [auth?.user?.id]);

  const onSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      const m = Number(monthlyPrice);
      const s = Number(sqm);
      if (!auth?.user) {
        toast.error(t("user.pleaseSignIn"));
        try {
          auth?.setOpenAuth(true);
        } catch {}
        return;
      }
      // Check if phone number is provided
      if (!userPhone || userPhone.trim().length === 0) {
        toast.error(t("profile.phoneRequiredForListings"));
        return;
      }
      if (!title || !m || m <= 0) {
        toast.error(t("user.provideTitleAndPrice"));
        return;
      }
      if (photos.length === 0 && !image && !imagePreview) {
        toast.error(t("user.imageRequired"));
        return;
      }

      let lat = latitude ? Number(latitude) : undefined;
      let lng = longitude ? Number(longitude) : undefined;

      if ((!lat || !lng) && address) {
        setGeocoding(true);
        try {
          const g = await geocodeAddress(address);
          if (g) {
            lat = g.latitude;
            lng = g.longitude;
          }
        } finally {
          setGeocoding(false);
        }
      }
      if (!lat || !lng) {
        return toast.error(t("user.locationRequired"));
      }

      const photosArray =
        photos.length > 0
          ? photos.map((photo) => photo.photo_url)
          : [image || imagePreview || ""].filter(Boolean);

      const imageValue = photosArray[0] || image || imagePreview || "";
      const listingId = generateUUID();

      const listingData = {
        title,
        subtitle,
        pricePerDay: Math.round((m / 30) * 100) / 100,
        image: imageValue,
        photos: photosArray,
        reviews: 0,
        rating: 4.8,
        sqm: s || undefined,
        features: features || undefined,
        description: description || undefined,
        badge: t("user.badgeNew"),
        latitude: lat,
        longitude: lng,
        address: address || undefined,
        category: "private" as const,
        ownerEmail: auth?.user?.email || undefined,
      };

      // Create listing with photos directly in the photos field
      const photosUrls = photos.map((photo) => photo.photo_url);
      const listingDataWithPhotos = {
        ...listingData,
        photos: photosUrls,
      };

      const _listingResult = await addListing(listingDataWithPhotos);

      setTitle("");
      setSubtitle("");
      setMonthlyPrice("");
      setSqm("");
      setFeatures("");
      setDescription("");
      setImage("");
      setImagePreview(null);
      setPhotos([]);
      setLatitude("");
      setLongitude("");
      setAddress("");
      if (addressGeocodeTimeoutRef.current) {
        clearTimeout(addressGeocodeTimeoutRef.current);
        addressGeocodeTimeoutRef.current = null;
      }
      isManualCoordinateChangeRef.current = false;

      // Send email notification and show success message
      if (auth?.user?.email) {
        notifyMutation.mutate({
          userEmail: auth.user.email,
          subject: "Listing Submitted Successfully",
          message: `Your listing "${title}" has been submitted successfully. We will be approving your listing shortly.`,
          meta: { listingId: listingId, action: "submitted" },
        });
      }

      // Show success dialog in center of screen
      setShowSuccessDialog(true);
    },
    [
      monthlyPrice,
      sqm,
      auth,
      userPhone,
      title,
      photos,
      image,
      imagePreview,
      latitude,
      longitude,
      address,
      subtitle,
      features,
      description,
      addListing,
      notifyMutation,
    ],
  );

  const [importUrl, setImportUrl] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  const _runSeedMigration = async () => {
    if (!seedServiceRole || !seedAdminToken)
      return toast.error(t("user.provideServiceRoleAndToken"));
    setSeeding(true);
    setSeedResult(null);
    try {
      await seedMigrationMutation.mutateAsync({
        serviceRole: seedServiceRole,
        action: "migrate",
        token: seedAdminToken,
      });
    } finally {
      setSeeding(false);
    }
  };

  // Edit UI state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMonthlyPrice, setEditMonthlyPrice] = useState<string>("");
  const [editSqm, setEditSqm] = useState<string>("");

  interface ListingForEdit {
    id: string;
    pricePerDay?: number;
    sqm?: number;
  }
  const openEdit = useCallback((l: ListingForEdit) => {
    setEditingId(l.id);
    setEditMonthlyPrice(((l.pricePerDay || 0) * 30).toFixed(2));
    setEditSqm(l.sqm ? String(l.sqm) : "");
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditMonthlyPrice("");
    setEditSqm("");
  }, []);

  const saveEdit = useCallback(
    (id: string) => {
      const monthly = Number(editMonthlyPrice);
      const sqm = Number(editSqm);
      if (!monthly || monthly <= 0)
        return toast.error(t("user.provideValidMonthlyPrice"));
      const pricePerDay = Math.round((monthly / 30) * 100) / 100;
      const sqmVal = isNaN(sqm) ? undefined : sqm;
      // preserve category via current listing state
      const current = listings.find((x) => x.id === id);
      const cat = current ? current.category || "self-storage" : "self-storage";
      updateListing(id, { pricePerDay, sqm: sqmVal, category: cat });
      toast.success(t("user.listingUpdated"));
      cancelEdit();
    },
    [editMonthlyPrice, editSqm, listings, updateListing, t, cancelEdit],
  );

  const processImportedData = useCallback(
    async (imported: ImportedListing[]) => {
      if (!imported || imported.length === 0) {
        toast.warning("No valid listings found in the Excel file");
        return;
      }

      let successCount = 0;
      for (const it of imported) {
        const monthly = Number(it.monthly) || 0;
        if (monthly <= 0) continue;

        let lat: number | undefined =
          (it.latitude as number | undefined) ||
          (it.lat as number | undefined) ||
          undefined;
        let lng: number | undefined =
          (it.longitude as number | undefined) ||
          (it.lng as number | undefined) ||
          (it.lon as number | undefined) ||
          undefined;
        const addr = (it.address as string | undefined) || undefined;
        const cat = "private";

        if ((!lat || !lng) && addr) {
          try {
            const g = await geocodeAddress(addr);
            if (g) {
              lat = g.latitude;
              lng = g.longitude;
            }
          } catch {
            console.warn("Geocoding failed for address:", addr);
          }
        }

        addListing({
          title:
            (it.title as string | undefined) ||
            t("user.importedListingDefault"),
          subtitle: (it.subtitle as string | undefined) || "",
          pricePerDay: Math.round((monthly / 30) * 100) / 100,
          image: (it.image as string | undefined) || undefined,
          reviews: 0,
          rating: 4.8,
          sqm: (it.sqm as number | undefined) || undefined,
          features: (it.features as string | undefined) || undefined,
          description: (it.description as string | undefined) || undefined,
          badge: t("user.badgeImported"),
          latitude: lat,
          longitude: lng,
          address: addr,
          category: cat,
          ownerEmail: auth?.user?.email || undefined,
        });
        successCount++;
      }

      if (successCount > 0) {
        toast.success(`Successfully imported ${successCount} listings`);
      } else {
        toast.warning("No valid listings could be imported");
      }
    },
    [addListing, auth?.user?.email, t],
  );

  const onImport = useCallback(async () => {
    // Check if user is allowed to add listings
    if (!canAddListings) {
      toast.error("You don&apos;t have permission to import listings");
      return;
    }
    if (!importUrl.trim() && !importFile) {
      toast.error("Please enter an Excel file URL or select a file");
      return;
    }

    setImporting(true);
    setGeocoding(true);
    try {
      let data: ImportResponse | null = null;

      if (importFile) {
        // Convert file to base64 data URI
        const reader = new FileReader();
        const fileData = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(importFile);
        });

        try {
          data = await importMutation.mutateAsync({ data: fileData });
        } catch (error) {
          // Error handled by mutation
          setImporting(false);
          setGeocoding(false);
          return;
        }
      } else {
        // Import from URL
        try {
          new URL(importUrl);
        } catch {
          toast.error(
            "Please enter a valid URL (e.g., https://example.com/file.xlsx)",
          );
          return;
        }

        try {
          data = await importMutation.mutateAsync({ url: importUrl });
        } catch (error) {
          // Error handled by mutation
          setImporting(false);
          setGeocoding(false);
          return;
        }
      }

      if (!data?.ok) {
        toast.error(data?.error || "Failed to import Excel file");
        return;
      }

      if (data?.listings) {
        await processImportedData(data.listings);
      }
      setImportUrl("");
      setImportFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (e) {
      console.error("Import error:", e);
      toast.error(
        "Failed to import Excel file. Please check the file/URL and try again.",
      );
    } finally {
      setGeocoding(false);
      setImporting(false);
    }
  }, [
    canAddListings,
    importUrl,
    importFile,
    importMutation,
    processImportedData,
    fileInputRef,
  ]);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        setImportFile(file);
        setImportUrl(""); // Clear URL when file is selected
      }
    },
    [],
  );

  return (
    <div className="container py-6 sm:py-10 pb-20 overflow-x-hidden">
      <div className="grid gap-6 sm:gap-8 lg:grid-cols-2">
        <section className="overflow-hidden">
          <h1 className="text-xl sm:text-2xl font-bold">
            {t("user.addListing")}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {t("user.fillDetails")}
          </p>
          {!loadingPhone && (!userPhone || userPhone.trim().length === 0) ? (
            <div className="mt-4">
              <PhoneNumberReminder
                dismissible={false}
                onAddPhone={() => {
                  window.location.href = "/profile";
                }}
              />
            </div>
          ) : null}
          <form onSubmit={onSubmit} className="mt-4 sm:mt-6 space-y-4 pb-8">
            <div>
              <Label htmlFor="title">{t("user.title")}</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("user.titlePlaceholder")}
              />
            </div>
            <div>
              <Label htmlFor="subtitle">{t("user.subtitle")}</Label>
              <Textarea
                id="subtitle"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={t("user.subtitlePlaceholder")}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="price">
                  {t("user.monthlyPrice")} ({currency})
                </Label>
                <Input
                  id="price"
                  type="number"
                  min="1"
                  step="0.01"
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                  placeholder={t("user.monthlyPricePlaceholder")}
                  className="w-full"
                />
              </div>
              <div>
                <Label htmlFor="sqm">{t("user.size")}</Label>
                <Input
                  id="sqm"
                  type="number"
                  min="1"
                  step="1"
                  value={sqm}
                  onChange={(e) => setSqm(e.target.value)}
                  placeholder={t("user.sizePlaceholder")}
                  className="w-full"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <FeaturesSelector
                  value={features}
                  onChange={setFeatures}
                  label={t("user.features")}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="description">About this space</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write more details about your storage space..."
                rows={4}
                className="mt-2"
              />
            </div>

            <div>
              <Label>{t("user.uploadImage")}</Label>
              <div className="mt-2">
                <ListingPhotoUploader
                  listingId={editingId || `temp-${generateUUID()}`}
                  value={photos}
                  onChange={useCallback((newPhotos: typeof photos) => {
                    setPhotos(newPhotos);
                  }, [])}
                  maxPhotos={10}
                />
                {uploading ? (
                  <div className="text-sm text-muted-foreground mt-2">
                    {t("user.uploading")}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="latitude">{t("user.latitude")}</Label>
                <Input
                  id="latitude"
                  type="number"
                  step="0.000001"
                  value={latitude}
                  onChange={(e) => {
                    setLatitude(e.target.value);
                    // Mark as manual coordinate change to prevent auto-geocoding
                    isManualCoordinateChangeRef.current = true;
                  }}
                  placeholder={t("user.latitudePlaceholder")}
                  className="w-full"
                />
              </div>
              <div>
                <Label htmlFor="longitude">{t("user.longitude")}</Label>
                <Input
                  id="longitude"
                  type="number"
                  step="0.000001"
                  value={longitude}
                  onChange={(e) => {
                    setLongitude(e.target.value);
                    isManualCoordinateChangeRef.current = true;
                  }}
                  placeholder={t("user.longitudePlaceholder")}
                  className="w-full"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                <Label htmlFor="address">{t("user.address")}</Label>
                <Input
                  id="address"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (addressGeocodeTimeoutRef.current) {
                      clearTimeout(addressGeocodeTimeoutRef.current);
                    }
                    addressGeocodeTimeoutRef.current = setTimeout(async () => {
                      const addr = e.target.value.trim();
                      if (addr && addr.length > 3) {
                        if (!isManualCoordinateChangeRef.current) {
                          setGeocoding(true);
                          try {
                            const g = await geocodeAddress(addr);
                            if (g) {
                              setLatitude(g.latitude.toString());
                              setLongitude(g.longitude.toString());
                              isManualCoordinateChangeRef.current = false;
                            }
                          } catch (err) {
                            console.warn("Geocoding failed:", err);
                          } finally {
                            setGeocoding(false);
                          }
                        }
                      }
                    }, 800);
                  }}
                  placeholder={t("user.addressPlaceholder")}
                  className="w-full"
                />
                {geocoding && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {t("user.geocoding")}...
                  </p>
                )}
              </div>
            </div>

            {/* Map picker for coordinates */}
            <CoordinateMapPicker
              latitude={latitude}
              longitude={longitude}
              autoShowMap={true}
              onCoordinateChange={useCallback(
                (lat: number, lng: number, addr?: string) => {
                  setLatitude(lat.toString());
                  setLongitude(lng.toString());
                  isManualCoordinateChangeRef.current = true;
                  if (addr) {
                    setAddress(addr);
                  }
                },
                [],
              )}
            />
            <div className="flex gap-2 mt-6 pt-4">
              <Button
                type="submit"
                disabled={geocoding || !auth?.user}
                className="w-full sm:w-auto px-8 py-3"
              >
                {auth?.user
                  ? geocoding
                    ? t("user.geocoding")
                    : t("user.addListing")
                  : t("user.signInToAdd")}
              </Button>
            </div>
          </form>
        </section>

        <section className="overflow-hidden">
          <h2 className="text-base sm:text-lg font-semibold">
            {t("user.yourLatestListings")}
          </h2>

          {canAddListings && (
            <div className="mt-4 mb-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  placeholder="https://example.com/your-file.xlsx"
                  value={importUrl}
                  onChange={(e) => {
                    setImportUrl(e.target.value);
                    if (e.target.value) setImportFile(null); // Clear file when URL is entered
                  }}
                  className="text-xs sm:text-sm"
                />
                <Button
                  onClick={onImport}
                  disabled={importing || (!importUrl.trim() && !importFile)}
                  className="text-xs sm:text-sm shrink-0"
                >
                  {importing ? t("user.importing") : t("user.importFromExcel")}
                </Button>
              </div>

              <div className="flex flex-col sm:flex-row items-center sm:items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                  className="text-xs w-full sm:w-auto"
                >
                  Select Excel File
                </Button>
                {importFile && (
                  <span className="text-xs text-muted-foreground text-center sm:text-left">
                    Selected: {importFile.name}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="mt-4">
            {useMemo(() => {
              const userListings = listings.filter(
                (l) =>
                  !auth?.user?.email ||
                  l.ownerEmail?.toLowerCase() ===
                    auth?.user?.email?.toLowerCase(),
              );

              if (userListings.length === 0) {
                return (
                  <div className="py-12 sm:py-16 flex flex-col items-center justify-center text-center rounded-lg border border-border bg-card/50">
                    <div className="rounded-full bg-muted/50 p-4 sm:p-6 mb-4 sm:mb-6">
                      <Package className="h-8 w-8 sm:h-12 sm:w-12 text-muted-foreground" />
                    </div>
                    <h3 className="text-base sm:text-lg font-semibold text-card-foreground mb-2 sm:mb-3">
                      {t("profile.noListingsTitle")}
                    </h3>
                    <p className="text-sm sm:text-base text-muted-foreground mb-6 sm:mb-8 max-w-md px-4">
                      {t("profile.noListingsDescription")}
                    </p>
                  </div>
                );
              }

              return (
                <div className="grid gap-4">
                  {userListings.slice(0, 5).map((l) => (
                    <div
                      key={l.id}
                      className="rounded-lg border p-2 sm:p-3 overflow-hidden"
                    >
                      {/* Top row: Image and title */}
                      <div className="flex items-center gap-2 sm:gap-3 mb-3 overflow-hidden">
                        <div className="relative h-14 w-20 sm:h-16 sm:w-24 flex-shrink-0">
                          <SecureImage
                            src={l.image}
                            alt=""
                            className="h-14 w-20 sm:h-16 sm:w-24 rounded-md object-cover"
                          />
                          {l.status && (
                            <div className="absolute top-1 right-[-300px] z-10 md:right-[-500px]">
                              <Badge
                                variant={
                                  l.status === "approved"
                                    ? "default"
                                    : l.status === "rejected"
                                      ? "destructive"
                                      : "outline"
                                }
                                className={
                                  l.status === "pending"
                                    ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800 text-[10px] sm:text-xs"
                                    : l.status === "approved"
                                      ? "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/20 dark:text-green-400 dark:border-green-800 text-[10px] sm:text-xs"
                                      : "text-[10px] sm:text-xs"
                                }
                              >
                                {l.status === "approved"
                                  ? "Approved"
                                  : l.status === "rejected"
                                    ? "Rejected"
                                    : "Pending"}
                              </Badge>
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="truncate text-sm sm:text-base font-medium">
                            {l.title}
                          </p>
                          <p className="truncate text-[10px] sm:text-xs text-muted-foreground">
                            {l.subtitle}
                          </p>
                        </div>
                      </div>

                      {/* Bottom row: Edit/Delete buttons and controls */}
                      <div className="flex flex-wrap items-end gap-2">
                        {/* Inline edit form */}
                        {editingId === l.id ? (
                          <>
                            <div className="flex flex-col gap-1 w-full sm:w-auto">
                              <Input
                                type="number"
                                value={editMonthlyPrice}
                                onChange={(e) =>
                                  setEditMonthlyPrice(e.target.value)
                                }
                                className="w-full sm:w-28 h-9 text-xs sm:text-sm"
                              />
                              <div className="text-[10px] text-muted-foreground leading-none">
                                {t("user.monthly")}
                              </div>
                            </div>
                            <div className="flex flex-col gap-1 w-full sm:w-auto">
                              <Input
                                type="number"
                                value={editSqm}
                                onChange={(e) => setEditSqm(e.target.value)}
                                className="w-full sm:w-20 h-9 text-xs sm:text-sm"
                              />
                              <div className="text-[10px] text-muted-foreground leading-none">
                                {t("user.squareMeters")}
                              </div>
                            </div>
                            <div className="flex gap-2 pb-[14px] w-full sm:w-auto">
                              <Button
                                size="sm"
                                onClick={() => saveEdit(l.id)}
                                className="h-9 text-xs sm:text-sm flex-1 sm:flex-none"
                              >
                                {t("user.save")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={cancelEdit}
                                className="h-9 text-xs sm:text-sm flex-1 sm:flex-none"
                              >
                                {t("user.cancel")}
                              </Button>
                            </div>
                          </>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openEdit(l)}
                              className="text-xs sm:text-sm"
                            >
                              <Edit2 className="h-3 w-3 sm:h-4 sm:w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setListingToDelete(l.id);
                                setDeleteDialogOpen(true);
                              }}
                              className="text-xs sm:text-sm"
                            >
                              <Trash2 className="h-3 w-3 sm:h-4 sm:w-4" />
                            </Button>
                          </>
                        )}

                        {/* Image edit button */}
                        {imageEditingId !== l.id && editingId === l.id && (
                          <div className="pb-[14px]">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async (e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setEditingId(null);
                                setImageEditingId(l.id);
                                setImageEditPath("");
                                setImageEditPreview(
                                  l.image && l.image.startsWith("http")
                                    ? l.image
                                    : null,
                                );
                                setImageEditUrl("");

                                // Load photos from listing.photos field (primary source)
                                let photosArray: string[] = [];

                                // First, try to parse l.photos
                                if (l.photos) {
                                  if (typeof l.photos === "string") {
                                    try {
                                      const parsed = JSON.parse(l.photos);
                                      photosArray = Array.isArray(parsed)
                                        ? parsed
                                        : [];
                                    } catch {
                                      // Try parsing twice (double JSON encoding)
                                      try {
                                        const firstParse = JSON.parse(l.photos);
                                        if (typeof firstParse === "string") {
                                          const secondParse =
                                            JSON.parse(firstParse);
                                          photosArray = Array.isArray(
                                            secondParse,
                                          )
                                            ? secondParse
                                            : [];
                                        } else {
                                          photosArray = Array.isArray(
                                            firstParse,
                                          )
                                            ? firstParse
                                            : [];
                                        }
                                      } catch {
                                        photosArray = [];
                                      }
                                    }
                                  } else if (Array.isArray(l.photos)) {
                                    photosArray = l.photos;
                                  }
                                }

                                // If no photos array, use single image
                                if (photosArray.length === 0 && l.image) {
                                  photosArray = [l.image];
                                }

                                // Convert to PhotoItem format
                                const photoItems = photosArray
                                  .filter((url) => {
                                    const isValid =
                                      url &&
                                      typeof url === "string" &&
                                      url.trim() !== "" &&
                                      url !== "/placeholder.svg" &&
                                      (url.startsWith("http") ||
                                        url.startsWith("/"));
                                    return isValid;
                                  })
                                  .map((url, index) => ({
                                    id: `temp-photo-${index}-${Date.now()}`,
                                    photo_url: url.trim(),
                                    is_primary: index === 0,
                                    caption: "",
                                  }));

                                // Also try to load from API to get real IDs
                                try {
                                  interface PhotoItem {
                                    id: string;
                                    photo_url?: string;
                                    url?: string;
                                    is_primary?: boolean;
                                    caption?: string;
                                  }
                                  interface ListingPhotosResponse {
                                    ok?: boolean;
                                    photos?: PhotoItem[];
                                  }
                                  const data =
                                    await queryClient.fetchQuery<ListingPhotosResponse>(
                                      {
                                        queryKey: ["listing-photos", l.id],
                                        queryFn: async () => {
                                          const response = await fetch(
                                            `/api/listing-photos/${l.id}`,
                                          );
                                          if (!response.ok) {
                                            throw new Error(
                                              `Failed to load photos: ${response.status}`,
                                            );
                                          }
                                          return await response.json();
                                        },
                                        staleTime: 30000, // 30 seconds
                                        retry: 1,
                                      },
                                    );
                                  if (
                                    data.ok &&
                                    data.photos &&
                                    Array.isArray(data.photos) &&
                                    data.photos.length > 0
                                  ) {
                                    const apiPhotoItems = (
                                      data.photos as PhotoItem[]
                                    ).map((photo: PhotoItem) => ({
                                      id: photo.id,
                                      photo_url:
                                        photo.photo_url || photo.url || "",
                                      is_primary: photo.is_primary || false,
                                      caption: photo.caption || "",
                                    }));
                                    setEditingPhotos(
                                      apiPhotoItems.length > 0
                                        ? apiPhotoItems
                                        : photoItems,
                                    );
                                    return;
                                  }
                                } catch {
                                  // Failed to load from API, use fallback
                                }

                                // Set photos from listings.photos
                                setEditingPhotos(photoItems);
                              }}
                              className="h-9"
                            >
                              {t("user.editImage")}
                            </Button>
                          </div>
                        )}
                        {imageEditingId !== l.id && editingId !== l.id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async (e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setEditingId(null);
                              setImageEditingId(l.id);
                              setImageEditPath("");
                              setImageEditPreview(
                                l.image && l.image.startsWith("http")
                                  ? l.image
                                  : null,
                              );
                              setImageEditUrl("");

                              // Load photos from listing.photos field (primary source)
                              let photosArray: string[] = [];

                              // First, try to parse l.photos
                              if (l.photos) {
                                if (typeof l.photos === "string") {
                                  try {
                                    const parsed = JSON.parse(l.photos);
                                    photosArray = Array.isArray(parsed)
                                      ? parsed
                                      : [];
                                  } catch {
                                    // Try parsing twice (double JSON encoding)
                                    try {
                                      const firstParse = JSON.parse(l.photos);
                                      if (typeof firstParse === "string") {
                                        const secondParse =
                                          JSON.parse(firstParse);
                                        photosArray = Array.isArray(secondParse)
                                          ? secondParse
                                          : [];
                                      } else {
                                        photosArray = Array.isArray(firstParse)
                                          ? firstParse
                                          : [];
                                      }
                                    } catch {
                                      photosArray = [];
                                    }
                                  }
                                } else if (Array.isArray(l.photos)) {
                                  photosArray = l.photos;
                                }
                              }

                              // If no photos array, use single image
                              if (photosArray.length === 0 && l.image) {
                                photosArray = [l.image];
                              }

                              // Convert to PhotoItem format (with temp IDs - will update via photos array)
                              const photoItems = photosArray
                                .filter((url) => {
                                  const isValid =
                                    url &&
                                    typeof url === "string" &&
                                    url.trim() !== "" &&
                                    url !== "/placeholder.svg" &&
                                    (url.startsWith("http") ||
                                      url.startsWith("/"));
                                  return isValid;
                                })
                                .map((url, index) => ({
                                  id: `temp-photo-${index}-${Date.now()}`,
                                  photo_url: url.trim(),
                                  is_primary: index === 0,
                                  caption: "",
                                }));

                              // Also try to load from API to get real IDs (optional enhancement)
                              try {
                                interface PhotoItem {
                                  id?: string;
                                  photo_url?: string;
                                  url?: string;
                                  is_primary?: boolean;
                                  caption?: string;
                                }
                                interface ListingPhotosResponse {
                                  ok?: boolean;
                                  photos?: PhotoItem[];
                                }
                                const data =
                                  await queryClient.fetchQuery<ListingPhotosResponse>(
                                    {
                                      queryKey: ["listing-photos", l.id],
                                      queryFn: async () => {
                                        const response = await fetch(
                                          `/api/listing-photos/${l.id}`,
                                        );
                                        if (!response.ok) {
                                          throw new Error(
                                            `Failed to load photos: ${response.status}`,
                                          );
                                        }
                                        return await response.json();
                                      },
                                      staleTime: 30000, // 30 seconds
                                      retry: 1,
                                    },
                                  );
                                if (
                                  data.ok &&
                                  data.photos &&
                                  Array.isArray(data.photos) &&
                                  data.photos.length > 0
                                ) {
                                  // Merge API photos with photos from listings.photos
                                  const apiPhotoItems = (data.photos || []).map(
                                    (photo: PhotoItem) => ({
                                      id: photo.id,
                                      photo_url:
                                        photo.photo_url || photo.url || "",
                                      is_primary: photo.is_primary || false,
                                      caption: photo.caption || "",
                                    }),
                                  );
                                  // Use API photos if they exist, otherwise use photos from listings.photos
                                  setEditingPhotos(
                                    apiPhotoItems.length > 0
                                      ? apiPhotoItems
                                      : photoItems,
                                  );
                                  return;
                                }
                              } catch {
                                // Failed to load from API, use fallback
                              }

                              // Set photos from listings.photos
                              setEditingPhotos(photoItems);
                            }}
                            className="text-xs sm:text-sm"
                          >
                            {t("user.editImage")}
                          </Button>
                        )}
                      </div>

                      {/* Image edit controls (full width when open) */}
                      {imageEditingId === l.id && (
                        <div className="mt-3 pt-3 border-t">
                          {editingPhotos.length === 0 ? (
                            <div className="mb-4 text-sm text-muted-foreground">
                              {t("user.loadingPhotos")}
                            </div>
                          ) : (
                            <ListingPhotoUploader
                              listingId={l.id}
                              value={editingPhotos}
                              onChange={(newPhotos: typeof editingPhotos) => {
                                setEditingPhotos(newPhotos);
                                setPendingPhotos(newPhotos);
                              }}
                              maxPhotos={10}
                            />
                          )}
                          <div className="mt-4 flex gap-2">
                            <Button
                              size="sm"
                              onClick={async () => {
                                try {
                                  // Sort photos: primary first, then others
                                  const sortedPhotos = [...pendingPhotos].sort(
                                    (a, b) => {
                                      if (a.is_primary) return -1;
                                      if (b.is_primary) return 1;
                                      return 0;
                                    },
                                  );

                                  const photoUrls = sortedPhotos.map(
                                    (p) => p.photo_url,
                                  );

                                  // Find primary photo to update listings.image
                                  const primaryPhoto = pendingPhotos.find(
                                    (p) => p.is_primary,
                                  );
                                  const primaryPhotoUrl =
                                    primaryPhoto?.photo_url ||
                                    photoUrls[0] ||
                                    l.image;

                                  // Update listings.photos array and listings.image with primary photo
                                  await updateListing(l.id, {
                                    photos: photoUrls,
                                    image: primaryPhotoUrl, // Update cover photo with primary photo
                                  });

                                  // Refresh listings to get updated data
                                  refreshListings();

                                  // Also update listing_photos table if photos have real IDs
                                  const photosWithRealIds =
                                    pendingPhotos.filter(
                                      (p) => !p.id.startsWith("temp-"),
                                    );
                                  if (photosWithRealIds.length > 0) {
                                    // Sync primary photo status
                                    if (
                                      primaryPhoto &&
                                      !primaryPhoto.id.startsWith("temp-")
                                    ) {
                                      try {
                                        await queryClient.fetchQuery({
                                          queryKey: [
                                            "listing-photos",
                                            "set-primary",
                                            primaryPhoto.id,
                                          ],
                                          queryFn: async () => {
                                            const response = await fetch(
                                              `/api/listing-photos/${primaryPhoto.id}/set-primary`,
                                              { method: "PATCH" },
                                            );
                                            if (!response.ok) {
                                              throw new Error(
                                                `Failed to set primary: ${response.status}`,
                                              );
                                            }
                                            return await response.json();
                                          },
                                          staleTime: Infinity, // Only run once
                                        });
                                      } catch (e) {
                                        console.warn(
                                          "Failed to update primary via API:",
                                          e,
                                        );
                                      }
                                    }
                                  }

                                  toast.success(t("user.photosUpdated"));
                                  setImageEditingId(null);
                                  setEditingPhotos([]);
                                  setPendingPhotos([]);
                                } catch (e) {
                                  console.error("Failed to update photos:", e);
                                  toast.error(t("user.failedToUpdatePhotos"));
                                }
                              }}
                              className="text-xs sm:text-sm"
                            >
                              {t("user.save")}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setImageEditingId(null);
                                setEditingPhotos([]);
                                setPendingPhotos([]);
                              }}
                              className="text-xs sm:text-sm"
                            >
                              {t("user.cancel")}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            }, [
              listings,
              auth?.user?.email,
              editingId,
              editMonthlyPrice,
              editSqm,
              imageEditingId,
              editingPhotos,
              pendingPhotos,
              t,
              openEdit,
              cancelEdit,
              saveEdit,
              deleteListing,
              updateListing,
              refreshListings,
              queryClient,
            ])}
          </div>
        </section>
      </div>
      {/* Login prompt popup */}
      <Dialog open={!(auth && auth.user)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("user.signInRequired")}</DialogTitle>
            <DialogDescription>{t("user.signInToManage")}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => window.history.back()}>
              {t("user.goBack")}
            </Button>
            <Button onClick={() => auth?.setOpenAuth(true)}>
              {t("user.signIn")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Success dialog */}
      <Dialog open={showSuccessDialog} onOpenChange={setShowSuccessDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center justify-center mb-4">
              <CheckCircle2 className="h-16 w-16 text-green-500" />
            </div>
            <DialogTitle className="text-center text-xl">
              Listing submitted successfully
            </DialogTitle>
            <DialogDescription className="text-center text-base pt-2">
              We will be approving your listing shortly.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-center pt-4">
            <Button
              onClick={() => setShowSuccessDialog(false)}
              className="px-8"
            >
              OK
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("user.deleteListingTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("user.deleteListingDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setListingToDelete(null)}>
              {t("user.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (listingToDelete) {
                  deleteListing(listingToDelete);
                  toast.success(t("user.deleted"));
                  setListingToDelete(null);
                }
                setDeleteDialogOpen(false);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("user.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
