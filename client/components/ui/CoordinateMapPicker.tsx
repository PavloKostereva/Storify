import * as React from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MAPBOX_TOKEN } from "@/lib/mapbox";
import { useTheme } from "@/context/ThemeContext";
import { ChevronUp, MapPin, Navigation } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type mapboxgl from "mapbox-gl";

interface CoordinateMapPickerProps {
  latitude: string;
  longitude: string;
  onCoordinateChange: (lat: number, lng: number, address?: string) => void;
  autoShowMap?: boolean; // Auto-open map when coordinates are set
}

async function reverseGeocode(
  lat: number,
  lng: number,
  queryClient?: ReturnType<typeof useQueryClient>,
): Promise<string | null> {
  const token = MAPBOX_TOKEN;
  if (!token) return null;

  try {
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${token}&limit=1`;

    interface MapboxResponse {
      features?: Array<{ place_name?: string }>;
    }

    let data: MapboxResponse;

    // Use React Query if queryClient is available
    if (queryClient) {
      try {
        data = await queryClient.fetchQuery<MapboxResponse>({
          queryKey: ["mapbox-reverse-geocode", lat, lng],
          queryFn: async () => {
            const response = await fetch(url);
            if (!response.ok) {
              throw new Error(`Mapbox API error: ${response.status}`);
            }
            return await response.json();
          },
          staleTime: 5 * 60 * 1000, // Cache for 5 minutes
          retry: 1,
        });
      } catch (error) {
        console.warn("Reverse geocoding failed:", error);
        return null;
      }
    } else {
      // Fallback to direct fetch
      const response = await fetch(url);
      if (!response.ok) return null;
      data = await response.json();
    }

    if (data.features && data.features.length > 0) {
      return data.features[0].place_name || null;
    }
  } catch (error) {
    console.warn("Reverse geocoding failed:", error);
  }
  return null;
}

export function CoordinateMapPicker({
  latitude,
  longitude,
  onCoordinateChange,
  autoShowMap = false,
}: CoordinateMapPickerProps) {
  const { actualTheme } = useTheme();
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const mapContainerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<mapboxgl.Map | null>(null);
  const mapboxRef = React.useRef<typeof mapboxgl | null>(null);
  const markerRef = React.useRef<mapboxgl.Marker | null>(null);
  const [mapReady, setMapReady] = React.useState(false);
  const [showMap, setShowMap] = React.useState(false); // Always start hidden
  const [isLoadingAddress, setIsLoadingAddress] = React.useState(false);
  const [isGettingLocation, setIsGettingLocation] = React.useState(false);
  const autoOpenedRef = React.useRef(false); // Track if we've auto-opened once

  // Clean up map when hidden
  React.useEffect(() => {
    if (showMap) return;

    // Clean up map and marker when map is hidden
    try {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    } catch (err) {
      console.warn("Failed to clean up map:", err);
    }
  }, [showMap]);

  React.useEffect(() => {
    if (!showMap || !mapContainerRef.current) return;

    // Check if map already exists and is still valid
    if (mapRef.current) {
      try {
        // Verify map is still valid by checking if it has a container
        if (mapRef.current.getContainer()) {
          return; // Map already exists and is valid
        }
      } catch {
        // Map is invalid, clear reference and reinitialize
        mapRef.current = null;
      }
    }

    const initMap = async () => {
      try {
        // Dynamic import of mapbox-gl
        const m = await import("mapbox-gl");
        await import("mapbox-gl/dist/mapbox-gl.css");
        const mapboxgl = m.default || m;
        mapboxRef.current = mapboxgl;

        // Determine initial center
        let center: [number, number] = [10.0, 50.0]; // Default: Europe center
        if (latitude && longitude) {
          const lat = parseFloat(latitude);
          const lng = parseFloat(longitude);
          if (!isNaN(lat) && !isNaN(lng)) {
            center = [lng, lat];
          }
        }

        // Use same map style as main project
        const isDark = actualTheme === "dark";
        const styleToUse: string = isDark
          ? "mapbox://styles/mapbox/navigation-night-v1"
          : "mapbox://styles/mapbox/streets-v12";

        const map = new mapboxgl.Map({
          container: mapContainerRef.current as HTMLElement,
          style: styleToUse,
          center,
          zoom: latitude && longitude ? 12 : 4,
          attributionControl: false,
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

        try {
          map.addControl(
            new mapboxgl.AttributionControl({ compact: true }),
            "bottom-right",
          );
        } catch {}

        mapRef.current = map;

        // Handle map click to set coordinates
        map.on("click", async (e: mapboxgl.MapMouseEvent) => {
          const { lng, lat } = e.lngLat;

          // Update or create marker
          if (markerRef.current) {
            markerRef.current.setLngLat([lng, lat]);
          } else {
            const el = document.createElement("div");
            el.className = "coordinate-picker-marker";
            el.style.cssText = `
              width: 20px;
              height: 20px;
              background: #3b82f6;
              border: 2px solid white;
              border-radius: 50%;
              box-shadow: 0 2px 8px rgba(0,0,0,0.3);
              cursor: pointer;
            `;
            markerRef.current = new mapboxgl.Marker(el)
              .setLngLat([lng, lat])
              .addTo(map);
          }

          // Reverse geocode to get address
          setIsLoadingAddress(true);
          try {
            const address = await reverseGeocode(lat, lng, queryClient);
            onCoordinateChange(lat, lng, address || undefined);
          } catch {
            onCoordinateChange(lat, lng);
          } finally {
            setIsLoadingAddress(false);
          }
        });

        // Add initial marker if coordinates are provided
        if (latitude && longitude) {
          const lat = parseFloat(latitude);
          const lng = parseFloat(longitude);
          if (!isNaN(lat) && !isNaN(lng)) {
            const el = document.createElement("div");
            el.className = "coordinate-picker-marker";
            el.style.cssText = `
              width: 20px;
              height: 20px;
              background: #3b82f6;
              border: 2px solid white;
              border-radius: 50%;
              box-shadow: 0 2px 8px rgba(0,0,0,0.3);
              cursor: pointer;
            `;
            markerRef.current = new mapboxgl.Marker(el)
              .setLngLat([lng, lat])
              .addTo(map);
          }
        }

        map.on("load", () => {
          setMapReady(true);
        });
      } catch (err) {
        console.warn("Failed to initialize map for coordinate picker:", err);
        // Clear references on error
        mapRef.current = null;
        markerRef.current = null;
        setMapReady(false);
      }
    };

    initMap();

    // Cleanup function for the useEffect
    return () => {
      // Cleanup is handled by the showMap effect above
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMap, actualTheme]); // Re-initialize when map is shown or theme changes

  // Auto-open map when coordinates are set (if autoShowMap is enabled)
  // Only auto-open once, not when user manually closes it
  React.useEffect(() => {
    if (
      autoShowMap &&
      latitude &&
      longitude &&
      !showMap &&
      !autoOpenedRef.current
    ) {
      const lat = parseFloat(latitude);
      const lng = parseFloat(longitude);
      if (!isNaN(lat) && !isNaN(lng)) {
        setShowMap(true);
        autoOpenedRef.current = true;
      }
    }
  }, [latitude, longitude, autoShowMap, showMap]);

  // Update marker position when coordinates change externally
  React.useEffect(() => {
    if (!mapReady || !mapRef.current || !mapboxRef.current) return;

    if (latitude && longitude) {
      const lat = parseFloat(latitude);
      const lng = parseFloat(longitude);
      if (!isNaN(lat) && !isNaN(lng)) {
        try {
          // Always create/update marker and center map
          if (!markerRef.current) {
            // Create marker if it doesn't exist
            const el = document.createElement("div");
            el.className = "coordinate-picker-marker";
            el.style.cssText = `
              width: 20px;
              height: 20px;
              background: #3b82f6;
              border: 2px solid white;
              border-radius: 50%;
              box-shadow: 0 2px 8px rgba(0,0,0,0.3);
              cursor: pointer;
            `;
            const MapboxGL = mapboxRef.current;
            if (!MapboxGL) return;
            markerRef.current = new MapboxGL.Marker(el)
              .setLngLat([lng, lat])
              .addTo(mapRef.current);
          } else {
            // Update existing marker position
            markerRef.current.setLngLat([lng, lat]);
          }

          // Center and zoom map to coordinates
          mapRef.current.easeTo({
            center: [lng, lat],
            zoom: 12,
            duration: 500,
          });
        } catch (e) {
          console.warn("Failed to update marker:", e);
        }
      }
    }
  }, [latitude, longitude, mapReady]);

  // Get current user location
  const handleGetCurrentLocation = React.useCallback(async () => {
    if (!navigator.geolocation) {
      toast.error(
        t("user.geolocationNotSupported") ||
          "Geolocation is not supported by your browser",
      );
      return;
    }

    // Check if we're on HTTPS or localhost (required for geolocation)
    const isSecure =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    if (!isSecure) {
      toast.error(
        t("user.geolocationRequiresHttps") ||
          "Geolocation requires HTTPS. Please use a secure connection.",
      );
      return;
    }

    setIsGettingLocation(true);

    try {
      // Check permissions first
      if (navigator.permissions) {
        try {
          const permissionStatus = await navigator.permissions.query({
            name: "geolocation" as PermissionName,
          });
          if (permissionStatus.state === "denied") {
            setIsGettingLocation(false);
            toast.error(
              t("user.locationPermissionDenied") ||
                "Location access is denied. Please enable it in your browser settings.",
            );
            return;
          }
        } catch (e) {
          // Permissions API might not be supported, continue anyway
          console.warn("Permissions API not available:", e);
        }
      }

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;

          // Update coordinates
          onCoordinateChange(lat, lng);

          // Reverse geocode to get address
          try {
            const address = await reverseGeocode(lat, lng, queryClient);
            if (address) {
              onCoordinateChange(lat, lng, address);
            }
          } catch (err) {
            console.warn("Reverse geocoding failed:", err);
          }

          // Open map if it's closed
          if (!showMap) {
            setShowMap(true);
          }

          setIsGettingLocation(false);
          toast.success(
            t("user.locationDetected") || "Location detected successfully!",
          );
        },
        (error) => {
          setIsGettingLocation(false);
          let errorMessage =
            t("user.locationFailed") || "Failed to get your location";

          switch (error.code) {
            case error.PERMISSION_DENIED:
              errorMessage =
                t("user.locationPermissionDenied") ||
                "Location access denied. Please allow location access in your browser settings and try again.";
              break;
            case error.POSITION_UNAVAILABLE:
              errorMessage =
                t("user.locationUnavailable") ||
                "Location information unavailable. Please check your GPS/WiFi connection or try selecting location manually on the map.";
              break;
            case error.TIMEOUT:
              errorMessage =
                t("user.locationTimeout") ||
                "Location request timed out. Please try again or select location manually on the map.";
              break;
            default:
              errorMessage =
                t("user.locationError") ||
                "Unable to get your location. Please try selecting location manually on the map.";
          }

          console.error("Geolocation error:", error);
          toast.error(errorMessage);
        },
        {
          enableHighAccuracy: true,
          timeout: 15000, // Increased timeout to 15 seconds
          maximumAge: 300000, // Allow cached position up to 5 minutes
        },
      );
    } catch (err: unknown) {
      setIsGettingLocation(false);
      const _error = err as { code?: number; message?: string };
      console.error("Geolocation error:", err);
      toast.error(
        t("user.locationError") ||
          "Unable to get your location. Please try selecting location manually on the map.",
      );
    }
  }, [onCoordinateChange, showMap, setShowMap, t]);

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setShowMap(!showMap)}
          className="w-full sm:w-auto"
        >
          {showMap ? (
            <>
              <ChevronUp className="h-4 w-4 mr-2" />
              Hide Map
            </>
          ) : (
            <>
              <MapPin className="h-4 w-4 mr-2" />
              Select Location on Map
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={handleGetCurrentLocation}
          disabled={isGettingLocation}
          className="w-full sm:w-auto"
        >
          <Navigation className="h-4 w-4 mr-2" />
          {isGettingLocation
            ? t("common.gettingLocation")
            : t("common.useMyLocation")}
        </Button>
      </div>

      {showMap && (
        <>
          <Label className="mb-2 block">
            Click on the map to select coordinates
            {isLoadingAddress && (
              <span className="text-xs text-muted-foreground ml-2">
                (Loading address...)
              </span>
            )}
          </Label>
          <div
            ref={mapContainerRef}
            className="w-full h-64 sm:h-80 rounded-lg border overflow-hidden"
            style={{ minHeight: "256px" }}
          />
          {latitude && longitude ? (
            <p className="text-xs text-muted-foreground mt-2">
              Selected: {latitude}, {longitude}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
