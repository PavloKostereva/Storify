import React, { useCallback, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import SecureImage from "@/components/ui/SecureImage";
import { processImageWithWatermark } from "@/lib/image-watermark";
import { useApiMutation } from "@/hooks/useApiQuery";

type Props = {
  value?: string;
  previewUrl?: string | null;
  onChange: (storagePath: string | null, signedUrl?: string | null) => void;
};

export default function ImageUploader({ value, previewUrl, onChange }: Props) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [imgPreview, setImgPreview] = useState<string | null>(
    previewUrl || (value && value.startsWith("http") ? value : null),
  );
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState("");

  const MAX_BYTES = 25 * 1024 * 1024; // 25MB

  // React Query mutation for uploading image
  interface UploadResponse {
    path?: string;
    url?: string;
    error?: string;
    message?: string;
  }

  const uploadMutation = useApiMutation<
    UploadResponse,
    { filename: string; mime: string; data: string }
  >("/upload-listing-photo", "POST", {
    onSuccess: (js) => {
      if (js && js.error) {
        throw new Error(js.error || js.message || t("user.uploadFailed"));
      }

      // js.path (storage path) and js.url (signed preview)
      const path = (js && js.path) || null;
      const url = (js && js.url) || null;
      setImgPreview(url || (path && path.startsWith("http") ? path : null));
      onChange(path, url);
      toast.success(t("user.imageUploadedSecurely"));
      setUploading(false);
      try {
        if (fileRef.current) fileRef.current.value = "";
      } catch {}
    },
    onError: (err) => {
      console.error(err);
      const errorMessage = err instanceof Error ? err.message : "";
      toast.error(t("user.imageUploadFailed", { error: errorMessage }));
      setUploading(false);
      try {
        if (fileRef.current) fileRef.current.value = "";
      } catch {}
    },
  });

  const doUpload = useCallback(
    async (file: File) => {
      setUploading(true);
      try {
        if (file.size > MAX_BYTES) throw new Error(t("user.fileTooLarge"));
        // Process image: resize, add watermark, and optimize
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

        await uploadMutation.mutateAsync({
          filename: newFileName,
          mime: mimeType,
          data: dataUrl,
        });
      } catch (err: unknown) {
        console.error(err);
        const errorMessage = err instanceof Error ? err.message : "";
        toast.error(t("user.imageUploadFailed", { error: errorMessage }));
        setUploading(false);
        try {
          if (fileRef.current) fileRef.current.value = "";
        } catch {}
      }
    },
    [onChange, MAX_BYTES, t, uploadMutation],
  );

  const onFile = useCallback(
    (file?: File) => {
      if (!file) return;
      doUpload(file);
    },
    [doUpload],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) onFile(f);
    },
    [onFile],
  );

  const pickFile = useCallback(() => {
    fileRef.current?.click();
  }, []);

  const remove = useCallback(() => {
    setImgPreview(null);
    onChange(null, null);
  }, [onChange]);

  const importFromUrl = useCallback(
    async (url?: string) => {
      const target = url || urlInput;
      if (!target) return toast.error(t("user.provideImageUrl"));
      setUploading(true);
      try {
        const resp = await fetch(target);
        if (!resp.ok) throw new Error(t("user.failedToFetchUrl"));
        const blob = await resp.blob();
        if (blob.size > MAX_BYTES)
          throw new Error(t("user.remoteFileTooLarge"));
        const urlParts = target.split("/");
        const fname =
          urlParts[urlParts.length - 1] || `imported_${Date.now()}.jpg`;
        const file = new File([blob], fname, {
          type: blob.type || "image/jpeg",
        });
        await doUpload(file);
        setUrlInput("");
      } catch (e: unknown) {
        console.error(e);
        const errorMessage = e instanceof Error ? e.message : "";
        toast.error(t("user.importFailed", { error: errorMessage }));
      } finally {
        setUploading(false);
      }
    },
    [urlInput, doUpload, MAX_BYTES, t],
  );

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className="rounded-md border border-dashed border-input bg-muted/10 p-4"
      >
        <div className="flex items-center gap-4">
          <div className="relative flex items-center justify-center h-32 w-52 overflow-hidden rounded-md bg-black/10">
            {imgPreview ? (
              <SecureImage
                src={imgPreview}
                alt="preview"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="p-3 text-sm text-muted-foreground text-center">
                <div className="mb-2">
                  {t("user.dragAndDropOrChoose")}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={pickFile}
                  >
                    {t("user.chooseFile")}
                  </button>{" "}
                  {t("user.toUpload")}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t("user.maximumSize")}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col flex-1 gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files && e.target.files[0];
                if (f) onFile(f);
              }}
            />
            <div className="flex gap-2">
              <Button
                onClick={pickFile}
                disabled={uploading || uploadMutation.isPending}
              >
                {uploading || uploadMutation.isPending
                  ? t("user.uploading")
                  : t("user.upload")}
              </Button>
              <Button
                variant="outline"
                onClick={remove}
                disabled={uploading || uploadMutation.isPending || !imgPreview}
              >
                {t("user.remove")}
              </Button>
            </div>

            <div className="mt-2">
              <div className="text-sm text-muted-foreground mb-2">
                {t("user.importFromUrl")}
              </div>
              <div className="flex gap-2">
                <Input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={t("user.addFileUrl")}
                />
                <Button
                  onClick={() => importFromUrl()}
                  disabled={uploading || uploadMutation.isPending}
                >
                  {uploading || uploadMutation.isPending
                    ? t("user.uploading")
                    : t("user.import")}
                </Button>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  if (imgPreview) window.open(imgPreview, "_blank");
                }}
                disabled={!imgPreview}
              >
                {t("user.open")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
