import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import SecureImage from "@/components/ui/SecureImage";

type PhotoGalleryProps = {
  photos: string[];
  className?: string;
  maxThumbnails?: number;
};

export default function PhotoGallery({
  photos,
  className,
  maxThumbnails = 4,
}: PhotoGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  // Filter out invalid/empty URLs
  const validPhotos =
    photos?.filter(
      (photo) =>
        photo &&
        typeof photo === "string" &&
        photo.trim() !== "" &&
        photo !== "/placeholder.svg" &&
        !photo.includes("blob:"), // Filter out blob URLs that might be invalid
    ) || [];

  if (!validPhotos || validPhotos.length === 0) {
    return (
      <div className="w-full h-64 bg-gray-100 rounded-lg flex items-center justify-center">
        <p className="text-gray-500">No photos available</p>
      </div>
    );
  }

  const visiblePhotos = validPhotos.slice(0, maxThumbnails);
  const hasMore = validPhotos.length > maxThumbnails;

  const openGallery = (index: number) => {
    setSelectedIndex(index);
    setIsOpen(true);
  };

  const closeGallery = () => {
    setIsOpen(false);
    setSelectedIndex(null);
  };

  const nextPhoto = () => {
    if (selectedIndex !== null) {
      setSelectedIndex((selectedIndex + 1) % validPhotos.length);
    }
  };

  const prevPhoto = () => {
    if (selectedIndex !== null) {
      setSelectedIndex(
        selectedIndex === 0 ? validPhotos.length - 1 : selectedIndex - 1,
      );
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") closeGallery();
    if (e.key === "ArrowLeft") prevPhoto();
    if (e.key === "ArrowRight") nextPhoto();
  };

  return (
    <>
      <div className={cn("grid gap-2", className)}>
        {/* Main photo */}
        <div
          className="aspect-video rounded-lg overflow-hidden cursor-pointer bg-muted"
          onClick={() => openGallery(0)}
        >
          <SecureImage
            src={photos[0]}
            alt=""
            className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
          />
        </div>

        {/* Thumbnails */}
        {photos.length > 1 && (
          <div className="grid grid-cols-4 gap-2">
            {visiblePhotos.slice(1).map((photo, index) => (
              <div
                key={index + 1}
                className="aspect-video rounded-md overflow-hidden cursor-pointer bg-muted"
                onClick={() => openGallery(index + 1)}
              >
                <SecureImage
                  src={photo}
                  alt=""
                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                />
              </div>
            ))}

            {/* More photos indicator */}
            {hasMore && (
              <div
                className="aspect-video rounded-md overflow-hidden cursor-pointer bg-muted flex items-center justify-center text-sm font-medium text-muted-foreground hover:bg-muted/80 transition-colors"
                onClick={() => openGallery(maxThumbnails)}
              >
                +{photos.length - maxThumbnails}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full-screen gallery modal */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          className="max-w-4xl max-h-[90vh] p-0 bg-black/95 border-none [&>button]:bg-black/70 [&>button]:text-white [&>button]:hover:bg-black/90 [&>button]:border [&>button]:border-white/30 [&>button]:shadow-lg"
          onKeyDown={handleKeyDown}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Photo Gallery</DialogTitle>
            <DialogDescription>
              View and navigate through listing photos
            </DialogDescription>
          </DialogHeader>

          <div className="relative">
            {/* Main image */}
            {selectedIndex !== null && (
              <div className="relative">
                <SecureImage
                  src={validPhotos[selectedIndex]}
                  alt=""
                  className="w-full h-auto max-h-[80vh] object-contain"
                />

                {/* Navigation buttons */}
                {photos.length > 1 && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/20"
                      onClick={prevPhoto}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/20"
                      onClick={nextPhoto}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </>
                )}

                {/* Photo counter */}
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/50 text-white px-3 py-1 rounded-full text-sm">
                  {selectedIndex + 1} / {validPhotos.length}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
