import { useEffect } from "react";
import type { Listing } from "@/stores/useListingsStore";
import type maplibregl from "maplibre-gl";

interface UseMapDataSyncProps {
  mapRef: React.RefObject<maplibregl.Map | null>;
  mapboxRef: React.RefObject<typeof maplibregl | null>;
  sortedListings: Listing[];
  mapReady: boolean;
  setMarkerCount: (count: number) => void;
  disposingRef: React.MutableRefObject<boolean>;
  setDataTimerRef: React.MutableRefObject<number | null>;
  STABLE_MAP: boolean;
}

export function useMapDataSync({
  mapRef,
  mapboxRef,
  sortedListings,
  mapReady,
  setMarkerCount,
  disposingRef,
  setDataTimerRef,
  STABLE_MAP,
}: UseMapDataSyncProps) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || disposingRef.current || !mapReady) return;

    // Wait for map style to be loaded before adding sources/layers
    if (!map.isStyleLoaded()) {
      const styleLoadHandler = () => {
        // Style loaded, effect will re-run automatically
      };
      map.once("style.load", styleLoadHandler);
      return () => {
        map.off("style.load", styleLoadHandler);
      };
    }

    const srcId = STABLE_MAP ? "stable_listings" : "listings";
    try {
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
          cluster: true,
          clusterMaxZoom: 12,
          clusterRadius: 50,
          clusterMinPoints: 2,
        });
      }

      // Add cluster layers for STABLE_MAP
      if (STABLE_MAP) {
        if (!map.getLayer("stable-clusters")) {
          map.addLayer({
            id: "stable-clusters",
            type: "circle",
            source: srcId,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#5eead4",
                50,
                "#22d3ee",
                200,
                "#0284c7",
              ],
              "circle-radius": [
                "step",
                ["get", "point_count"],
                20,
                50,
                30,
                200,
                40,
              ],
              "circle-opacity": 0.85,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#0b1220",
            },
          });
        }
        if (!map.getLayer("stable-cluster-count")) {
          map.addLayer({
            id: "stable-cluster-count",
            type: "symbol",
            source: srcId,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
              "text-size": 14,
            },
            paint: {
              "text-color": "#ffffff",
              "text-halo-color": "#0b1220",
              "text-halo-width": 1,
            },
          });
        }
        if (!map.getLayer("stable-unclustered")) {
          map.addLayer({
            id: "stable-unclustered",
            type: "circle",
            source: srcId,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": [
                "match",
                ["get", "category"],
                "private",
                "#d97706",
                /* else */ "#06b6d4",
              ],
              "circle-radius": 6,
              "circle-opacity": 0.85,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#0b1220",
            },
          });
        }
      } else {
        // Non-STABLE_MAP layers
        if (!map.getLayer("clusters")) {
          map.addLayer({
            id: "clusters",
            type: "circle",
            source: srcId,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#5eead4",
                50,
                "#22d3ee",
                200,
                "#0284c7",
              ],
              "circle-radius": [
                "step",
                ["get", "point_count"],
                20,
                50,
                30,
                200,
                40,
              ],
              "circle-opacity": 0.85,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#0b1220",
            },
          });
        }
        if (!map.getLayer("cluster-count")) {
          map.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: srcId,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
              "text-size": 14,
            },
            paint: { "text-color": "#ffffff" },
          });
        }
        if (!map.getLayer("unclustered-point")) {
          map.addLayer({
            id: "unclustered-point",
            type: "circle",
            source: srcId,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": [
                "match",
                ["get", "category"],
                "private",
                "#d97706",
                /* else */ "#06b6d4",
              ],
              "circle-radius": 6,
              "circle-opacity": 0.85,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#0b1220",
            },
          });
        }
      }
    } catch (e) {
      console.warn("Failed to setup map layers:", e);
    }

    // Filter listings with valid coordinates
    // IMPORTANT: sortedListings should already be filtered by category in Index.tsx
    const withCoords = sortedListings.filter((l) => {
      const lat = l.latitude !== undefined ? Number(l.latitude) : NaN;
      const lng = l.longitude !== undefined ? Number(l.longitude) : NaN;
      return Number.isFinite(lat) && Number.isFinite(lng);
    });

    interface GeoJSONFeature {
      type: "Feature";
      geometry: { type: "Point"; coordinates: [number, number] };
      properties: Record<string, unknown>;
    }
    interface GeoJSONFeatureCollection {
      type: "FeatureCollection";
      features: GeoJSONFeature[];
    }
    const fc: GeoJSONFeatureCollection = {
      type: "FeatureCollection",
      features: withCoords.slice(0, 5000).map((l) => {
        const lat = l.latitude !== undefined ? Number(l.latitude) : 0;
        const lng = l.longitude !== undefined ? Number(l.longitude) : 0;
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng, lat] },
          properties: {
            id: l.id,
            title: l.title,
            subtitle: l.subtitle || "",
            image: l.image,
            pricePerDay: l.pricePerDay,
            rating: l.rating,
            reviews: l.reviews,
            badge: l.badge || "",
            sqm: l.sqm ?? null,
            features: l.features || "",
            latitude: lat,
            longitude: lng,
            category: (l.category || "self-storage") as
              | "private"
              | "self-storage",
            ownerEmail: l.ownerEmail || "",
          },
        };
      }),
    };

    try {
      if (setDataTimerRef.current)
        cancelAnimationFrame(setDataTimerRef.current);
    } catch {}
    setDataTimerRef.current = requestAnimationFrame(() => {
      try {
        if (disposingRef.current) return;
        const src = map.getSource(srcId) as maplibregl.GeoJSONSource | null;
        if (src && src.setData) {
          // Update data source
          src.setData(fc);

          // Ensure cluster layers are visible and properly rendered
          // This is especially important for Safari which may have WebGL rendering issues
          try {
            const layerIds = STABLE_MAP
              ? [
                  "stable-clusters",
                  "stable-cluster-count",
                  "stable-unclustered",
                ]
              : ["clusters", "cluster-count", "unclustered-point"];

            layerIds.forEach((id) => {
              try {
                if (map.getLayer(id)) {
                  // Force visibility
                  map.setLayoutProperty(id, "visibility", "visible");
                  // For Safari compatibility, ensure layers are properly initialized
                  const layer = map.getLayer(id);
                  if (layer && layer.type === "circle") {
                    // Trigger a style update to force re-render
                    try {
                      map.setPaintProperty(id, "circle-opacity", 0.85);
                    } catch {}
                  }
                }
              } catch (e) {
                console.warn(`Failed to update layer ${id}:`, e);
              }
            });

            // Force map repaint - important for Safari
            try {
              if (
                typeof (map as { triggerRepaint?: () => void })
                  .triggerRepaint === "function"
              ) {
                (map as { triggerRepaint: () => void }).triggerRepaint();
              }
            } catch {}

            // Additional Safari fix: trigger a resize event to force re-render
            try {
              if (
                typeof (map as { resize?: () => void }).resize === "function"
              ) {
                setTimeout(() => {
                  try {
                    (map as { resize: () => void }).resize();
                  } catch {}
                }, 100);
              }
            } catch {}
          } catch (e) {
            console.warn("Failed to update cluster layers:", e);
          }

          // First time data arrives, fit to bounds to reveal clusters
          try {
            const mapWithFlag = map as maplibregl.Map & {
              __fitted_once__?: boolean;
            };
            if (mapWithFlag.__fitted_once__ !== true && withCoords.length > 0) {
              const MapboxGL = mapboxRef.current;
              if (!MapboxGL) return;
              const b = new MapboxGL.LngLatBounds();
              withCoords.forEach((l) => {
                if (l.longitude !== undefined && l.latitude !== undefined) {
                  b.extend([Number(l.longitude), Number(l.latitude)]);
                }
              });
              map.fitBounds(b, { padding: 40, duration: 0 });
              mapWithFlag.__fitted_once__ = true;
            }
          } catch {}
        }
      } catch {}
      try {
        setMarkerCount(withCoords.length || sortedListings.length);
      } catch {}
    });

    try {
      setMarkerCount(withCoords.length || sortedListings.length);
    } catch {}
  }, [
    sortedListings,
    mapReady,
    mapRef,
    mapboxRef,
    setMarkerCount,
    disposingRef,
    setDataTimerRef,
    STABLE_MAP,
  ]);
}
