import { useRef, useState, useEffect } from "react";
import { MAPBOX_TOKEN } from "@/lib/mapbox";
import { distanceKm } from "@/lib/geography";
import { useTheme } from "@/context/ThemeContext";
import { useMapTheme } from "@/hooks/useMapTheme";
import { useMapClusters } from "@/hooks/useMapClusters";
import { useMapLayers } from "@/hooks/useMapLayers";
import { useMapDataSync } from "@/hooks/useMapDataSync";
import { useMarkerFallback } from "@/hooks/useMarkerFallback";
import { formatCurrency } from "@/lib/currency";
import type { Listing } from "@/stores/useListingsStore";
import type mapboxgl from "mapbox-gl";

interface UseMapInitializationProps {
  finalListings: Listing[];
  visibleListings: Listing[];
  sortedListings: Listing[];
  onListingClick: (listing: Listing) => void;
  onNearestListingsChange: (listings: Listing[]) => void;
}

export function useMapInitialization({
  finalListings,
  visibleListings,
  sortedListings,
  onListingClick,
  onNearestListingsChange,
}: UseMapInitializationProps) {
  const { actualTheme } = useTheme();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const disposingRef = useRef(false);
  const initializingRef = useRef(false);
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const mapboxRef = useRef<typeof mapboxgl | null>(null);
  const usingMarkerFallbackRef = useRef<boolean>(false);
  const progressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const setDataTimerRef = useRef<number | null>(null);
  const eventListenersRef = useRef<{
    unhandledrejection?: (ev: PromiseRejectionEvent) => void;
    error?: (ev: ErrorEvent) => void;
    resize?: () => void;
  }>({});
  const STABLE_MAP = true;

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapProvider, setMapProvider] = useState<"mapbox" | "unknown">(
    "unknown",
  );
  const [mapLoading, setMapLoading] = useState<boolean>(true);
  const [mapProgress, setMapProgress] = useState<number>(0);
  const [markerCount, setMarkerCount] = useState(0);

  // Debounce actualTheme to prevent rapid map style updates
  const [debouncedTheme, setDebouncedTheme] = useState(actualTheme);
  const themeDebounceRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (themeDebounceRef.current) clearTimeout(themeDebounceRef.current);

    themeDebounceRef.current = setTimeout(() => {
      setDebouncedTheme(actualTheme);
    }, 300);

    return () => {
      if (themeDebounceRef.current) clearTimeout(themeDebounceRef.current);
    };
  }, [actualTheme]);

  // Handle map theme changes
  useMapTheme({
    mapRef,
    mapReady,
    theme: debouncedTheme,
  });

  // Initialize map clusters
  useMapClusters({
    mapRef,
    mapboxRef,
    finalListings,
    setMarkerCount,
  });

  // Initialize map layers and interactions
  useMapLayers({
    mapRef,
    mapboxRef,
    mapReady,
    STABLE_MAP,
    finalListings,
    visibleListings,
    setMarkerCount,
    startCheckout: onListingClick,
  });

  // Use marker fallback
  useMarkerFallback({
    mapRef,
    mapboxRef,
    sortedListings,
    markersRef,
    usingMarkerFallbackRef,
    disposingRef,
    formatCurrency,
    mapReady,
  });

  // Sync map data with sorted listings
  useMapDataSync({
    mapRef,
    mapboxRef,
    sortedListings,
    mapReady,
    setMarkerCount,
    disposingRef,
    setDataTimerRef,
    STABLE_MAP,
  });

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Prevent initialization if already disposing or initializing
    if (disposingRef.current || initializingRef.current) return;

    // Clean up existing map if it exists
    if (mapRef.current) {
      try {
        const existingMap = mapRef.current;
        // Remove all event listeners first
        try {
          existingMap.off("error");
          existingMap.off("load");
          existingMap.off("moveend");
          existingMap.off("zoomend");
          existingMap.off("idle");
        } catch {}
        try {
          existingMap.remove();
        } catch (e) {
          console.warn("Failed to remove existing map:", e);
        }
        mapRef.current = null;
      } catch (e) {
        console.warn("Error cleaning up existing map:", e);
      }
    }

    // Reset initialization flags
    initializingRef.current = false;
    disposingRef.current = false;

    // Prevent multiple simultaneous initializations
    if (initializingRef.current) return;
    initializingRef.current = true;

    // Validate token presence
    const _runtimeMapboxToken = MAPBOX_TOKEN;
    if (
      typeof window !== "undefined" &&
      _runtimeMapboxToken &&
      _runtimeMapboxToken.startsWith("sk.")
    ) {
      console.warn(
        "Detected secret Mapbox token (sk.*) in VITE_MAPBOX_TOKEN; not using it in the browser. Use a public pk.* token or provide a server-side style fallback.",
      );
    }

    // Determine initial view: show all listings in cluster view
    const determineInitialView = async (): Promise<{
      center: [number, number];
      zoom: number;
    }> => {
      // Setting initial view to show all listings in cluster view

      // Try to fit all listings in view
      const listingsWithCoords = finalListings.filter(
        (x) => x.latitude !== undefined && x.longitude !== undefined,
      );

      if (listingsWithCoords.length > 0) {
        // Calculate bounds to fit all listings
        const lats = listingsWithCoords.map((l) => l.latitude as number);
        const lngs = listingsWithCoords.map((l) => l.longitude as number);

        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        const minLng = Math.min(...lngs);
        const maxLng = Math.max(...lngs);

        const centerLat = (minLat + maxLat) / 2;
        const centerLng = (minLng + maxLng) / 2;

        // Calculate appropriate zoom level based on spread
        const latDiff = maxLat - minLat;
        const lngDiff = maxLng - minLng;
        const maxDiff = Math.max(latDiff, lngDiff);

        let zoom = 4; // Default zoom for clusters
        if (maxDiff < 0.1) zoom = 8;
        else if (maxDiff < 0.5) zoom = 6;
        else if (maxDiff < 1) zoom = 5;
        else if (maxDiff < 5) zoom = 4;
        else zoom = 3;

        // Calculated view: center=[centerLng, centerLat], zoom=zoom
        return {
          center: [centerLng, centerLat],
          zoom: zoom,
        };
      }

      // Fallback to timezone-based region
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
        const region = tz.split("/")[0];
        if (/^America$/i.test(region)) {
          return { center: [-98.5795, 39.8283], zoom: 3.5 };
        }
        if (/^Europe$/i.test(region)) {
          return { center: [10.0, 50.0], zoom: 4.0 };
        }
      } catch {}

      // Final fallback
      return { center: [-122.4194, 37.7749], zoom: 10 };
    };

    let _mounted = true;
    let onMapError:
      | ((ev: {
          preventDefault?: () => void;
          error?: { name?: string; message?: string; url?: string };
          message?: string;
          url?: string;
        }) => void)
      | undefined;
    let onMapLoad: (() => void) | undefined;

    // Clear event listeners ref at start of initialization
    eventListenersRef.current = {};

    const _safeFetch = async (url: string, opts?: RequestInit) => {
      try {
        return await fetch(url, opts);
      } catch (err) {
        console.warn("safeFetch failed for", url, err);
        return null;
      }
    };

    (async () => {
      // Check if component is still mounted and container is valid
      if (!_mounted || disposingRef.current || !mapContainerRef.current) {
        initializingRef.current = false;
        return;
      }

      const view = await determineInitialView();

      // Check again after async operation
      if (!_mounted || disposingRef.current || !mapContainerRef.current) {
        initializingRef.current = false;
        return;
      }

      try {
        // Set initial nearest listings based on map center
        const lat0 = view.center[1];
        const lng0 = view.center[0];
        const candidatesInit = finalListings
          .filter(
            (l) =>
              l.latitude !== undefined &&
              l.longitude !== undefined &&
              Number.isFinite(l.latitude) &&
              Number.isFinite(l.longitude),
          )
          .map((l) => ({
            l,
            d: distanceKm(
              lat0,
              lng0,
              l.latitude as number,
              l.longitude as number,
            ),
          }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 6)
          .map((x) => x.l);
        onNearestListingsChange(candidatesInit);
        // Set initial nearest listings based on map center: candidatesInit.length
      } catch (e) {
        console.warn("Failed to set initial nearest listings:", e);
      }

      const isDark = actualTheme === "dark";
      const styleToUse: string = isDark
        ? "mapbox://styles/mapbox/navigation-night-v1"
        : "mapbox://styles/mapbox/streets-v12";
      try {
        setMapLoading(true);
        setMapProgress(0);
        if (progressTimerRef.current) clearInterval(progressTimerRef.current);
        progressTimerRef.current = setInterval(() => {
          setMapProgress((p) => (p < 90 ? Math.min(90, p + 2) : p));
        }, 120);
      } catch {}

      let map: mapboxgl.Map | null = null;
      try {
        const m = await import("mapbox-gl");
        try {
          await import("mapbox-gl/dist/mapbox-gl.css");
        } catch {}
        const mapboxgl = m.default || m;
        try {
          if (
            typeof (mapboxgl as typeof mapboxgl & { prewarm?: () => void })
              .prewarm === "function"
          ) {
            (mapboxgl as typeof mapboxgl & { prewarm: () => void }).prewarm();
          }
        } catch {}
        mapboxRef.current = mapboxgl;

        // Double-check container is still valid before creating map
        if (!mapContainerRef.current || !_mounted || disposingRef.current) {
          initializingRef.current = false;
          return;
        }

        // Clear container before creating map (mapbox-gl requires empty container)
        const container = mapContainerRef.current as HTMLElement;
        if (container && container.children.length > 0) {
          console.warn(
            "[useMapInitialization] Clearing container before map initialization",
          );
          container.innerHTML = "";
        }

        map = new mapboxgl.Map({
          container: container,
          style: styleToUse,
          center: view.center,
          zoom: view.zoom,
          attributionControl: false,
          fadeDuration: 0,
          accessToken: MAPBOX_TOKEN,
          transformRequest: (url: string) => {
            try {
              const u = new URL(url, window.location.origin);
              if (u.protocol === "http:" || u.protocol === "https:") {
                return { url: u.toString() };
              }
            } catch {}
            return { url };
          },
        });
      } catch (e) {
        console.error("mapbox dynamic import failed", e);
        setMapError("Failed to load map. Please check your Mapbox token.");
        try {
          setMapProgress(100);
          if (progressTimerRef.current) clearInterval(progressTimerRef.current);
          setTimeout(() => setMapLoading(false), 200);
        } catch {}
        initializingRef.current = false;
      }

      // Set up map event handlers
      try {
        map.on("load", () => {
          try {
            const attributionControls = map
              .getContainer()
              .querySelectorAll(".mapboxgl-ctrl-attrib");
            attributionControls.forEach((ctrl) => ctrl.remove());
          } catch (e) {
            console.warn("Failed to remove attribution:", e);
          }
        });

        setTimeout(() => {
          try {
            const attributionControls = map
              .getContainer()
              .querySelectorAll(".mapboxgl-ctrl-attrib");
            attributionControls.forEach((ctrl) => ctrl.remove());
          } catch (e) {
            console.warn("Failed to remove attribution:", e);
          }
        }, 1000);
      } catch {}

      mapRef.current = map;
      initializingRef.current = false;
      try {
        setMapReady(true);
      } catch {}

      try {
        setTimeout(() => {
          try {
            map.resize();
          } catch {}
        }, 150);
      } catch {}

      const _onResize = () => {
        try {
          if (_mounted && !disposingRef.current && mapRef.current === map) {
            map.resize();
          }
        } catch {}
      };
      eventListenersRef.current.resize = _onResize;
      window.addEventListener("resize", _onResize);

      // Set up map load and idle handlers
      try {
        map.on("load", () => {
          try {
            setMapProgress((p) => (p < 95 ? 95 : p));
          } catch {}
        });
        map.on("idle", () => {
          try {
            setMapProgress(100);
            if (progressTimerRef.current)
              clearInterval(progressTimerRef.current);
            setTimeout(() => setMapLoading(false), 200);
            try {
              [
                STABLE_MAP ? "stable-clusters" : "clusters",
                STABLE_MAP ? "stable-cluster-count" : "cluster-count",
                STABLE_MAP ? "stable-unclustered" : "unclustered-point",
              ].forEach((id) => {
                try {
                  map.setLayoutProperty(id, "visibility", "visible");
                } catch {}
                try {
                  if (
                    typeof (
                      map as mapboxgl.Map & { moveLayer?: (id: string) => void }
                    ).moveLayer === "function"
                  ) {
                    (
                      map as mapboxgl.Map & { moveLayer: (id: string) => void }
                    ).moveLayer(id);
                  }
                } catch {}
              });
            } catch {}
          } catch {}
        });

        // Fallback: if 'idle' never fires, end loading
        try {
          setTimeout(() => {
            try {
              setMapProgress(100);
              if (progressTimerRef.current)
                clearInterval(progressTimerRef.current);
              setMapLoading(false);
            } catch {}
          }, 5000);
        } catch {}
      } catch {}

      // If map failed to initialize, stop here
      if (!map) {
        try {
          setMapProvider("unknown");
        } catch {}
        try {
          setMapProgress(100);
          if (progressTimerRef.current) clearInterval(progressTimerRef.current);
          setTimeout(() => setMapLoading(false), 200);
        } catch {}
        initializingRef.current = false;
        return;
      }

      setMapProvider("mapbox");

      // Set up error handling
      let switchedToFallback = false;
      onMapError = undefined;
      onMapError = async (ev: {
        preventDefault?: () => void;
        error?: { name?: string; message?: string; url?: string };
        message?: string;
        url?: string;
      }) => {
        try {
          try {
            if (ev && ev.preventDefault) {
              ev.preventDefault();
            }
          } catch {}
          if (!_mounted || disposingRef.current) return;

          const errorUrl = String(ev?.error?.url || ev?.url || "");
          if (errorUrl.includes("api.mapbox.com") && errorUrl.includes("404")) {
            return;
          }

          const errorMsg = String(
            ev?.error?.message || ev?.message || ev || "",
          );

          // Ignore various non-critical errors
          const isAbort =
            ev &&
            ((ev.error && ev.error.name === "AbortError") ||
              (ev && ev.message && String(ev.message).includes("AbortError")) ||
              String(ev).includes("AbortError") ||
              (ev &&
                ev.error &&
                ev.error.message &&
                (String(ev.error.message).includes("signal is aborted") ||
                  String(ev.error.message).includes(
                    "signal is aborted without reason",
                  ))));
          if (isAbort) {
            return;
          }

          const is404Optional =
            errorUrl.includes("mapbox-incidents") ||
            errorUrl.includes("mapbox-traffic") ||
            errorUrl.includes("mapbox-terrain") ||
            errorUrl.includes(".vector.pbf") ||
            errorUrl.includes("mapbox.mapbox-incidents-v1") ||
            errorUrl.includes("mapbox.mapbox-traffic-v1") ||
            (errorMsg.includes("404") && errorUrl.includes("/v4/"));
          if (is404Optional) {
            return;
          }

          const isLayerError =
            errorMsg.includes("does not exist in the map") ||
            errorMsg.includes("There is no source") ||
            errorMsg.includes("There is no layer");
          if (isLayerError) {
            return;
          }

          const isTileNotFound =
            errorMsg.includes("Tile not found") ||
            errorMsg.includes("tile not found") ||
            (errorMsg.includes("404") && errorUrl.includes(".pbf")) ||
            (errorMsg.includes("404") && errorUrl.includes("api.mapbox.com")) ||
            (errorMsg.includes("404") && errorUrl.includes("/v4/"));
          if (isTileNotFound) {
            return;
          }

          if (switchedToFallback) {
            try {
              if (ev && ev.preventDefault) {
                ev.preventDefault();
              }
            } catch {}
            return;
          }

          console.warn("Map error", ev);

          if (map && map.loaded()) {
            // Map is loaded, ignoring non-critical error
            return;
          }

          setMapError(
            "Map error occurred. Map resources may be blocked or token invalid.",
          );

          if (!switchedToFallback && mapProvider === "mapbox") {
            switchedToFallback = true;
            setMapError("Mapbox error occurred");
          }
        } catch (e) {
          console.error("Map initialization error:", e);
        }
      };

      const swallowMapError = (ev: {
        preventDefault?: () => void;
        stopPropagation?: () => void;
        stopImmediatePropagation?: () => void;
      }) => {
        try {
          if (ev) {
            if (ev.preventDefault) {
              ev.preventDefault();
            }
            if (ev.stopPropagation) {
              ev.stopPropagation();
            }
            if (ev.stopImmediatePropagation) {
              ev.stopImmediatePropagation();
            }
          }
        } catch {}
      };
      map.on("error", onMapError);
      map.on("error", swallowMapError);

      // Suppress noisy mapbox fetch errors
      const _onUnhandledRejection = (ev: PromiseRejectionEvent) => {
        try {
          const reason = (ev && ev.reason) || null;
          const reasonObj = reason as { message?: string } | null;
          const msg =
            reasonObj && reasonObj.message
              ? String(reasonObj.message)
              : String(reason);
          if (
            msg.includes("Failed to fetch") ||
            msg.includes("AbortError") ||
            msg.includes("signal is aborted")
          ) {
            try {
              ev.preventDefault();
            } catch {}
            return;
          }
        } catch {}
      };
      const _onErrorEvent = (ev: ErrorEvent) => {
        try {
          const msg = ev && ev.message ? String(ev.message) : "";
          const filename = ev && ev.filename ? String(ev.filename) : "";
          const isMapboxFile = /api\.mapbox\.com|fonts\.mapbox\.com/i.test(
            filename || "",
          );
          const errorObj = ev.error as { name?: string } | null;
          const isAbortLike =
            msg.includes("Failed to fetch") ||
            msg.includes("AbortError") ||
            msg.includes("signal is aborted") ||
            errorObj?.name === "AbortError";
          if (isAbortLike || isMapboxFile) {
            try {
              ev.preventDefault();
            } catch {}
            return;
          }
        } catch {}
      };
      eventListenersRef.current.unhandledrejection = _onUnhandledRejection;
      eventListenersRef.current.error = _onErrorEvent;
      window.addEventListener("unhandledrejection", _onUnhandledRejection, {
        capture: true,
      });
      window.addEventListener("error", _onErrorEvent, { capture: true });

      onMapLoad = () => {
        try {
          setMapError(null);
        } catch {}
        try {
          const c = map.getCenter();
          const lat0 = c.lat;
          const lng0 = c.lng;

          // onMapLoad - Map center: { lat: lat0, lng: lng0 }
          // onMapLoad - Total finalListings: finalListings.length

          const candidatesInit = finalListings
            .filter(
              (l) => l.latitude !== undefined && l.longitude !== undefined,
            )
            .map((l) => ({
              l,
              d: distanceKm(
                lat0,
                lng0,
                l.latitude as number,
                l.longitude as number,
              ),
            }))
            .sort((a, b) => a.d - b.d)
            .slice(0, 6)
            .map((x) => x.l);

          // onMapLoad - Nearest listings: candidatesInit.length

          onNearestListingsChange(candidatesInit);

          // Handle checkout redirect
          try {
            const id = sessionStorage.getItem("open_checkout_listing");
            if (id) {
              const found = visibleListings.find((x) => x.id === id);
              if (found) onListingClick(found);
              sessionStorage.removeItem("open_checkout_listing");
            }
          } catch {}
        } catch {}
      };
      map.on("load", onMapLoad);
    })();

    return () => {
      try {
        _mounted = false;
      } catch {}
      disposingRef.current = true;
      initializingRef.current = false;

      // Clear timers immediately
      try {
        if (progressTimerRef.current) {
          clearInterval(progressTimerRef.current);
          progressTimerRef.current = null;
        }
      } catch {}
      try {
        if (setDataTimerRef.current) {
          cancelAnimationFrame(setDataTimerRef.current);
          setDataTimerRef.current = null;
        }
      } catch {}

      // Remove markers immediately
      try {
        markersRef.current.forEach((m) => {
          try {
            m.remove();
          } catch {}
        });
        markersRef.current = [];
      } catch {}

      // Remove event listeners immediately
      try {
        if (eventListenersRef.current.unhandledrejection) {
          window.removeEventListener(
            "unhandledrejection",
            eventListenersRef.current.unhandledrejection,
            { capture: true },
          );
        }
      } catch {}
      try {
        if (eventListenersRef.current.error) {
          window.removeEventListener("error", eventListenersRef.current.error, {
            capture: true,
          });
        }
      } catch {}
      try {
        if (eventListenersRef.current.resize) {
          window.removeEventListener(
            "resize",
            eventListenersRef.current.resize,
          );
        }
      } catch {}

      // Clear the ref
      eventListenersRef.current = {};

      // Clean up map
      const map = mapRef.current;
      if (map) {
        try {
          // Remove all event listeners
          try {
            if (map.off) {
              map.off("error", onMapError);
              map.off("load", onMapLoad);
              map.off("moveend");
              map.off("zoomend");
              map.off("idle");
              // Remove all listeners as a safety measure
              map.off();
            }
          } catch {}

          // Stop any ongoing animations
          try {
            if (
              typeof (map as mapboxgl.Map & { stop?: () => void }).stop ===
              "function"
            ) {
              (map as mapboxgl.Map & { stop: () => void }).stop();
            }
          } catch {}

          // Remove map - use requestAnimationFrame to avoid interrupting in-flight operations
          requestAnimationFrame(() => {
            try {
              if (mapRef.current === map) {
                map.remove();
                mapRef.current = null;
              }
            } catch {
              // Ignore errors during cleanup
            }
          });
        } catch {
          // Ignore cleanup errors
        }
      }

      // Reset state after a short delay to ensure cleanup completes
      setTimeout(() => {
        try {
          setMapReady(false);
          disposingRef.current = false;
          initializingRef.current = false;
          if (mapRef.current === map) {
            mapRef.current = null;
          }
          mapboxRef.current = null;
          userMarkerRef.current = null;
        } catch {}
      }, 100);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only initialize map once on mount

  return {
    mapContainerRef,
    mapRef,
    mapboxRef,
    userMarkerRef,
    mapReady,
    mapError,
    mapLoading,
    mapProgress,
    markerCount,
    disposingRef,
  };
}
