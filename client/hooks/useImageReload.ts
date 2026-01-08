import { useState, useEffect } from "react";
import { clearImageCache } from "@/components/ui/SecureImage";

interface UseImageReloadProps {
  listingsLength: number;
  loading: boolean;
  loadPage: (page: number) => void;
  refreshListings: () => void;
}

export function useImageReload({
  listingsLength,
  loading,
  loadPage,
  refreshListings,
}: UseImageReloadProps) {
  const [imageReloadKey, setImageReloadKey] = useState(0);
  const [isRefetching, setIsRefetching] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(true);

  // Force reload images when returning to the home page
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // Page became visible, force reload images
        clearImageCache();
        setImageReloadKey((prev) => prev + 1);
        // Also reload data when page becomes visible if no listings or loading is false
        if (listingsLength === 0 && !loading) {
          loadPage(1);
        }
      }
    };

    const handleFocus = () => {
      // Page gained focus, force reload images
      clearImageCache();
      setImageReloadKey((prev) => prev + 1);
      // Also reload data when window gains focus if no listings or loading is false
      if (listingsLength === 0 && !loading) {
        loadPage(1);
      }
    };

    // Force reload images when component mounts (when returning to page)
    clearImageCache();
    setImageReloadKey((prev) => prev + 1);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [listingsLength, loading, loadPage]);

  // Force reload images when listings change
  useEffect(() => {
    if (listingsLength > 0) {
      clearImageCache();
      setImageReloadKey((prev) => prev + 1);
    }
  }, [listingsLength]);

  // Load data on component mount if no listings
  useEffect(() => {
    if (listingsLength === 0 && !loading) {
      loadPage(1);
    }
  }, [listingsLength, loading, loadPage]);

  // Full page reload handler - completely reset everything when navigating to home
  useEffect(() => {
    const handleLocationChange = () => {
      if (window.location.pathname === "/") {
        // Home page navigation detected - performing full reload

        // Clear image cache only
        clearImageCache();

        // Reset all local state
        setImageReloadKey((prev) => prev + 1);
        setIsRefetching(true);

        // Force data refresh without clearing all caches
        refreshListings();

        // Reset refetching flag after a short delay
        setTimeout(() => {
          setIsRefetching(false);
        }, 1000);
      }
    };

    // Listen for navigation changes
    window.addEventListener("popstate", handleLocationChange);

    // Check on mount
    handleLocationChange();

    return () => {
      window.removeEventListener("popstate", handleLocationChange);
    };
  }, [refreshListings]);

  // Additional effect to ensure data is loaded when component mounts
  useEffect(() => {
    // Force data refresh when component mounts (navigation back to home)
    // Only load if we don't have listings and we're not already loading
    if (listingsLength === 0 && !loading) {
      // Component mount: Loading initial data
      loadPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty dependency array - only run on mount

  // Fallback: if no data after 3 seconds, try refreshListings
  useEffect(() => {
    if (listingsLength === 0 && !loading) {
      const timeout = setTimeout(() => {
        // Fallback: Trying refreshListings after timeout
        refreshListings();
      }, 3000);

      return () => clearTimeout(timeout);
    }
  }, [listingsLength, loading, refreshListings]);

  // Hide skeleton when data is loaded
  useEffect(() => {
    if (listingsLength > 0) {
      const timeout = setTimeout(() => {
        setShowSkeleton(false);
      }, 300); // Small delay to ensure smooth transition

      return () => clearTimeout(timeout);
    }
  }, [listingsLength]);

  // Show skeleton only for initial data loading
  useEffect(() => {
    if (loading && listingsLength === 0) {
      setShowSkeleton(true);
    }
  }, [loading, listingsLength]);

  // Force reload images when filters change (with debounce)
  const triggerImageReload = () => {
    const timeoutId = setTimeout(() => {
      setImageReloadKey((prev) => prev + 1);
    }, 300); // 300ms debounce

    return () => clearTimeout(timeoutId);
  };

  return {
    imageReloadKey,
    setImageReloadKey,
    isRefetching,
    showSkeleton,
    triggerImageReload,
  };
}
