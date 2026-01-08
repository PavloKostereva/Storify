import { useEffect } from "react";
import type maplibregl from "maplibre-gl";

interface UseMapThemeProps {
  mapRef: React.RefObject<maplibregl.Map | null>;
  mapReady: boolean;
  theme: "light" | "dark";
}

/**
 * Hook to manage Mapbox map theme changes without recreating the map instance.
 * Updates the map style dynamically when theme changes.
 */
export function useMapTheme({ mapRef, mapReady, theme }: UseMapThemeProps) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    let styleLoadHandler: (() => void) | null = null;

    try {
      const isDark = theme === "dark";
      const newStyle = isDark
        ? "mapbox://styles/mapbox/navigation-night-v1"
        : "mapbox://styles/mapbox/streets-v12";

      // Get current style URL to avoid unnecessary updates
      let currentStyleUrl = "";
      try {
        const currentStyle = map.getStyle();
        // sprite can be a string or array, convert to string for comparison
        const sprite = currentStyle?.sprite;
        if (typeof sprite === "string") {
          currentStyleUrl = sprite;
        } else if (
          Array.isArray(sprite) &&
          sprite.length > 0 &&
          typeof sprite[0] === "object" &&
          sprite[0] !== null &&
          "url" in sprite[0]
        ) {
          currentStyleUrl = String((sprite[0] as { url: string }).url);
        } else {
          currentStyleUrl = "";
        }
      } catch {
        // Style not ready yet, skip update
        return;
      }

      // Only update if the style is actually different
      const needsUpdate = isDark
        ? !currentStyleUrl.includes("navigation-night")
        : !currentStyleUrl.includes("streets");

      if (needsUpdate) {
        // Preserve current view
        const center = map.getCenter();
        const zoom = map.getZoom();
        const bearing = map.getBearing();
        const pitch = map.getPitch();

        // Update style
        map.setStyle(newStyle);

        // Restore view and re-add sources/layers after style loads
        styleLoadHandler = () => {
          try {
            map.setCenter(center);
            map.setZoom(zoom);
            map.setBearing(bearing);
            map.setPitch(pitch);

            // Trigger a resize to ensure proper rendering
            setTimeout(() => {
              try {
                map.resize();
              } catch {}
            }, 100);

            // Re-add data sources and layers (they're handled by useMapClusters hook)
            // The hook will detect the missing source and re-add it
          } catch (e) {
            console.warn("Error restoring map view after style change:", e);
          }
        };
        map.once("style.load", styleLoadHandler);
      }
    } catch (e) {
      console.warn("Error updating map style:", e);
    }

    // Cleanup: remove style.load listener if component unmounts before it fires
    return () => {
      try {
        if (map && styleLoadHandler) {
          map.off("style.load", styleLoadHandler);
        }
      } catch {}
    };
  }, [theme, mapReady, mapRef]);
}
