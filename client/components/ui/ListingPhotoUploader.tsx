import React, { useCallback, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  X,
  Upload,
  Plus,
  Star,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
} from "lucide-react";
import { cn, generateUUID } from "@/lib/utils";
import SecureImage from "@/components/ui/SecureImage";
import { useApiMutation } from "@/hooks/useApiQuery";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type PhotoItem = {
  id: string;
  photo_url: string;
  caption?: string;
  is_primary: boolean;
  uploading?: boolean;
};

type Props = {
  listingId: string;
  value?: PhotoItem[];
  onChange: (photos: PhotoItem[]) => void;
  maxPhotos?: number;
  className?: string;
  hidePrimaryControls?: boolean;
};

export default function ListingPhotoUploader({
  listingId,
  value = [],
  onChange,
  maxPhotos = 10,
  className,
  hidePrimaryControls = false,
}: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  const MAX_BYTES = 25 * 1024 * 1024; // 25MB

  // React Query mutation for uploading photo via FormData
  const uploadFormMutation = useMutation<
    { ok?: boolean; url?: string; error?: string },
    Error,
    FormData
  >({
    mutationFn: async (formData: FormData) => {
      const response = await fetch("/api/upload-listing-photo-form", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Upload failed");
      }
      return await response.json();
    },
  });

  // React Query mutation for deleting photo
  const deletePhotoMutation = useMutation<{ ok?: boolean }, Error, string>({
    mutationFn: async (photoId: string) => {
      const response = await fetch(`/api/listing-photos/${photoId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error("Failed to delete photo");
      }
      return await response.json();
    },
    onSuccess: () => {
      // Invalidate any related queries
      queryClient.invalidateQueries({ queryKey: ["listing-photos"] });
    },
  });

  // React Query mutation for setting primary photo
  const setPrimaryPhotoMutation = useMutation<{ ok?: boolean }, Error, string>({
    mutationFn: async (photoId: string) => {
      const response = await fetch(
        `/api/listing-photos/${photoId}/set-primary`,
        {
          method: "PATCH",
        },
      );
      if (!response.ok) {
        throw new Error("Failed to set primary photo");
      }
      return await response.json();
    },
    onSuccess: () => {
      // Invalidate any related queries
      queryClient.invalidateQueries({ queryKey: ["listing-photos"] });
    },
  });

  const doUpload = useCallback(
    async (
      file: File,
      isPrimary: boolean = false,
    ): Promise<PhotoItem | null> => {
      try {
        if (file.size > MAX_BYTES) {
          throw new Error(t("user.fileTooLarge"));
        }

        // Process image: resize, add watermark, and optimize
        const { processImageWithWatermark } = await import(
          "@/lib/image-watermark"
        );
        const {
          blob,
          mimeType: _mimeType,
          extension,
        } = await processImageWithWatermark(file, 1600, 0.9);

        // Update filename with correct extension
        const baseName = file.name.replace(/\.[^/.]+$/, "");
        const newFileName = `${baseName}${extension}`;

        const formData = new FormData();
        formData.append("file", blob, newFileName);

        const data = await uploadFormMutation.mutateAsync(formData);
        if (!data.ok || !data.url) {
          throw new Error(data.error || "Upload failed");
        }

        // Return the uploaded photo URL and other details
        return {
          id: generateUUID(),
          photo_url: data.url,
          is_primary: isPrimary,
          caption: "",
        };
      } catch (e: unknown) {
        console.error("Upload error:", e);
        const errorMessage = e instanceof Error ? e.message : "Upload failed";
        toast.error(errorMessage);
        return null;
      }
    },
    [t, MAX_BYTES, uploadFormMutation],
  );

  const handleFileSelect = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;

      const remainingSlots = maxPhotos - value.length;
      const filesToProcess = Array.from(files).slice(0, remainingSlots);

      if (filesToProcess.length === 0) {
        toast.error(t("user.maxPhotosReached", { max: maxPhotos }));
        return;
      }

      setUploading(true);

      try {
        // Create temp photos with unique IDs
        // First photo should be primary if no existing photos
        const shouldSetFirstAsPrimary = value.length === 0;
        const tempPhotos: PhotoItem[] = filesToProcess.map((file, index) => ({
          id: `temp-${Date.now()}-${index}-${Math.random()}`,
          photo_url: URL.createObjectURL(file),
          is_primary: shouldSetFirstAsPrimary && index === 0,
          uploading: true,
        }));

        // Add temp photos immediately to show loading state
        const initialPhotos = [...value, ...tempPhotos];
        onChange(initialPhotos);

        // Upload files one by one to avoid race conditions
        let currentPhotos = [...initialPhotos];
        let successCount = 0;
        let failCount = 0;

        for (let i = 0; i < filesToProcess.length; i++) {
          const file = filesToProcess[i];
          const tempPhoto = tempPhotos[i];

          try {
            const uploaded = await doUpload(file, tempPhoto.is_primary);
            if (uploaded) {
              // Replace temp photo with uploaded photo
              const tempIndex = currentPhotos.findIndex(
                (p) => p.id === tempPhoto.id,
              );
              if (tempIndex !== -1) {
                currentPhotos[tempIndex] = uploaded;
                successCount++;
              }
            } else {
              // Remove failed temp photo
              currentPhotos = currentPhotos.filter(
                (p) => p.id !== tempPhoto.id,
              );
              failCount++;
            }

            // Update state after each upload
            onChange([...currentPhotos]);
          } catch (error) {
            console.error(`Failed to upload file ${i + 1}:`, error);
            // Remove failed temp photo
            currentPhotos = currentPhotos.filter((p) => p.id !== tempPhoto.id);
            failCount++;
            onChange([...currentPhotos]);
          }
        }

        // Show summary toast
        if (successCount > 0 && failCount === 0) {
          toast.success(t("user.photosUploaded", { count: successCount }));
        } else if (successCount > 0 && failCount > 0) {
          toast.warning(`Uploaded ${successCount} photos, ${failCount} failed`);
        } else if (failCount > 0) {
          toast.error(`Failed to upload ${failCount} photos`);
        }
      } finally {
        setUploading(false);
      }
    },
    [value, maxPhotos, doUpload, onChange, t],
  );

  // React Query mutation for uploading photo via URL
  const uploadUrlMutation = useApiMutation<
    {
      photo?: {
        id: string;
        photo_url: string;
        is_primary: boolean;
        caption: string;
      };
      error?: string;
    },
    {
      listing_id: string;
      photo_url: string;
      is_primary: boolean;
    }
  >("/listing-photos/upload", "POST");

  const handleUrlAdd = useCallback(async () => {
    if (!urlInput.trim()) return;

    try {
      // Validate URL
      new URL(urlInput);

      const photoData = await uploadUrlMutation.mutateAsync({
        listing_id: listingId,
        photo_url: urlInput,
        is_primary: value.length === 0, // First photo is primary
      });

      if (!photoData.photo) {
        throw new Error(photoData.error || "Failed to save photo metadata");
      }
      const newPhoto: PhotoItem = {
        id: photoData.photo.id,
        photo_url: urlInput,
        is_primary: photoData.photo.is_primary,
        caption: photoData.photo.caption,
      };

      onChange([...value, newPhoto]);
      setUrlInput("");
      toast.success(t("user.photoAdded"));
    } catch (e: unknown) {
      console.error("URL add error:", e);
      const errorMessage =
        e instanceof Error ? e.message : t("user.invalidUrl");
      toast.error(errorMessage);
    }
  }, [urlInput, listingId, value, onChange, t, uploadUrlMutation]);

  const handleRemove = useCallback(
    async (photoId: string) => {
      try {
        const photoToRemove = value.find((p) => p.id === photoId);
        const wasPrimary = photoToRemove?.is_primary || false;

        // Check if this is a temp photo (from photos array, not from listing_photos table)
        if (
          photoId.startsWith("temp-") ||
          listingId.startsWith("temp-") ||
          !listingId ||
          listingId === ""
        ) {
          let newPhotos = value.filter((p) => p.id !== photoId);

          // If we removed the primary photo, set the first remaining photo as primary
          if (wasPrimary && newPhotos.length > 0) {
            newPhotos = newPhotos.map((p, index) => ({
              ...p,
              is_primary: index === 0,
            }));
          }

          onChange(newPhotos);
          toast.success("Photo removed");
          return;
        }

        // Try to delete from API (if it's a real photo ID)
        try {
          await deletePhotoMutation.mutateAsync(photoId);
          let newPhotos = value.filter((p) => p.id !== photoId);

          // If we removed the primary photo, set the first remaining photo as primary
          if (wasPrimary && newPhotos.length > 0) {
            newPhotos = newPhotos.map((p, index) => ({
              ...p,
              is_primary: index === 0,
            }));
          }

          onChange(newPhotos);
          toast.success("Photo removed");
          return;
        } catch (apiError) {
          console.warn(
            "API delete failed, removing from local state:",
            apiError,
          );
        }

        // Fallback: Remove from local state and update via photos array
        let newPhotos = value.filter((p) => p.id !== photoId);

        // If we removed the primary photo, set the first remaining photo as primary
        if (wasPrimary && newPhotos.length > 0) {
          newPhotos = newPhotos.map((p, index) => ({
            ...p,
            is_primary: index === 0,
          }));
        }

        onChange(newPhotos);
        toast.success("Photo removed");
      } catch (e: unknown) {
        console.error("Remove error:", e);
        const errorMessage =
          e instanceof Error ? e.message : "Failed to remove photo";
        toast.error(errorMessage);
      }
    },
    [value, onChange, listingId],
  );

  const handleSetPrimary = useCallback(
    async (photoId: string) => {
      try {
        // Check if this is a temp photo (from photos array, not from listing_photos table)
        if (
          photoId.startsWith("temp-") ||
          listingId.startsWith("temp-") ||
          !listingId ||
          listingId === ""
        ) {
          const newPhotos = value.map((p) => ({
            ...p,
            is_primary: p.id === photoId,
          }));
          onChange(newPhotos);
          toast.success("Primary photo updated");
          return;
        }

        // Try to update via API (if it's a real photo ID)
        try {
          await setPrimaryPhotoMutation.mutateAsync(photoId);
          // Update local state
          const newPhotos = value.map((p) => ({
            ...p,
            is_primary: p.id === photoId,
          }));
          onChange(newPhotos);
          toast.success("Primary photo updated");
          return;
        } catch (apiError) {
          console.warn("API update failed, updating local state:", apiError);
        }

        // Fallback: Update local state (will be saved via photos array)
        const newPhotos = value.map((p) => ({
          ...p,
          is_primary: p.id === photoId,
        }));
        onChange(newPhotos);
        toast.success("Primary photo updated");
      } catch (e: unknown) {
        console.error("Set primary error:", e);
        const errorMessage =
          e instanceof Error ? e.message : "Failed to set primary photo";
        toast.error(errorMessage);
      }
    },
    [value, onChange, listingId],
  );

  const canAddMore = value.length < maxPhotos;

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        handleFileSelect(files);
      }
    },
    [handleFileSelect],
  );

  return (
    <div
      className={cn(
        "space-y-4",
        className,
        isDragOver && "ring-2 ring-primary ring-dashed bg-primary/5",
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileRef.current?.click()}
          disabled={!canAddMore || uploading}
        >
          <Upload className="h-4 w-4 mr-2" />
          {uploading ? t("user.uploading") : t("user.uploadPhotos")}
        </Button>
        <span className="text-sm text-muted-foreground">
          {t("user.photosUploaded", { count: value.length })}
        </span>
      </div>

      <div className="flex gap-2">
        <Input
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder={t("user.addPhoto")}
          disabled={!canAddMore}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleUrlAdd}
          disabled={!canAddMore || !urlInput.trim()}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFileSelect(e.target.files)}
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {value.map((photo, index) => (
          <div
            key={photo.id}
            className="relative group w-full"
            style={{ isolation: "isolate" }}
          >
            <div
              className="relative aspect-square rounded-lg overflow-hidden bg-muted cursor-pointer hover:ring-2 hover:ring-primary transition-all w-full"
              onClick={() => {
                if (!photo.uploading) {
                  setPreviewIndex(index);
                  setPreviewOpen(true);
                }
              }}
            >
              {photo.uploading ? (
                <div className="w-full h-full flex flex-col items-center justify-center bg-muted/50">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mb-2"></div>
                  <div className="text-xs text-muted-foreground px-1 text-center">
                    Uploading...
                  </div>
                </div>
              ) : (
                <>
                  <SecureImage
                    src={photo.photo_url}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/0 hover:bg-black/10 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100 z-10">
                    <ZoomIn className="h-8 w-8 text-white drop-shadow-lg" />
                  </div>
                </>
              )}
            </div>

            {!hidePrimaryControls && photo.is_primary && (
              <div className="absolute top-1 left-1 bg-yellow-500 text-white px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shadow-md z-20">
                <Star className="h-2.5 w-2.5 inline mr-0.5" />
                Primary
              </div>
            )}

            <div className="absolute top-1 right-1 flex gap-1 z-20">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-7 w-7 p-0 bg-red-600/90 hover:bg-red-600 shadow-lg"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemove(photo.id);
                }}
                disabled={photo.uploading}
                title="Remove photo"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>

            {!hidePrimaryControls && !photo.is_primary && !photo.uploading && (
              <div className="absolute bottom-1 left-1 right-1 z-20">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 w-full px-1.5 text-[10px] bg-background/95 hover:bg-background shadow-lg border whitespace-nowrap"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSetPrimary(photo.id);
                  }}
                  title="Set as primary photo"
                >
                  <Star className="h-2.5 w-2.5 mr-0.5" />
                  Set Primary
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Image Preview Dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent
          className="max-w-5xl max-h-[90vh] p-0 bg-black/95 border-none [&>button]:bg-black/70 [&>button]:text-white [&>button]:hover:bg-black/90 [&>button]:border [&>button]:border-white/30 [&>button]:shadow-lg"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setPreviewOpen(false);
            } else if (
              e.key === "ArrowLeft" &&
              previewIndex !== null &&
              value.length > 1
            ) {
              setPreviewIndex(
                previewIndex === 0 ? value.length - 1 : previewIndex - 1,
              );
            } else if (
              e.key === "ArrowRight" &&
              previewIndex !== null &&
              value.length > 1
            ) {
              setPreviewIndex(
                previewIndex === value.length - 1 ? 0 : previewIndex + 1,
              );
            }
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Photo Preview</DialogTitle>
          </DialogHeader>

          {previewIndex !== null && value[previewIndex] && (
            <div className="relative w-full h-full flex items-center justify-center p-4">
              {/* Navigation buttons */}
              {value.length > 1 && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="absolute left-4 top-1/2 -translate-y-1/2 z-10 text-white hover:bg-white/20 h-12 w-12 rounded-full"
                    onClick={() => {
                      setPreviewIndex(
                        previewIndex === 0
                          ? value.length - 1
                          : previewIndex - 1,
                      );
                    }}
                  >
                    <ChevronLeft className="h-6 w-6" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="absolute right-4 top-1/2 -translate-y-1/2 z-10 text-white hover:bg-white/20 h-12 w-12 rounded-full"
                    onClick={() => {
                      setPreviewIndex(
                        previewIndex === value.length - 1
                          ? 0
                          : previewIndex + 1,
                      );
                    }}
                  >
                    <ChevronRight className="h-6 w-6" />
                  </Button>
                </>
              )}

              {/* Main image */}
              <div className="w-full h-full flex items-center justify-center">
                <SecureImage
                  src={value[previewIndex].photo_url}
                  alt=""
                  className="max-w-full max-h-[85vh] object-contain rounded-lg"
                />
              </div>

              {/* Photo info */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/60 text-white px-4 py-2 rounded-lg text-sm">
                {previewIndex + 1} / {value.length}
                {value[previewIndex].is_primary && (
                  <span className="ml-2 text-yellow-400">
                    <Star className="h-3 w-3 inline mr-1" />
                    Primary
                  </span>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {!canAddMore && (
        <p className="text-sm text-muted-foreground">
          {t("user.maxPhotosReached", { max: maxPhotos })}
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        {t("user.photosInfo", {
          current: value.length,
          max: maxPhotos,
          maxSize: "25MB",
        })}
        {canAddMore && (
          <span className="block mt-1 text-primary">
            💡 You can select multiple photos at once or drag & drop them here
          </span>
        )}
      </p>
    </div>
  );
}
