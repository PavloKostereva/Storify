import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import { MAPBOX_TOKEN } from "@/lib/mapbox";
// mapbox assets are lazy-loaded at runtime to improve initial load performance
import { geocodeAddress } from "@/lib/geocode";
import { OSM_STYLE } from "@/lib/osm-style";
import { useListings, type Listing } from "@/stores/useListingsStore";
import { useTranslation } from "react-i18next";
import SecureImage from "@/components/ui/SecureImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AvailableListingCard } from "@/components/browse/AvailableListingCard";
import { UnitRow, type UnitOption } from "@/components/browse/UnitRow";
import { formatCurrency } from "@/lib/currency";
import { distanceKm } from "@/lib/geography";
import { useNavigate } from "react-router-dom";
import { Check, MapPin, Phone, Mail, Globe } from "lucide-react";
import { toast } from "sonner";
import type maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";

interface GeocodeSuggestion {
  id?: string;
  place_name?: string;
  text: string;
  center?: [number, number];
  [key: string]: unknown;
}

interface ClusterItem {
  type: "marker" | "cluster";
  data: Listing;
  lat: number;
  lng: number;
  count: number;
}

interface WindowWithHandlers {
  _onUnhandledRejectionB?: (ev: PromiseRejectionEvent) => void;
  _onErrorEventB?: (ev: ErrorEvent) => void;
  requestAnimationFrame?: typeof requestAnimationFrame;
}

const safeFetch = async (url: string, opts?: RequestInit) => {
  try {
    return await fetch(url, opts);
  } catch (err) {
    console.warn("safeFetch failed for", url, err);
    return null;
  }
};

