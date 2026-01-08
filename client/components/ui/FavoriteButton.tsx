import { Heart, Loader2 } from "lucide-react";
import { useFavorites } from "@/context/FavoritesContext";
import { Listing } from "@/stores/useListingsStore";
import { cn } from "@/lib/utils";
import { useState, useMemo, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { LoginPromptDialog } from "@/components/auth/LoginPromptDialog";
import { toast } from "sonner";

interface FavoriteButtonProps {
  listing: Listing;
  size?: "xs" | "sm" | "default" | "lg";
  className?: string;
}

export function FavoriteButton({
  listing,
  size = "default",
  className,
}: FavoriteButtonProps) {
  const {
    isFavorite,
    addToFavorites,
    removeFromFavorites,
    loading: _loading,
  } = useFavorites();
  const [isToggling, setIsToggling] = useState(false);
  const [showLoginDialog, setShowLoginDialog] = useState(false);
  const { user, setOpenAuth: _setOpenAuth } = useAuth();
  const isFavorited = isFavorite(listing.id);

  // Check if user is trying to favorite their own listing
  const isOwnListing = useMemo(() => {
    if (!user?.email || !listing.ownerEmail) return false;
    return (
      user.email.toLowerCase().trim() ===
      listing.ownerEmail.toLowerCase().trim()
    );
  }, [user?.email, listing.ownerEmail]);

  const handleToggle = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();

      if (isToggling) {
        return;
      }

      // Check if user is authenticated
      if (!user) {
        setShowLoginDialog(true);
        return;
      }

      // Check if user is trying to add their own listing to favorites
      if (!isFavorited && isOwnListing) {
        toast.error(
          "You cannot add your own listing to favorites. Please choose a different storage.",
        );
        return;
      }

      setIsToggling(true);
      try {
        if (isFavorited) {
          await removeFromFavorites(listing.id);
        } else {
          await addToFavorites(listing);
        }
      } catch (error) {
        console.error("❌ Failed to toggle favorite:", error);
      } finally {
        setIsToggling(false);
      }
    },
    [
      isToggling,
      user,
      isFavorited,
      isOwnListing,
      listing.id,
      removeFromFavorites,
      addToFavorites,
    ],
  );

  const sizeClasses = {
    xs: "h-5 w-5",
    sm: "h-7 w-7",
    default: "h-9 w-9",
    lg: "h-11 w-11",
  };

  const iconSizeClasses = {
    xs: "h-3 w-3",
    sm: "h-4 w-4",
    default: "h-5 w-5",
    lg: "h-6 w-6",
  };

  const isLoading = isToggling; // allow toggling even while favorites list is loading

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleToggle(e as unknown as React.MouseEvent);
      }
    },
    [handleToggle],
  );

  return (
    <>
      <span
        role="button"
        tabIndex={isOwnListing && !isFavorited ? -1 : 0}
        onClick={handleToggle}
        onKeyDown={onKeyDown}
        aria-disabled={isLoading || (isOwnListing && !isFavorited)}
        className={cn(
          "rounded-full inline-flex items-center justify-center transition-colors hover:bg-background/80 focus:outline-none focus:ring-2 focus:ring-red-500/20",
          isLoading && "opacity-50 cursor-not-allowed",
          isOwnListing && !isFavorited && "opacity-50 cursor-not-allowed",
          sizeClasses[size],
          isFavorited
            ? "text-red-500 hover:text-red-600"
            : "text-muted-foreground hover:text-red-500",
          className,
        )}
        aria-label={
          isOwnListing && !isFavorited
            ? "Cannot add your own listing to favorites"
            : isFavorited
              ? "Remove from favorites"
              : "Add to favorites"
        }
        title={
          isOwnListing && !isFavorited
            ? "You cannot add your own listing to favorites"
            : undefined
        }
      >
        {isLoading ? (
          <Loader2 className={cn(iconSizeClasses[size], "animate-spin")} />
        ) : (
          <Heart
            className={cn(iconSizeClasses[size], isFavorited && "fill-current")}
          />
        )}
      </span>

      <LoginPromptDialog
        open={showLoginDialog}
        onOpenChange={setShowLoginDialog}
      />
    </>
  );
}
