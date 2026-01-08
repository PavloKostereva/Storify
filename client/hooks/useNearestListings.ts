import { useState, useEffect } from "react";
import { distanceKm } from "@/lib/geography";
import { toast } from "sonner";
import type { Listing } from "@/stores/useListingsStore";
import type maplibregl from "maplibre-gl";

interface UseNearestListingsProps {
  finalListings: Listing[];
  mapRef: React.MutableRefObject<maplibregl.Map | null>;
  mapboxRef: React.MutableRefObject<typeof maplibregl | null>;
  userMarkerRef: React.MutableRefObject<maplibregl.Marker | null>;
  autoUpdateOnMove: boolean;
  onNearestListingsChange: (listings: Listing[]) => void;
}

export function useNearestListings({
  finalListings,
  mapRef,
  mapboxRef,
  userMarkerRef,
  autoUpdateOnMove,
  onNearestListingsChange,
}: UseNearestListingsProps) {
  const [nearestListings, setNearestListings] = useState<Listing[]>([]);
  const [findingNearby, setFindingNearby] = useState(false);

  // Reset nearestListings on component mount
  useEffect(() => {
    setNearestListings([]);
  }, []);

  // Reset nearestListings when finalListings change
  useEffect(() => {
    if (finalListings.length > 0) {
      const candidates = finalListings
        .filter(
          (l) =>
            l.latitude !== undefined &&
            l.longitude !== undefined &&
            Number.isFinite(l.latitude) &&
            Number.isFinite(l.longitude),
        )
        .slice(0, 6);

      setNearestListings(candidates);
    }
  }, [finalListings]);

  // Reset nearestListings when autoUpdateOnMove changes
  useEffect(() => {
    setNearestListings([]);
  }, [autoUpdateOnMove]);

  // Update nearest listings when map moves
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    let updateTimeout: NodeJS.Timeout | null = null;

    const updateNearestListings = () => {
      // Debounce updates to avoid too frequent recalculations
      if (updateTimeout) {
        clearTimeout(updateTimeout);
      }

      updateTimeout = setTimeout(() => {
        try {
          const c = map.getCenter();
          const lat0 = c.lat;
          const lng0 = c.lng;

          const candidates = finalListings
            .filter(
              (l) =>
                l.latitude !== undefined &&
                l.longitude !== undefined &&
                Number.isFinite(l.latitude) &&
                Number.isFinite(l.longitude),
            )
            .map((l) => ({
              l,
              d: distanceKm(lat0, lng0, l.latitude!, l.longitude!),
            }))
            .sort((a, b) => a.d - b.d)
            .slice(0, 6);

          const nearestListings = candidates.map((x) => x.l);
          setNearestListings(nearestListings);
          onNearestListingsChange(nearestListings);
        } catch (e) {
          console.error("Error updating nearest listings:", e);
        }
      }, 300);
    };

    map.on("moveend", updateNearestListings);
    map.on("zoomend", updateNearestListings);

    return () => {
      if (updateTimeout) {
        clearTimeout(updateTimeout);
      }
      map.off("moveend", updateNearestListings);
      map.off("zoomend", updateNearestListings);
    };
  }, [finalListings, onNearestListingsChange, mapRef]);

  // Find nearby listings using geolocation
  const findNearby = async () => {
    if (findingNearby) return;
    setFindingNearby(true);

    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser.", {
        id: "geolocation-unsupported-hook",
      });
      setFindingNearby(false);
      return;
    }

    try {
      const permission = await navigator.permissions.query({
        name: "geolocation" as PermissionName,
      });
      if (permission.state === "denied") {
        toast.error(
          "Location access is blocked. You can search for your city manually or enable location permissions in your browser settings.",
          {
            duration: 6000,
            id: "location-denied-hook",
          },
        );
        setFindingNearby(false);
        return;
      }
    } catch (e) {
      // Permission query might not be supported, continue anyway
    }

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (position) => resolve(position),
          (error) => {
            reject(error);
          },
          {
            timeout: 10000,
            enableHighAccuracy: true,
            maximumAge: 300000,
          },
        );
      });

      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      const map = mapRef.current;
      if (map) {
        if (userMarkerRef.current) {
          userMarkerRef.current.remove();
          userMarkerRef.current = null;
        }

        // Create user location marker
        const el = document.createElement("div");
        el.className = "user-location-marker";
        el.style.cssText = `
          width: 25px;
          height: 25px;
          background: #ff6b35;
          border: 2px solid white;
          border-radius: 50%;
          box-shadow: 0 6px 20px rgba(0,0,0,0.4);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          color: white;
          font-weight: bold;
          z-index: 100;
        `;
        el.textContent = "👤";
        const MapboxGL = mapboxRef.current;
        if (!MapboxGL) return;
        const userMarker = new MapboxGL.Marker(el)
          .setLngLat([lng, lat])
          .addTo(map);
        userMarkerRef.current = userMarker;

        // Add radius circle
        try {
          if (map.getLayer("user-radius")) {
            map.removeLayer("user-radius");
          }
          if (map.getSource("user-radius")) {
            map.removeSource("user-radius");
          }

          map.addSource("user-radius", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  geometry: {
                    type: "Point",
                    coordinates: [lng, lat],
                  },
                  properties: {},
                },
              ],
            },
          });

          map.addLayer({
            id: "user-radius",
            type: "circle",
            source: "user-radius",
            paint: {
              "circle-radius": [
                "interpolate",
                ["linear"],
                ["zoom"],
                0,
                0,
                10,
                2000,
                15,
                5000,
                20,
                10000,
              ],
              "circle-color": "#06b6d4",
              "circle-opacity": 0.1,
              "circle-stroke-color": "#06b6d4",
              "circle-stroke-width": 2,
              "circle-stroke-opacity": 0.3,
            },
          });
        } catch (e) {
          console.warn("Failed to add radius circle:", e);
        }
      }

      // Find nearby listings
      const allListings = finalListings
        .filter(
          (l) =>
            l.latitude !== undefined &&
            l.longitude !== undefined &&
            Number.isFinite(l.latitude) &&
            Number.isFinite(l.longitude),
        )
        .map((l) => ({
          l,
          d: distanceKm(lat, lng, l.latitude!, l.longitude!),
        }))
        .sort((a, b) => a.d - b.d);

      let candidates = allListings
        .filter((item) => item.d <= 50)
        .slice(0, 6)
        .map((x) => x.l);

      if (candidates.length === 0) {
        candidates = allListings.slice(0, 6).map((x) => x.l);

        if (candidates.length > 0) {
          const nearestDistance = allListings[0].d;
          toast.info(
            `No storage units within 50km. Showing nearest listings (${nearestDistance.toFixed(1)}km away).`,
            { id: "no-units-50km-hook" },
          );
        }
      }

      setNearestListings(candidates);
      onNearestListingsChange(candidates);

      if (candidates.length === 0) {
        toast.warning(
          "No storage units found. Try searching for a specific city.",
          { id: "no-units-found-hook" },
        );
        setFindingNearby(false);
        return;
      }

      // Center map on nearest listing
      if (map && candidates.length) {
        const nearest = candidates[0];
        if (nearest && nearest.latitude && nearest.longitude) {
          map.easeTo({
            center: [nearest.longitude as number, nearest.latitude as number],
            zoom: 10,
            duration: 2000,
          });
        }

        setTimeout(() => {
          const MapboxGL = mapboxRef.current;
          if (!MapboxGL) return;
          const bounds = new MapboxGL.LngLatBounds();
          candidates.slice(0, 4).forEach((c) => {
            if (c.latitude !== undefined && c.longitude !== undefined) {
              bounds.extend([c.longitude, c.latitude]);
            }
          });
          bounds.extend([lng, lat]);
          map.fitBounds(bounds, {
            padding: 80,
            maxZoom: 12,
            duration: 1500,
          });
        }, 1000);
      }

      toast.success(
        `Found ${candidates.length} nearby listings. Map centered on the nearest one.`,
        { id: "nearby-listings-success-hook" },
      );
    } catch (e: unknown) {
      const error = e as
        | GeolocationPositionError
        | { code?: number; message?: string };

      if (error.code === 1) {
        toast.error(
          "Location access denied. You can search for your city manually or enable location permissions in your browser settings.",
          {
            duration: 6000,
            id: "location-error-1-hook",
          },
        );
      } else if (error.code === 2) {
        toast.error(
          "GPS cannot determine your location. Try:\n• Enable GPS/Location Services on your device\n• Move to an area with better signal\n• Or search for your city manually",
          {
            id: "location-error-2-hook",
            duration: 8000,
          },
        );
      } else if (error.code === 3) {
        toast.error("Location request timed out. Please try again.", {
          id: "location-error-3-hook",
          duration: 7000,
        });
      } else {
        toast.error("Failed to find nearby listings. Please try again.", {
          id: "location-error-unknown-hook",
          duration: 7000,
        });
      }
    } finally {
      setFindingNearby(false);
    }
  };

  // Clear location filter
  const clearLocationFilter = () => {
    const map = mapRef.current;
    if (map) {
      try {
        if (map.getLayer("user-radius")) {
          map.removeLayer("user-radius");
        }
        if (map.getSource("user-radius")) {
          map.removeSource("user-radius");
        }
        if (userMarkerRef.current) {
          userMarkerRef.current.remove();
          userMarkerRef.current = null;
        }
      } catch (e) {
        console.warn("Failed to clear radius:", e);
      }
    }
  };

  // Reset map view to show all listings
  const resetMapView = () => {
    const map = mapRef.current;

    if (map) {
      const withCoords = finalListings.filter(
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
          bounds.extend([l.longitude!, l.latitude!]);
        });

        map.fitBounds(bounds, {
          padding: 40,
          maxZoom: 12,
          duration: 1000,
        });
      }
    }
  };

  return {
    nearestListings,
    setNearestListings,
    findingNearby,
    findNearby,
    clearLocationFilter,
    resetMapView,
  };
}