export default function Browse() {
  const { t } = useTranslation();
  const { listings } = useListings();
  const navigate = useNavigate();

  // Search + filters state (searchTerm powers suggestions)
  const [searchTerm, setSearchTerm] = useState("");
  const [unitsNearMe, setUnitsNearMe] = useState(false);
  const [priceSort, setPriceSort] = useState<"asc" | "desc" | "none">("none");
  const [sizeFilter, setSizeFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [labelFilter, setLabelFilter] = useState<string>("all");

  // Map refs and runtime state
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const mapboxRef = useRef<typeof maplibregl | null>(null);
  const [center] = useState<{ lat: number; lng: number } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [_mapProvider, setMapProvider] = useState<"mapbox" | "osm" | "unknown">(
    "unknown",
  );
  const mapProviderRef = useRef<"mapbox" | "osm" | "unknown">("unknown");
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState<boolean>(true);
  const [mapProgress, setMapProgress] = useState<number>(0);
  const progressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [markerCount, setMarkerCount] = useState(0);
  const disposingRef = useRef(false);
  const [_clusters, setClusters] = useState<ClusterItem[]>([]);
  const [_showClusters, _setShowClusters] = useState(true);

  // suggestions + helper state
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchDebounceRef = useRef<number | null>(null);

  const [_nearestListings, setNearestListings] = useState<Listing[]>([]);
  const [findingNearby, setFindingNearby] = useState(false);

  const visible = useMemo(() => listings, [listings]);

  const calculateDistance = (
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ) => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const createClusters = useCallback((listings: Listing[], zoom: number) => {
    if (!listings || listings.length === 0) return [];

    const isValidCoordinate = (
      lat: number | undefined,
      lng: number | undefined,
    ) => {
      return (
        lat !== undefined &&
        lng !== undefined &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      );
    };

    if (zoom >= 12) {
      return listings
        .filter((listing) =>
          isValidCoordinate(listing.latitude, listing.longitude),
        )
        .map((listing) => ({
          type: "marker" as const,
          data: listing,
          lat: listing.latitude!,
          lng: listing.longitude!,
          count: 1,
        }));
    }

    const clusters: ClusterItem[] = [];
    const processed = new Set<string>();

    listings.forEach((listing) => {
      if (!isValidCoordinate(listing.latitude, listing.longitude)) return;

      const key = `${listing.latitude},${listing.longitude}`;
      if (processed.has(key)) return;

      // Find nearby listings within cluster radius
      const clusterRadius =
        zoom < 4 ? 5 : zoom < 6 ? 3 : zoom < 8 ? 2 : zoom < 10 ? 1 : 0.5; // km
      const nearbyListings = listings.filter((other) => {
        if (!isValidCoordinate(other.latitude, other.longitude)) return false;
        const distance = calculateDistance(
          listing.latitude!,
          listing.longitude!,
          other.latitude!,
          other.longitude!,
        );
        return distance <= clusterRadius;
      });

      nearbyListings.forEach((nearby) => {
        const nearbyKey = `${nearby.latitude},${nearby.longitude}`;
        processed.add(nearbyKey);
      });

      if (nearbyListings.length === 1) {
        clusters.push({
          type: "marker",
          data: listing,
          lat: listing.latitude!,
          lng: listing.longitude!,
          count: 1,
        });
      } else {
        const avgLat =
          nearbyListings.reduce((sum, l) => sum + l.latitude!, 0) /
          nearbyListings.length;
        const avgLng =
          nearbyListings.reduce((sum, l) => sum + l.longitude!, 0) /
          nearbyListings.length;

        if (isValidCoordinate(avgLat, avgLng) && nearbyListings.length > 0) {
          clusters.push({
            type: "cluster" as const,
            data: nearbyListings[0],
            lat: avgLat,
            lng: avgLng,
            count: nearbyListings.length,
          });
        }
      }
    });

    return clusters;
  }, []);

  // precompute a listing ordering based on current map center and sorting
  const nearSorted: Listing[] = useMemo(() => {
    const base = [...visible];
    if (center) {
      base.sort((a, b) => {
        const da =
          a.latitude !== undefined && a.longitude !== undefined
            ? distanceKm(center.lat, center.lng, a.latitude, a.longitude)
            : Number.MAX_SAFE_INTEGER;
        const db =
          b.latitude !== undefined && b.longitude !== undefined
            ? distanceKm(center.lat, center.lng, b.latitude, b.longitude)
            : Number.MAX_SAFE_INTEGER;
        return da - db;
      });
    }
    if (priceSort !== "none")
      base.sort((a, b) =>
        priceSort === "asc"
          ? a.pricePerDay - b.pricePerDay
          : b.pricePerDay - a.pricePerDay,
      );
    return base;
  }, [visible, center, priceSort]);

  // determine initial view (geolocation > timezone > listings > SF fallback)
  const determineInitialView = async (): Promise<{
    center: [number, number];
    zoom: number;
  }> => {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error("No geolocation"));
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: 5000,
        });
      });
      return { center: [pos.coords.longitude, pos.coords.latitude], zoom: 8 };
    } catch {
      // timezone-based
    }
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      const region = tz.split("/")[0];
      if (/^America$/i.test(region))
        return { center: [-98.5795, 39.8283], zoom: 3.5 };
      if (/^Europe$/i.test(region)) return { center: [10.0, 50.0], zoom: 4.0 };
    } catch {}

    const first = visible.find(
      (x) => x.latitude !== undefined && x.longitude !== undefined,
    );
    if (first)
      return {
        center: [first.longitude as number, first.latitude as number],
        zoom: 8,
      };
    return { center: [-122.4194, 37.7749], zoom: 8 };
  };

  // initialize map with robust style fallback and provider detection
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (!MAPBOX_TOKEN && !mapRef.current) {
      // we'll rely on server fallback when no token
    }
    if (mapRef.current) return;

    let _mounted = true;

    // Hoist handlers so cleanup can detach them
    let mapErrorHandler:
      | ((ev: {
          preventDefault?: () => void;
          error?: { name?: string; message?: string; stack?: string };
          message?: string;
        }) => void)
      | null = null;
    let mapLoadHandler: (() => void) | null = null;

    (async () => {
      const view = await determineInitialView();

      let styleToUse: StyleSpecification = OSM_STYLE;

      // Use inline fallback style to avoid a network roundtrip
      styleToUse = OSM_STYLE;
      try {
        setMapLoading(true);
        setMapProgress(0);
        if (progressTimerRef.current) clearInterval(progressTimerRef.current);
        progressTimerRef.current = setInterval(() => {
          setMapProgress((p) => (p < 90 ? Math.min(90, p + 2) : p));
        }, 120);
      } catch {}

      // Lazy-load MapLibre GL and its CSS to reduce initial payload
      let map: maplibregl.Map | null = null;
      try {
        const m = await import("maplibre-gl");
        try {
          await import("maplibre-gl/dist/maplibre-gl.css");
        } catch {}
        const maplibregl = m.default || m;
        mapboxRef.current = maplibregl;

        map = new maplibregl.Map({
          container: mapContainerRef.current as HTMLElement,
          style: styleToUse,
          center: view.center,
          zoom: view.zoom,
          attributionControl: false,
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
        try {
          map.addControl(
            new maplibregl.AttributionControl({ compact: true }),
            "bottom-right",
          );
        } catch {}
        mapRef.current = map;
      } catch (err) {
        console.warn("mapbox dynamic import failed (Browse)", err);
        try {
          setMapProgress(100);
          if (progressTimerRef.current) clearInterval(progressTimerRef.current);
          setTimeout(() => setMapLoading(false), 200);
        } catch {}
      }
      try {
        setMapReady(true);
      } catch {}

      setMapProvider("osm");
      mapProviderRef.current = "osm";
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
          } catch {}
        });
      } catch {}

      // Named handlers so we can detach them during cleanup and avoid async setStyle after unmount
      let switchedToFallback = false;
      mapErrorHandler = async (ev: {
        preventDefault?: () => void;
        error?: { name?: string; message?: string; stack?: string };
        message?: string;
      }) => {
        try {
          // Always suppress default console logging for map error events
          try {
            if (ev && ev.preventDefault) {
              ev.preventDefault();
            }
          } catch {}
          if (!_mounted || disposingRef.current) {
            return;
          }
          // Ignore benign abort errors from internal tile fetch cancellations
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
          if (switchedToFallback || mapProviderRef.current === "osm") {
            try {
              if (ev && ev.preventDefault) {
                ev.preventDefault();
              }
            } catch {}
            return; // suppress after switching
          }
          console.warn("Map error", ev);
          setMapError(
            "Map error occurred. Map resources may be blocked or token invalid.",
          );
          if (!switchedToFallback && mapProviderRef.current === "mapbox") {
            switchedToFallback = true;
            try {
              if (!_mounted) return;
              const sresp = await safeFetch("/api/map-style");
              if (!_mounted) return;
              if (sresp && sresp.ok) {
                const styleJson = await sresp.json();
                try {
                  if (!_mounted || disposingRef.current) return;
                  if (mapRef.current !== map) return;
                  try {
                    map.setStyle(styleJson);
                  } catch (setErr) {
                    console.warn(
                      "setStyle failed (likely map disposed):",
                      setErr,
                    );
                  }
                } catch {}
                setMapProvider("osm");
                mapProviderRef.current = "osm";
                try {
                  map.on("idle", () => {
                    try {
                      setMapProgress(100);
                      if (progressTimerRef.current)
                        clearInterval(progressTimerRef.current);
                      setTimeout(() => setMapLoading(false), 200);
                    } catch {}
                  });
                } catch {}
                setMapError(null);
                if (toast.success) {
                  toast.success(
                    "Switched to OpenStreetMap fallback due to map errors.",
                  );
                }
              }
            } catch (inner) {
              console.error("Failed to switch to fallback style", inner);
            }
          }
        } catch (e) {
          console.error(e);
        }
      };

      mapLoadHandler = () => {
        try {
          setMapError(null);
        } catch {}
        try {
          const c = map.getCenter();
          const lat0 = c.lat;
          const lng0 = c.lng;
          const candidatesInit = visible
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
          setNearestListings(candidatesInit);
        } catch {}
      };

      // Attach handlers
      try {
        const swallowMapError = (ev: { preventDefault?: () => void }) => {
          try {
            if (ev && ev.preventDefault) {
              ev.preventDefault();
            }
          } catch {}
        };
        map.on("error", mapErrorHandler);
        map.on("error", swallowMapError);
      } catch {}
      try {
        map.on("load", mapLoadHandler);
        map.on("idle", () => {
          setTimeout(() => {
            if (mapRef.current === map) {
              const finalListings = visible.filter(
                (l) => l.latitude !== undefined && l.longitude !== undefined,
              );
              const zoom = map.getZoom();
              const clusters = createClusters(finalListings, zoom);
              setClusters(clusters);
            }
          }, 200);
        });
      } catch {}

      // Suppress noisy mapbox-related unhandled rejections/errors in this view
      const _onUnhandledRejectionB = (ev: PromiseRejectionEvent) => {
        try {
          const reason = (ev && ev.reason) || null;
          const reasonObj = reason as {
            message?: string;
            stack?: string;
          } | null;
          const msg =
            reasonObj && reasonObj.message
              ? String(reasonObj.message)
              : String(reason);
          const _stack =
            reasonObj && reasonObj.stack ? String(reasonObj.stack) : "";
          if (
            msg.includes("Failed to fetch") ||
            msg.includes("AbortError") ||
            msg.includes("signal is aborted") ||
            msg.includes("_leaflet_pos") ||
            msg.includes("Cannot read properties of undefined")
          ) {
            try {
              ev.preventDefault();
            } catch {}
            return;
          }
        } catch {}
      };
      const _onErrorEventB = (ev: ErrorEvent) => {
        try {
          const msg = ev && ev.message ? String(ev.message) : "";
          const _filename = ev && ev.filename ? String(ev.filename) : "";
          if (
            msg.includes("Failed to fetch") ||
            msg.includes("AbortError") ||
            msg.includes("signal is aborted") ||
            msg.includes("_leaflet_pos") ||
            msg.includes("Cannot read properties of undefined")
          ) {
            try {
              ev.preventDefault();
            } catch {}
            return;
          }
        } catch {}
      };
      (window as WindowWithHandlers)._onUnhandledRejectionB =
        _onUnhandledRejectionB;
      (window as WindowWithHandlers)._onErrorEventB = _onErrorEventB;
      window.addEventListener("unhandledrejection", _onUnhandledRejectionB);
      window.addEventListener("error", _onErrorEventB);
    })();

    return () => {
      try {
        _mounted = false;
        disposingRef.current = true;
      } catch {}

      // remove markers
      try {
        markersRef.current.forEach((m) => {
          try {
            if (m && typeof m.remove === "function") {
              m.remove();
            }
          } catch (e) {
            // Ignore errors when removing markers that may already be removed
            const errorMsg = e instanceof Error ? e.message : String(e);
            if (
              !errorMsg.includes("_leaflet_pos") &&
              !errorMsg.includes("Cannot read")
            ) {
              console.warn("Error removing marker:", e);
            }
          }
        });
      } catch {}
      markersRef.current = [];

      // detach map handlers and remove global suppressors
      try {
        const m = mapRef.current;
        if (m) {
          try {
            if (m.off) {
              m.off("error", mapErrorHandler);
              m.off("load", mapLoadHandler);
              // also detach any pending moveend listeners
              try {
                // Remove all moveend listeners by removing the event type
                if (typeof m.off === "function") {
                  // MapLibre GL JS doesn't support removing all listeners of a type without a handler
                  // This is a no-op but safe
                }
              } catch {}
            }
          } catch {}
          // Defer removal to next frame to avoid aborting in-flight style work
          try {
            const doRemove = () => {
              try {
                m.remove();
              } catch {
                // Ignore AbortError/noisy errors from mapbox internals during teardown silently
              }
            };
            if (
              typeof (window as WindowWithHandlers).requestAnimationFrame ===
              "function"
            )
              requestAnimationFrame(doRemove);
            else setTimeout(doRemove, 0);
          } catch {}
        }
      } catch {}

      try {
        const u = (window as WindowWithHandlers)._onUnhandledRejectionB;
        if (u) window.removeEventListener("unhandledrejection", u);
      } catch {}
      try {
        const v = (window as WindowWithHandlers)._onErrorEventB;
        if (v) window.removeEventListener("error", v);
      } catch {}

      try {
        mapRef.current = null;
      } catch {}

      try {
        setMapReady(false);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapContainerRef, visible]);

  // suggestions while typing (debounced, Mapbox geocoding)
  useEffect(() => {
    if (!searchTerm || searchTerm.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    if (searchDebounceRef.current)
      window.clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = window.setTimeout(async () => {
      try {
        // Use server geocode proxy to avoid client Mapbox dependency
        const countries =
          "us,ca,gb,de,fr,es,it,nl,se,no,fi,dk,be,lu,ie,pl,cz,at,ch,pt,ro,hu,gr";
        const url = `/api/geocode?address=${encodeURIComponent(searchTerm)}&suggest=1&limit=5&countries=${encodeURIComponent(countries)}`;
        const resp = await safeFetch(url);
        if (!resp || !resp.ok) {
          setSuggestions([]);
          return;
        }
        const data = await resp.json();
        setSuggestions((data && data.features) || []);
      } catch {
        setSuggestions([]);
      }
    }, 300);

    return () => {
      if (searchDebounceRef.current)
        window.clearTimeout(searchDebounceRef.current);
    };
  }, [searchTerm]);

  // Track previous search term to detect clearing
  const prevSearchTermRef = useRef<string>("");

  // Reset map view and clear filters when search term is cleared
  useEffect(() => {
    const wasEmpty =
      !prevSearchTermRef.current ||
      prevSearchTermRef.current.trim().length === 0;
    const isEmpty = !searchTerm || searchTerm.trim().length === 0;

    // Only reset if search term was cleared (had value before, now empty)
    if (!wasEmpty && isEmpty) {
      // Clear nearest listings filter
      setNearestListings([]);
      // Reset map view to show all listings
      resetMapView();
    }

    prevSearchTermRef.current = searchTerm;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  function resetMapView() {
    const map = mapRef.current;

    if (map) {
      const withCoords = visible.filter(
        (l) =>
          l.latitude !== undefined &&
          l.longitude !== undefined &&
          Number.isFinite(l.latitude) &&
          Number.isFinite(l.longitude),
      );

      if (withCoords.length > 0) {
        const MapboxGL = mapboxRef.current;
        if (!MapboxGL) return;
        const bounds = new MapboxGL.LngLatBounds();
        withCoords.forEach((l) => {
          bounds.extend([l.longitude as number, l.latitude as number]);
        });

        map.fitBounds(bounds, {
          padding: 40,
          maxZoom: 12,
          duration: 1000,
        });
      }
    }
  }

  const findNearby = useCallback(async () => {
    if (findingNearby) return;
    setFindingNearby(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        if (!navigator.geolocation)
          return reject(new Error("Geolocation unsupported"));
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: 8000,
        });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const map = mapRef.current;
      if (map) {
        map.easeTo({ center: [lng, lat], zoom: 12 });
        if (userMarkerRef.current) {
          try {
            if (typeof userMarkerRef.current.remove === "function") {
              userMarkerRef.current.remove();
            }
          } catch (e) {
            // Ignore errors when removing user marker
            const errorMsg = e instanceof Error ? e.message : String(e);
            if (
              !errorMsg.includes("_leaflet_pos") &&
              !errorMsg.includes("Cannot read")
            ) {
              console.warn("Error removing user marker:", e);
            }
          }
          userMarkerRef.current = null;
        }
        const el = document.createElement("div");
        el.style.width = "24px";
        el.style.height = "24px";
        el.style.background = "#ef4444";
        el.style.borderRadius = "50%";
        el.style.border = "3px solid #ffffff";
        el.style.boxShadow = "0 2px 8px rgba(0,0,0,0.3)";
        el.style.cursor = "pointer";
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.justifyContent = "center";
        el.style.fontSize = "12px";
        el.style.color = "#ffffff";
        el.style.fontWeight = "bold";
        el.textContent = "👤";
        const MapboxGL = mapboxRef.current;
        if (!MapboxGL) return;
        const userMarker = new MapboxGL.Marker(el)
          .setLngLat([lng, lat])
          .addTo(map);
        userMarkerRef.current = userMarker;
      }
      const candidates = visible
        .filter(
          (l) =>
            l.latitude !== undefined &&
            l.longitude !== undefined &&
            Number.isFinite(l.latitude) &&
            Number.isFinite(l.longitude),
        )
        .map((l) => ({
          l,
          d: distanceKm(lat, lng, l.latitude as number, l.longitude as number),
        }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 6)
        .map((x) => x.l);
      setNearestListings(candidates);
      if (map && candidates.length) {
        const MapboxGL = mapboxRef.current;
        if (!MapboxGL) return;
        const bounds = new MapboxGL.LngLatBounds([lng, lat], [lng, lat]);
        candidates.forEach((c) =>
          bounds.extend([c.longitude as number, c.latitude as number]),
        );
        map.fitBounds(bounds, { padding: 80, maxZoom: 14 });
      }
      if (toast.success) {
        toast.success(`Found ${candidates.length} nearby listings`);
      }
    } catch (e: unknown) {
      console.error(e);
      if (toast.error) {
        const errorMessage =
          e instanceof Error ? e.message : "Failed to find nearby listings";
        toast.error(errorMessage);
      }
    } finally {
      setFindingNearby(false);
    }
  }, [
    findingNearby,
    visible,
    mapRef,
    mapboxRef,
    userMarkerRef,
    setNearestListings,
  ]);

  const bookNow = useCallback(
    (l: Listing) => {
      try {
        sessionStorage.setItem("open_checkout_listing", l.id);
      } catch {}
      navigate("/");
    },
    [navigate],
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const timeoutId = setTimeout(() => {
      markersRef.current.forEach((m) => {
        try {
          if (m && typeof m.remove === "function") {
            m.remove();
          }
        } catch (e) {
          // Ignore errors when removing markers
          const errorMsg = e instanceof Error ? e.message : String(e);
          if (
            !errorMsg.includes("_leaflet_pos") &&
            !errorMsg.includes("Cannot read")
          ) {
            console.warn("Error removing marker:", e);
          }
        }
      });
      markersRef.current = [];

      const finalListings = nearSorted.filter(
        (l) => l.latitude !== undefined && l.longitude !== undefined,
      );
      const zoom = map.getZoom();
      const clusters = createClusters(finalListings, zoom);
      setClusters(clusters);

      clusters.forEach((cluster) => {
        if (cluster.type === "marker") {
          const l = cluster.data;
          const el = document.createElement("div");
          el.style.cursor = "pointer";
          el.innerHTML = `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="#0ea5e9"/>
            </svg>
          `;
          const MapboxGL = mapboxRef.current;
          if (!MapboxGL) return;
          const marker = new MapboxGL.Marker(el)
            .setLngLat([cluster.lng, cluster.lat])
            .addTo(map);
          markersRef.current.push(marker);

          const sameLoc = visible.filter(
            (x) =>
              x.latitude !== undefined &&
              x.longitude !== undefined &&
              l.latitude !== undefined &&
              l.longitude !== undefined &&
              Math.abs((x.latitude as number) - (l.latitude as number)) <
                1e-6 &&
              Math.abs((x.longitude as number) - (l.longitude as number)) <
                1e-6,
          );
          const monthlys = sameLoc.map((s) => (s.pricePerDay || 0) * 30);
          const filtered = monthlys.filter((m) => m >= 20);
          const startPrice =
            sameLoc && sameLoc.length
              ? filtered.length
                ? Math.min(...filtered)
                : Math.min(...monthlys)
              : l.pricePerDay * 30;

          const popup = new MapboxGL.Popup({
            offset: 12,
            closeButton: false,
            closeOnClick: false,
            className: "custom-map-popup",
          }).setHTML(`
            <div style="min-width:180px;padding:0;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6)">
              <img src="${l.image}" alt="" style="display:block;width:100%;height:110px;object-fit:cover;" />
              <div style="position:relative">
                    <div style="padding:8px">
                      <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">${l.title}</div>
                      <div style="margin-top:6px;font-weight:700;font-size:13px;color:#d1d5db">${formatCurrency(startPrice)}/m²</div>
                    </div>
                  </div>
                </div>
          `);

          let hoverTimeout: NodeJS.Timeout | null = null;
          const element = marker.getElement();
          element.addEventListener("mouseenter", () => {
            if (hoverTimeout) {
              clearTimeout(hoverTimeout);
              hoverTimeout = null;
            }
            popup.setLngLat([cluster.lng, cluster.lat]).addTo(map);
            setTimeout(() => {
              const pEl = popup.getElement();
              if (pEl) {
                pEl.addEventListener("mouseenter", () => {
                  if (hoverTimeout) {
                    clearTimeout(hoverTimeout);
                    hoverTimeout = null;
                  }
                });
                pEl.addEventListener("mouseleave", () => {
                  hoverTimeout = setTimeout(() => {
                    try {
                      if (popup && typeof popup.remove === "function") {
                        popup.remove();
                      }
                    } catch (e) {
                      // Ignore errors when removing popup
                      const errorMsg =
                        e instanceof Error ? e.message : String(e);
                      if (
                        !errorMsg.includes("_leaflet_pos") &&
                        !errorMsg.includes("Cannot read")
                      ) {
                        console.warn("Error removing popup:", e);
                      }
                    }
                  }, 150);
                });
              }
            }, 0);
          });
          element.addEventListener("mouseleave", () => {
            hoverTimeout = setTimeout(() => {
              try {
                if (popup && typeof popup.remove === "function") {
                  popup.remove();
                }
              } catch (e) {
                // Ignore errors when removing popup
                const errorMsg = e instanceof Error ? e.message : String(e);
                if (
                  !errorMsg.includes("_leaflet_pos") &&
                  !errorMsg.includes("Cannot read")
                ) {
                  console.warn("Error removing popup:", e);
                }
              }
            }, 150);
          });
          element.addEventListener("click", () => bookNow(l));
        } else {
          const el = document.createElement("button");
          el.className =
            "rounded-full bg-blue-500 text-white shadow-lg border-2 border-white";
          el.style.border = "none";
          el.style.cursor = "pointer";
          el.style.width = "40px";
          el.style.height = "40px";
          el.style.borderRadius = "20px";
          el.style.display = "flex";
          el.style.alignItems = "center";
          el.style.justifyContent = "center";
          el.style.fontWeight = "bold";
          el.style.fontSize = "14px";
          el.style.boxShadow = "0 4px 12px rgba(0,0,0,0.3)";
          el.textContent = cluster.count.toString();

          const MapboxGL = mapboxRef.current;
          if (!MapboxGL) return;
          const marker = new MapboxGL.Marker(el)
            .setLngLat([cluster.lng, cluster.lat])
            .addTo(map);
          markersRef.current.push(marker);

          const popup = new MapboxGL.Popup({
            offset: 12,
            closeButton: false,
            closeOnClick: false,
            className: "custom-map-popup",
          }).setHTML(`
            <div style="min-width:200px;padding:12px;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6)">
              <div style="font-weight:700;font-size:14px;color:#fff;margin-bottom:8px">
                ${cluster.count} listings in this area
              </div>
              <div style="font-size:12px;color:#d1d5db">
                Click to zoom in and see individual listings
              </div>
            </div>
          `);

          let hoverTimeout: NodeJS.Timeout | null = null;
          const element = marker.getElement();
          element.addEventListener("mouseenter", () => {
            if (hoverTimeout) {
              clearTimeout(hoverTimeout);
              hoverTimeout = null;
            }
            popup.setLngLat([cluster.lng, cluster.lat]).addTo(map);
            setTimeout(() => {
              const pEl = popup.getElement();
              if (pEl) {
                pEl.addEventListener("mouseenter", () => {
                  if (hoverTimeout) {
                    clearTimeout(hoverTimeout);
                    hoverTimeout = null;
                  }
                });
                pEl.addEventListener("mouseleave", () => {
                  hoverTimeout = setTimeout(() => {
                    try {
                      if (popup && typeof popup.remove === "function") {
                        popup.remove();
                      }
                    } catch (e) {
                      // Ignore errors when removing popup
                      const errorMsg =
                        e instanceof Error ? e.message : String(e);
                      if (
                        !errorMsg.includes("_leaflet_pos") &&
                        !errorMsg.includes("Cannot read")
                      ) {
                        console.warn("Error removing popup:", e);
                      }
                    }
                  }, 150);
                });
              }
            }, 0);
          });
          element.addEventListener("mouseleave", () => {
            hoverTimeout = setTimeout(() => {
              try {
                if (popup && typeof popup.remove === "function") {
                  popup.remove();
                }
              } catch (e) {
                // Ignore errors when removing popup
                const errorMsg = e instanceof Error ? e.message : String(e);
                if (
                  !errorMsg.includes("_leaflet_pos") &&
                  !errorMsg.includes("Cannot read")
                ) {
                  console.warn("Error removing popup:", e);
                }
              }
            }, 150);
          });
          element.addEventListener("click", () => {
            map.easeTo({
              center: [cluster.lng, cluster.lat],
              zoom: Math.min(map.getZoom() + 3, 13),
            });
          });
        }
      });

      try {
        setMarkerCount(markersRef.current.length);
      } catch (e) {
        console.warn("setMarkerCount failed", e);
      }
    }, 100);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [nearSorted, mapReady, bookNow, createClusters, visible]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const zoomHandler = () => {
      setTimeout(() => {
        const finalListings = nearSorted.filter(
          (l) => l.latitude !== undefined && l.longitude !== undefined,
        );
        const zoom = map.getZoom();
        const newClusters = createClusters(finalListings, zoom);
        setClusters(newClusters);

        markersRef.current.forEach((m) => {
          try {
            if (m && typeof m.remove === "function") {
              m.remove();
            }
          } catch (e) {
            // Ignore errors when removing markers
            const errorMsg = e instanceof Error ? e.message : String(e);
            if (
              !errorMsg.includes("_leaflet_pos") &&
              !errorMsg.includes("Cannot read")
            ) {
              console.warn("Error removing marker:", e);
            }
          }
        });
        markersRef.current = [];

        newClusters.forEach((cluster) => {
          if (cluster.type === "marker") {
            const l = cluster.data;
            const el = document.createElement("div");
            el.style.cursor = "pointer";
            el.innerHTML = `
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="#0ea5e9"/>
              </svg>
            `;
            const MapboxGL = mapboxRef.current;
            if (!MapboxGL) return;
            const marker = new MapboxGL.Marker(el)
              .setLngLat([cluster.lng, cluster.lat])
              .addTo(map);
            markersRef.current.push(marker);

            const sameLoc = visible.filter(
              (x) =>
                x.latitude !== undefined &&
                x.longitude !== undefined &&
                l.latitude !== undefined &&
                l.longitude !== undefined &&
                Math.abs((x.latitude as number) - (l.latitude as number)) <
                  1e-6 &&
                Math.abs((x.longitude as number) - (l.longitude as number)) <
                  1e-6,
            );
            const monthlys = sameLoc.map((s) => (s.pricePerDay || 0) * 30);
            const filtered = monthlys.filter((m) => m >= 20);
            const startPrice =
              sameLoc && sameLoc.length
                ? filtered.length
                  ? Math.min(...filtered)
                  : Math.min(...monthlys)
                : l.pricePerDay * 30;

            const popup = new MapboxGL.Popup({
              offset: 12,
              closeButton: false,
              closeOnClick: false,
              className: "custom-map-popup",
            }).setHTML(`
              <div style="min-width:180px;padding:0;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6)">
                <img src="${l.image}" alt="" style="display:block;width:100%;height:110px;object-fit:cover;" />
                <div style="position:relative">
                      <div style="padding:8px">
                        <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">${l.title}</div>
                        <div style="margin-top:6px;font-weight:700;font-size:13px;color:#d1d5db">${formatCurrency(startPrice)}/m²</div>
                      </div>
                    </div>
                  </div>
                `);

            let hoverTimeout: NodeJS.Timeout | null = null;
            const element = marker.getElement();
            element.addEventListener("mouseenter", () => {
              if (hoverTimeout) {
                clearTimeout(hoverTimeout);
                hoverTimeout = null;
              }
              popup.setLngLat([cluster.lng, cluster.lat]).addTo(map);
              setTimeout(() => {
                const pEl = popup.getElement();
                if (pEl) {
                  pEl.addEventListener("mouseenter", () => {
                    if (hoverTimeout) {
                      clearTimeout(hoverTimeout);
                      hoverTimeout = null;
                    }
                  });
                  pEl.addEventListener("mouseleave", () => {
                    hoverTimeout = setTimeout(() => {
                      try {
                        popup.remove();
                      } catch {}
                    }, 150);
                  });
                }
              }, 0);
            });
            element.addEventListener("mouseleave", () => {
              hoverTimeout = setTimeout(() => {
                try {
                  popup.remove();
                } catch {}
              }, 150);
            });
            element.addEventListener("click", () => bookNow(l));
          } else {
            const el = document.createElement("button");
            el.className =
              "rounded-full bg-blue-500 text-white shadow-lg border-2 border-white";
            el.style.border = "none";
            el.style.cursor = "pointer";
            el.style.width = "40px";
            el.style.height = "40px";
            el.style.borderRadius = "20px";
            el.style.display = "flex";
            el.style.alignItems = "center";
            el.style.justifyContent = "center";
            el.style.fontWeight = "bold";
            el.style.fontSize = "14px";
            el.style.boxShadow = "0 4px 12px rgba(0,0,0,0.3)";
            el.textContent = cluster.count.toString();

            const MapboxGL = mapboxRef.current;
            if (!MapboxGL) return;
            const marker = new MapboxGL.Marker(el)
              .setLngLat([cluster.lng, cluster.lat])
              .addTo(map);
            markersRef.current.push(marker);

            const popup = new MapboxGL.Popup({
              offset: 12,
              closeButton: false,
              closeOnClick: false,
              className: "custom-map-popup",
            }).setHTML(`
              <div style="min-width:200px;padding:12px;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6)">
                <div style="font-weight:700;font-size:14px;color:#fff;margin-bottom:8px">
                  ${cluster.count} listings in this area
                </div>
                <div style="font-size:12px;color:#d1d5db">
                  Click to zoom in and see individual listings
                </div>
              </div>
            `);

            let hoverTimeout: NodeJS.Timeout | null = null;
            const element = marker.getElement();
            element.addEventListener("mouseenter", () => {
              if (hoverTimeout) {
                clearTimeout(hoverTimeout);
                hoverTimeout = null;
              }
              popup.setLngLat([cluster.lng, cluster.lat]).addTo(map);
              setTimeout(() => {
                const pEl = popup.getElement();
                if (pEl) {
                  pEl.addEventListener("mouseenter", () => {
                    if (hoverTimeout) {
                      clearTimeout(hoverTimeout);
                      hoverTimeout = null;
                    }
                  });
                  pEl.addEventListener("mouseleave", () => {
                    hoverTimeout = setTimeout(() => {
                      try {
                        popup.remove();
                      } catch {}
                    }, 150);
                  });
                }
              }, 0);
            });
            element.addEventListener("mouseleave", () => {
              hoverTimeout = setTimeout(() => {
                try {
                  popup.remove();
                } catch {}
              }, 150);
            });
            element.addEventListener("click", () => {
              map.easeTo({
                center: [cluster.lng, cluster.lat],
                zoom: Math.min(map.getZoom() + 3, 13),
              });
            });
          }
        });

        setMarkerCount(markersRef.current.length);
      }, 50);
    };

    map.on("zoomend", zoomHandler);
    return () => {
      map.off("zoomend", zoomHandler);
    };
  }, [nearSorted, visible, mapReady, bookNow, createClusters]);

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;

    const map = mapRef.current;
    const finalListings = nearSorted.filter(
      (l) => l.latitude !== undefined && l.longitude !== undefined,
    );

    if (finalListings.length === 0) {
      setClusters([]);
      setMarkerCount(0);
      return;
    }

    const zoom = map.getZoom();
    const clusters = createClusters(finalListings, zoom);
    setClusters(clusters);

    // Update markers
    markersRef.current.forEach((m) => {
      try {
        if (m && typeof m.remove === "function") {
          m.remove();
        }
      } catch (e) {
        // Ignore errors when removing markers
        const errorMsg = e instanceof Error ? e.message : String(e);
        if (
          !errorMsg.includes("_leaflet_pos") &&
          !errorMsg.includes("Cannot read")
        ) {
          console.warn("Error removing marker:", e);
        }
      }
    });
    markersRef.current = [];

    clusters.forEach((cluster) => {
      if (cluster.type === "marker") {
        // Individual marker
        const l = cluster.data;
        const el = document.createElement("div");
        el.style.cursor = "pointer";
        el.innerHTML = `
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="#0ea5e9"/>
          </svg>
        `;
        const MapboxGL = mapboxRef.current;
        if (!MapboxGL) return;
        const marker = new MapboxGL.Marker(el)
          .setLngLat([cluster.lng, cluster.lat])
          .addTo(map);
        markersRef.current.push(marker);

        const sameLoc = visible.filter(
          (x) =>
            x.latitude !== undefined &&
            x.longitude !== undefined &&
            l.latitude !== undefined &&
            l.longitude !== undefined &&
            Math.abs((x.latitude as number) - (l.latitude as number)) < 1e-6 &&
            Math.abs((x.longitude as number) - (l.longitude as number)) < 1e-6,
        );
        const monthlys = sameLoc.map((s) => (s.pricePerDay || 0) * 30);
        const filtered = monthlys.filter((m) => m >= 20);
        const startPrice =
          sameLoc && sameLoc.length
            ? filtered.length
              ? Math.min(...filtered)
              : Math.min(...monthlys)
            : l.pricePerDay * 30;

        const popup = new MapboxGL.Popup({
          offset: 12,
          closeButton: false,
          closeOnClick: false,
          className: "custom-map-popup",
        }).setHTML(`
            <div style="min-width:180px;padding:0;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6)">
              <img src="${l.image}" alt="" style="display:block;width:100%;height:110px;object-fit:cover;" />
              <div style="position:relative">
                    <div style="padding:8px">
                      <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">${l.title}</div>
                      <div style="margin-top:6px;font-weight:700;font-size:13px;color:#d1d5db">${formatCurrency(startPrice)}/m²</div>
                    </div>
                  </div>
                </div>
          `);

        let hoverTimeout: NodeJS.Timeout | null = null;
        const element = marker.getElement();
        element.addEventListener("mouseenter", () => {
          if (hoverTimeout) {
            clearTimeout(hoverTimeout);
            hoverTimeout = null;
          }
          popup.setLngLat([cluster.lng, cluster.lat]).addTo(map);
          setTimeout(() => {
            const pEl = popup.getElement();
            if (pEl) {
              pEl.addEventListener("mouseenter", () => {
                if (hoverTimeout) {
                  clearTimeout(hoverTimeout);
                  hoverTimeout = null;
                }
              });
              pEl.addEventListener("mouseleave", () => {
                hoverTimeout = setTimeout(() => {
                  try {
                    popup.remove();
                  } catch {}
                }, 150);
              });
            }
          }, 0);
        });
        element.addEventListener("mouseleave", () => {
          hoverTimeout = setTimeout(() => {
            try {
              popup.remove();
            } catch {}
          }, 150);
        });
        element.addEventListener("click", () => bookNow(l));
      } else {
        // Cluster marker
        const el = document.createElement("button");
        el.className =
          "rounded-full bg-blue-500 text-white shadow-lg border-2 border-white";
        el.style.border = "none";
        el.style.cursor = "pointer";
        el.style.width = "40px";
        el.style.height = "40px";
        el.style.borderRadius = "20px";
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.justifyContent = "center";
        el.style.fontWeight = "bold";
        el.style.fontSize = "14px";
        el.style.boxShadow = "0 4px 12px rgba(0,0,0,0.3)";
        el.textContent = cluster.count.toString();

        const MapboxGL = mapboxRef.current;
        if (!MapboxGL) return;
        const marker = new MapboxGL.Marker(el)
          .setLngLat([cluster.lng, cluster.lat])
          .addTo(map);
        markersRef.current.push(marker);

        const popup = new MapboxGL.Popup({
          offset: 12,
          closeButton: false,
          closeOnClick: false,
          className: "custom-map-popup",
        }).setHTML(`
            <div style="min-width:200px;padding:12px;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6)">
              <div style="font-weight:700;font-size:14px;color:#fff;margin-bottom:8px">
                ${cluster.count} listings in this area
              </div>
              <div style="font-size:12px;color:#d1d5db">
                Click to zoom in and see individual listings
              </div>
            </div>
          `);

        let hoverTimeout: NodeJS.Timeout | null = null;
        const element = marker.getElement();
        element.addEventListener("mouseenter", () => {
          if (hoverTimeout) {
            clearTimeout(hoverTimeout);
            hoverTimeout = null;
          }
          popup.setLngLat([cluster.lng, cluster.lat]).addTo(map);
          setTimeout(() => {
            const pEl = popup.getElement();
            if (pEl) {
              pEl.addEventListener("mouseenter", () => {
                if (hoverTimeout) {
                  clearTimeout(hoverTimeout);
                  hoverTimeout = null;
                }
              });
              pEl.addEventListener("mouseleave", () => {
                hoverTimeout = setTimeout(() => {
                  try {
                    popup.remove();
                  } catch {}
                }, 150);
              });
            }
          }, 0);
        });
        element.addEventListener("mouseleave", () => {
          hoverTimeout = setTimeout(() => {
            try {
              popup.remove();
            } catch {}
          }, 150);
        });
        element.addEventListener("click", () => {
          map.easeTo({
            center: [cluster.lng, cluster.lat],
            zoom: Math.min(map.getZoom() + 2, 12),
          });
        });
      }
    });

    setMarkerCount(markersRef.current.length);
  }, [visible, mapReady, bookNow, createClusters, nearSorted]);

  useEffect(() => {
    if (mapReady && mapRef.current && visible.length > 0) {
      const map = mapRef.current;
      const finalListings = visible.filter(
        (l) => l.latitude !== undefined && l.longitude !== undefined,
      );

      if (finalListings.length > 0) {
        const zoom = map.getZoom();
        const clusters = createClusters(finalListings, zoom);
        setClusters(clusters);
      }
    }
  }, [mapReady, visible, createClusters]);

  // search action (geocode and center)
  const doSearch = useCallback(async () => {
    if (!searchTerm.trim()) return;
    const geo = await geocodeAddress(searchTerm.trim());
    if (geo && mapRef.current) {
      mapRef.current.easeTo({
        center: [geo.longitude, geo.latitude],
        zoom: 8,
      });
    }
  }, [searchTerm]);

  useEffect(() => {
    if (!unitsNearMe) return;
    findNearby();
  }, [unitsNearMe, findNearby]);

  const centerOn = useCallback((l: Listing) => {
    if (
      !mapRef.current ||
      l.latitude === undefined ||
      l.longitude === undefined
    )
      return;
    mapRef.current.easeTo({ center: [l.longitude, l.latitude], zoom: 13 });
  }, []);

  // Selected location (first near)
  const primary = nearSorted[0];

  // Generate unit options deterministically from listing data
  const unitOptions: UnitOption[] = useMemo(() => {
    const baseSqm = Math.max(3, Math.min(12, Number(primary?.sqm || 6)));
    const pm = (p: number) => Math.round(p * 100) / 100;
    const month = (ppd: number) => pm(ppd * 30);
    const p0 = primary?.pricePerDay ?? 25;
    return [
      {
        sizeSqm: baseSqm,
        label: `${baseSqm}×${baseSqm > 3 ? 1 : 1} m`,
        features: [primary?.features || "Cold storage"],
        pricePerMonth: month(p0 * 0.8),
      },
      {
        sizeSqm: baseSqm + 1,
        label: `${baseSqm + 1}×1 m`,
        features: ["Vehicle storage"],
        pricePerMonth: month(p0 * 1.4),
      },
      {
        sizeSqm: baseSqm + 3,
        label: `${baseSqm + 3}×1 m`,
        features: ["Lockers"],
        pricePerMonth: month(p0 * 2.0),
      },
    ];
  }, [primary]);

  return (
    <div className="min-h-[100dvh] bg-[radial-gradient(1200px_600px_at_10%_-20%,rgba(59,130,246,0.12),transparent),radial-gradient(800px_400px_at_90%_0%,rgba(59,130,246,0.12),transparent)] overflow-x-hidden">
      <div className="container py-6">
        {/* Search Row */}
        <div className="mb-6 rounded-xl border bg-card/60 p-3 shadow-xl backdrop-blur overflow-hidden">
          <div className="flex flex-col gap-3 md:flex-row md:items-center overflow-hidden">
            <div className="flex flex-1 items-center gap-2">
              <div className="relative w-full max-w-md">
                <Input
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Search Location"
                  className="h-11 w-full"
                />

                {showSuggestions && suggestions && suggestions.length ? (
                  <div className="absolute z-50 mt-1 w-full rounded-md border bg-card shadow-lg">
                    {suggestions.map((s: GeocodeSuggestion) => (
                      <button
                        key={s.id}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-accent/30"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                        }}
                        onClick={() => {
                          setSearchTerm(s.place_name);
                          setShowSuggestions(false);
                          setSuggestions([]);
                          if (
                            s.center &&
                            s.center.length >= 2 &&
                            mapRef.current
                          ) {
                            const [lng, lat] = s.center;
                            mapRef.current.easeTo({
                              center: [lng, lat],
                              zoom: 12,
                            });
                            const candidates = visible
                              .filter(
                                (l) =>
                                  l.latitude !== undefined &&
                                  l.longitude !== undefined,
                              )
                              .map((l) => ({
                                l,
                                d: distanceKm(
                                  lat,
                                  lng,
                                  l.latitude as number,
                                  l.longitude as number,
                                ),
                              }))
                              .sort((a, b) => a.d - b.d)
                              .map((x) => x.l);
                            setNearestListings(candidates.slice(0, 6));
                          }
                        }}
                      >
                        {s.place_name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <Button className="h-11 px-6" onClick={doSearch}>
                {t("common.search")}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={unitsNearMe ? "default" : "secondary"}
                className="cursor-pointer"
                onClick={() => setUnitsNearMe((v) => !v)}
              >
                {t("common.unitsNearMe")}
              </Badge>
              <Select
                value={priceSort}
                onValueChange={(v: string) =>
                  setPriceSort(v as "asc" | "desc" | "none")
                }
              >
                <SelectTrigger className="h-9 w-[140px]">
                  <SelectValue placeholder={t("common.price")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("common.price")}</SelectItem>
                  <SelectItem value="asc">{t("common.price")}: Low</SelectItem>
                  <SelectItem value="desc">
                    {t("common.price")}: High
                  </SelectItem>
                </SelectContent>
              </Select>
              <Select value={sizeFilter} onValueChange={setSizeFilter}>
                <SelectTrigger className="h-9 w-[140px]">
                  <SelectValue placeholder={t("common.size")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {t("common.size")}: {t("common.all")}
                  </SelectItem>
                  <SelectItem value="s">
                    {t("common.size")}: {t("common.small")}
                  </SelectItem>
                  <SelectItem value="m">
                    {t("common.size")}: {t("common.medium")}
                  </SelectItem>
                  <SelectItem value="l">
                    {t("common.size")}: {t("common.large")}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="h-9 w-[140px]">
                  <SelectValue placeholder={t("common.type")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {t("common.type")}: {t("common.all")}
                  </SelectItem>
                  <SelectItem value="self-storage">
                    {t("storage.selfStorage")}
                  </SelectItem>
                  <SelectItem value="private">
                    {t("storage.private")}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Select value={labelFilter} onValueChange={setLabelFilter}>
                <SelectTrigger className="h-9 w-[140px]">
                  <SelectValue placeholder={t("common.labels")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {t("common.labels")}: {t("common.all")}
                  </SelectItem>
                  <SelectItem value="new">{t("common.new")}</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                className="h-9 px-3"
                onClick={() => {
                  setUnitsNearMe(false);
                  setPriceSort("none");
                  setSizeFilter("all");
                  setTypeFilter("all");
                  setLabelFilter("all");
                  resetMapView();
                }}
              >
                {t("common.clearAll")}
              </Button>
            </div>
          </div>
        </div>

        {/* Top banner aligned with sidebar */}
        <div className="grid gap-6 md:grid-cols-[1.6fr_minmax(420px,0.9fr)] items-start md:items-stretch">
          <div className="rounded-xl border bg-card p-0 overflow-hidden flex flex-col">
            <div className="relative flex-1 min-h-[420px] w-full">
              <div className="absolute inset-0 h-full w-full">
                <div
                  ref={mapContainerRef}
                  className="absolute inset-0 h-full w-full rounded-lg"
                />

                {mapError ? (
                  <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 p-4">
                    <div className="max-w-md rounded-md border bg-card p-4 text-center">
                      <h3 className="mb-2 text-lg font-semibold">
                        Map unavailable
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {mapError}
                      </p>
                    </div>
                  </div>
                ) : null}

                {mapLoading ? (
                  <div className="absolute inset-0 z-50 grid place-items-center bg-background/60 backdrop-blur-sm">
                    <div className="w-64 max-w-[80%]">
                      <div className="mb-2 text-center text-xs text-muted-foreground">
                        Loading map… {Math.round(mapProgress)}%
                      </div>
                      <div className="h-2 w-full rounded bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary transition-[width] duration-300"
                          style={{ width: `${mapProgress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ) : null}

                {mapReady && !mapLoading && (
                  <div className="absolute top-4 right-4 z-40 rounded-lg bg-gray-800/90 text-white p-3 text-sm shadow-lg">
                    <div className="space-y-1">
                      <div>Listings: {visible.length}</div>
                      <div>Markers: {markerCount}</div>
                      <div>
                        Missing coords:{" "}
                        {
                          visible.filter((l) => !l.latitude || !l.longitude)
                            .length
                        }
                      </div>
                    </div>
                    <button
                      className="mt-2 text-xs text-blue-300 hover:text-blue-200 underline"
                      onClick={() => {
                        const missing = visible.filter(
                          (l) => !l.latitude || !l.longitude,
                        );
                        toast.info(
                          `Found ${missing.length} listings with missing coordinates`,
                        );
                      }}
                    >
                      Log missing coords
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <aside className="rounded-xl border bg-card/60 p-4 overflow-hidden">
            <div className="mb-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="text-sm font-semibold">Available Listings</div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>Sort by</span>
                <Select
                  value={priceSort}
                  onValueChange={(v: string) =>
                    setPriceSort(v as "asc" | "desc" | "none")
                  }
                >
                  <SelectTrigger className="h-8 w-[140px]">
                    <SelectValue placeholder="Price" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Default</SelectItem>
                    <SelectItem value="asc">Price: Low</SelectItem>
                    <SelectItem value="desc">Price: High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <ScrollArea className="h-[420px] pr-2">
              <div className="space-y-3 overflow-x-hidden">
                {nearSorted.map((l) => (
                  <AvailableListingCard
                    key={l.id}
                    listing={l}
                    onCenter={centerOn}
                    onBook={bookNow}
                  />
                ))}
                {nearSorted.length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    No listings found.
                  </div>
                ) : null}
              </div>
            </ScrollArea>
          </aside>
        </div>

        {/* Location title */}
        <div className="mt-6 text-lg font-semibold">
          {primary ? primary.title : "Listings"}
        </div>

        {/* Units selector */}
        <div className="mt-3 rounded-xl border bg-card/60 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="text-base font-semibold">Select Storage Units</div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">Sort by</span>
              <Select value={sizeFilter} onValueChange={setSizeFilter}>
                <SelectTrigger className="h-8 w-[140px]">
                  <SelectValue placeholder="Size" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Size</SelectItem>
                  <SelectItem value="s">Small</SelectItem>
                  <SelectItem value="m">Medium</SelectItem>
                  <SelectItem value="l">Large</SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="sm"
                onClick={() => (primary ? bookNow(primary) : null)}
              >
                {t("common.bookAndPay")}
              </Button>
            </div>
          </div>
          <Separator className="my-3" />
          <div className="mb-3 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-xs text-green-600">
            Select a start date for at least one unit to proceed.
          </div>
          <div className="grid gap-2">
            {unitOptions.map((opt, idx) => (
              <UnitRow
                key={idx}
                option={opt}
                onSelectDate={() => (primary ? bookNow(primary) : undefined)}
              />
            ))}
          </div>
        </div>

        {/* More information */}
        <div className="mt-6 rounded-xl border bg-card/60 p-4">
          <div className="mb-4 text-base font-semibold">More Information</div>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {[
                "24/7 access",
                "CCTV surveillance",
                "Free parking",
                "Indoor and outdoor units",
                "Climate-controlled units",
                "Secure gated entry",
                "Loading/unloading area",
                "Optional insurance",
                "Online booking & payment",
              ].map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-green-600" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <span>Not provided</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span>Not provided</span>
              </div>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <span>Not provided</span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span>{primary?.address ?? "See map for location"}</span>
              </div>
            </div>
          </div>
          <Separator className="my-4" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {nearSorted.slice(0, 5).map((l) => (
              <SecureImage
                key={l.id}
                src={l.image}
                alt=""
                className="h-24 w-full rounded-md object-cover"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
