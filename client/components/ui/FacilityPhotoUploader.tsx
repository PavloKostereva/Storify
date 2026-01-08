import React, { useCallback, useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { X, Upload, Plus } from "lucide-react";
import { cn, generateUUID } from "@/lib/utils";
import SecureImage from "@/components/ui/SecureImage";
import { useApiQuery, useApiMutation } from "@/hooks/useApiQuery";
import { useMutation } from "@tanstack/react-query";

type PhotoItem = {
  id: string;
  url: string;
  path?: string;
  caption?: string;
  is_primary?: boolean;
  uploading?: boolean;
};

type Props = {
  facilityId: string;
  value?: PhotoItem[];
  onChange: (photos: PhotoItem[]) => void;
  maxPhotos?: number;
  className?: string;
};

export default function FacilityPhotoUploader({
  facilityId,
  value = [],
  onChange,
  maxPhotos = 10,
  className,
}: Props) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState("");

  const MAX_BYTES = 25 * 1024 * 1024; // 25MB

  // React Query for loading existing photos
  const { data: photosData } = useApiQuery<{
    ok: boolean;
    photos?: Array<{
      id: string;
      url: string;
      path: string;
      caption?: string;
      is_primary?: boolean;
    }>;
  }>(["facility-photos", facilityId], `/facility-photos/${facilityId}`, {
    enabled: !!facilityId && value.length === 0,
    retry: 1,
    staleTime: 30000,
  });

  // Update photos when data loads
  useEffect(() => {
    if (photosData?.ok && photosData.photos) {
      const photos = photosData.photos.map((photo) => ({
        id: photo.id,
        url: photo.url,
        path: photo.path,
        caption: photo.caption,
        is_primary: photo.is_primary,
      }));
      onChange(photos);
    }
  }, [photosData, onChange]);

  // React Query mutation for uploading photo
  interface UploadResponse {
    photo?: {
      id: string;
      url: string;
      path: string;
      caption?: string;
      is_primary?: boolean;
    };
    error?: string;
  }

  const uploadMutation = useApiMutation<
    UploadResponse,
    {
      facility_id: string;
      filename: string;
      mime: string;
      data: string;
      caption: string;
      is_primary: boolean;
    }
  >("/facility-photos/upload", "POST");

  // React Query mutation for deleting photo (will be called with photo ID)
  const deletePhotoMutation = useMutation<{ ok?: boolean }, Error, string>({
    mutationFn: async (photoId: string) => {
      const response = await fetch(`/api/facility-photos/${photoId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error("Failed to delete photo");
      }
      return await response.json();
    },
  });

  const doUpload = useCallback(
    async (
      file: File,
      caption?: string,
      isPrimary = false,
    ): Promise<PhotoItem | null> => {
      try {
        if (file.size > MAX_BYTES) {
          throw new Error(t("user.fileTooLarge"));
        }

        // Process image: resize, add watermark, and optimize
        const { processImageWithWatermark } = await import(
          "@/lib/image-watermark"
        );
        const { blob, mimeType, extension } = await processImageWithWatermark(
          file,
          1600,
          0.85,
        );

        const dataUrl = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ""));
          fr.onerror = () => reject(new Error(t("user.failedToReadBlob")));
          fr.readAsDataURL(blob);
        });

        // Update filename with correct extension
        const baseName = file.name.replace(/\.[^/.]+$/, "");
        const newFileName = `${baseName}${extension}`;

        const js = await uploadMutation.mutateAsync({
          facility_id: facilityId,
          filename: newFileName,
          mime: mimeType,
          data: dataUrl,
          caption: caption || "",
          is_primary: isPrimary,
        });

        if (!js?.photo) {
          throw new Error(js?.error || t("user.uploadFailed"));
        }

        return {
          id: js.photo.id,
          url: js.photo.url,
          path: js.photo.path,
          caption: js.photo.caption,
          is_primary: js.photo.is_primary,
        };
      } catch (err: unknown) {
        console.error("Upload error:", err);
        throw err;
      }
    },
    [t, facilityId, MAX_BYTES, uploadMutation],
  );

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newFiles = Array.from(files).slice(0, maxPhotos - value.length);
    if (newFiles.length === 0) {
      toast.error(t("user.maxPhotosReached", { max: maxPhotos }));
      return;
    }

    setUploading(true);
    const newPhotos: PhotoItem[] = [];
    const tempPhotos: PhotoItem[] = [];

    // Add temporary uploading items
    for (const file of newFiles) {
      const tempPhoto: PhotoItem = {
        id: generateUUID(),
        url: URL.createObjectURL(file),
        uploading: true,
      };
      tempPhotos.push(tempPhoto);
    }

    // Update with temporary items
    onChange([...value, ...tempPhotos]);

    try {
      for (let i = 0; i < newFiles.length; i++) {
        const file = newFiles[i];
        const tempPhoto = tempPhotos[i];

        try {
          const uploaded = await doUpload(file, "", i === 0); // First photo is primary
          if (uploaded) {
            newPhotos.push(uploaded);
            // Update the temporary item
            const updatedValue = value.map((photo) =>
              photo.id === tempPhoto.id ? uploaded : photo,
            );
            onChange(updatedValue);
          }
        } catch (err: unknown) {
          console.error(`Failed to upload ${file.name}:`, err);
          const errorMessage = err instanceof Error ? err.message : String(err);
          toast.error(`${file.name}: ${errorMessage}`);
          // Remove the failed temporary item
          const updatedValue = value.filter(
            (photo) => photo.id !== tempPhoto.id,
          );
          onChange(updatedValue);
        }
      }

      if (newPhotos.length > 0) {
        toast.success(t("user.photosUploaded", { count: newPhotos.length }));
      }
    } finally {
      setUploading(false);
      try {
        (e.target as HTMLInputElement).value = "";
      } catch {}
    }
  };

  const importFromUrl = async () => {
    if (!urlInput.trim()) return;

    setUploading(true);
    try {
      // Validate URL
      new URL(urlInput);

      // For URL imports, we'll create a temporary photo item
      // In a real implementation, you might want to download and upload the image
      const newPhoto: PhotoItem = {
        id: generateUUID(),
        url: urlInput.trim(),
        is_primary: value.length === 0, // First photo is primary
      };

      onChange([...value, newPhoto]);
      setUrlInput("");
      toast.success(t("user.photoAdded"));
    } catch {
      toast.error(t("user.invalidUrl"));
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async (id: string) => {
    const photo = value.find((p) => p.id === id);
    if (photo?.path) {
      // Delete from server if it has a path (was uploaded)
      try {
        await deletePhotoMutation.mutateAsync(id);
      } catch (error) {
        console.error("Failed to delete photo from server:", error);
      }
    }
    onChange(value.filter((photo) => photo.id !== id));
  };

  const setPrimaryPhoto = async (id: string) => {
    // Update primary photo logic would go here
    // For now, just update local state
    const updatedPhotos = value.map((photo) => ({
      ...photo,
      is_primary: photo.id === id,
    }));
    onChange(updatedPhotos);
  };

  const pickFiles = () => {
    fileRef.current?.click();
  };

  const canAddMore = value.length < maxPhotos;

  return (
    <div className={cn("space-y-4", className)}>
      {/* Photo Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {value.map((photo) => (
          <div key={photo.id} className="relative group">
            <div className="aspect-square rounded-lg overflow-hidden bg-muted">
              {photo.uploading ? (
                <div className="w-full h-full flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
              ) : (
                <SecureImage
                  src={photo.url}
                  alt={photo.caption || ""}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            {/* Primary badge */}
            {photo.is_primary && !photo.uploading && (
              <div className="absolute top-2 left-2 bg-primary text-primary-foreground text-xs px-2 py-1 rounded">
                Primary
              </div>
            )}

            {/* Action buttons */}
            <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
              {!photo.is_primary && !photo.uploading && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-6 w-6 rounded-full p-0"
                  onClick={() => setPrimaryPhoto(photo.id)}
                >
                  ⭐
                </Button>
              )}
              <Button
                variant="destructive"
                size="sm"
                className="h-6 w-6 rounded-full p-0"
                onClick={() => removePhoto(photo.id)}
                disabled={photo.uploading}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ))}

        {/* Add Photo Button */}
        {canAddMore && (
          <div
            className="aspect-square rounded-lg border-2 border-dashed border-muted-foreground/25 flex items-center justify-center hover:border-muted-foreground/50 transition-colors cursor-pointer"
            onClick={pickFiles}
          >
            <div className="text-center">
              <Plus className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {t("user.addPhoto")}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Upload Controls */}
      <div className="space-y-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={onFileChange}
          disabled={!canAddMore || uploading}
        />

        <div className="flex gap-2">
          <Button
            onClick={pickFiles}
            disabled={!canAddMore || uploading}
            className="flex-1"
          >
            <Upload className="h-4 w-4 mr-2" />
            {uploading ? t("user.uploading") : t("user.uploadPhotos")}
          </Button>
        </div>

        {/* URL Import */}
        <div className="space-y-2">
          <div className="text-sm text-muted-foreground">
            {t("user.importFromUrl")}
          </div>
          <div className="flex gap-2">
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={t("user.addFileUrl")}
              disabled={!canAddMore || uploading}
            />
            <Button
              onClick={importFromUrl}
              disabled={!canAddMore || uploading || !urlInput.trim()}
            >
              {t("user.import")}
            </Button>
          </div>
        </div>

        {/* Info */}
        <div className="text-xs text-muted-foreground">
          {t("user.photosInfo", {
            current: value.length,
            max: maxPhotos,
            maxSize: "25MB",
          })}
        </div>
      </div>
    </div>
  );
}
