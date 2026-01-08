import { useEffect } from "react";
import type { Listing } from "@/stores/useListingsStore";
import type maplibregl from "maplibre-gl";

interface UseMapClustersProps {
  mapRef: React.RefObject<maplibregl.Map | null>;
  mapboxRef: React.RefObject<typeof maplibregl | null>;
  finalListings: Listing[];
  setMarkerCount: (count: number) => void;
}

export function useMapClusters({
  mapRef,
  mapboxRef,
  finalListings,
  setMarkerCount,
}: UseMapClustersProps) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapboxRef.current) return;

    const STABLE_MAP = true;

    const earlyInit = async () => {
      try {
        const createPinIcon = (color: string) => {
          const canvas = document.createElement("canvas");
          const size = 32;
          canvas.width = size;
          canvas.height = size * 1.15;
          const ctx = canvas.getContext("2d")!;

          const centerX = size / 2;
          const circleY = size * 0.4;
          const radius = size * 0.32;
          const pointY = canvas.height - 2;

          ctx.fillStyle = color;
          ctx.beginPath();

          ctx.arc(centerX, circleY, radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(centerX - radius * 0.7, circleY + radius * 0.4);
          ctx.bezierCurveTo(
            centerX - radius * 0.45,
            circleY + radius * 0.85,
            centerX - radius * 0.15,
            circleY + radius * 1.2,
            centerX,
            pointY,
          );
          ctx.bezierCurveTo(
            centerX + radius * 0.15,
            circleY + radius * 1.2,
            centerX + radius * 0.45,
            circleY + radius * 0.85,
            centerX + radius * 0.7,
            circleY + radius * 0.4,
          );
          ctx.closePath();
          ctx.fill();

          ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
          ctx.shadowBlur = 2;
          ctx.shadowOffsetY = 1;
          ctx.beginPath();
          ctx.fillStyle = "white";
          ctx.arc(centerX, circleY, radius * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowColor = "transparent";

          return ctx.getImageData(0, 0, canvas.width, canvas.height);
        };

        try {
          if (!map.hasImage("pin-blue")) {
            const imageData = createPinIcon("#06b6d4");
            map.addImage("pin-blue", imageData, { pixelRatio: 1 });
          }
          if (!map.hasImage("pin-orange")) {
            const imageData = createPinIcon("#d97706");
            map.addImage("pin-orange", imageData, { pixelRatio: 1 });
          }
        } catch {
          // Ignore errors
        }

        if (STABLE_MAP) {
          const srcId = "stable_listings";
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
          if (!map.getLayer("stable-clusters"))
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
                  16,
                  50,
                  22,
                  200,
                  28,
                ],
                "circle-opacity": 0.85,
                "circle-stroke-width": 2,
                "circle-stroke-color": "#0b1220",
              },
            });
          if (!map.getLayer("stable-cluster-count"))
            map.addLayer({
              id: "stable-cluster-count",
              type: "symbol",
              source: srcId,
              filter: ["has", "point_count"],
              layout: {
                visibility: "visible",
                "text-field": ["get", "point_count_abbreviated"],
                "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
                "text-size": 12,
              },
              paint: {
                "text-color": "#ffffff",
                "text-halo-color": "#0b1220",
                "text-halo-width": 1,
              },
            });
          if (!map.getLayer("stable-unclustered"))
            map.addLayer({
              id: "stable-unclustered",
              type: "symbol",
              source: srcId,
              filter: ["!", ["has", "point_count"]],
              layout: {
                "icon-image": [
                  "match",
                  ["get", "category"],
                  "private",
                  "pin-orange",
                  /* else */ "pin-blue",
                ],
                "icon-size": 0.85,
                "icon-allow-overlap": true,
                "icon-anchor": "bottom",
                "icon-offset": [0, 0],
              },
            });

          const zoomIntoCluster = (e: maplibregl.MapLayerMouseEvent) => {
            try {
              const features = map.queryRenderedFeatures(e.point, {
                layers: ["stable-clusters"],
              });
              if (!features || !features.length) return;
              const f = features[0];
              if (!f.properties) return;
              const clusterId = f.properties.cluster_id as number;
              const geometry = f.geometry;
              if (geometry.type !== "Point") return;
              const center = geometry.coordinates as [number, number];
              const src = map.getSource(srcId) as maplibregl.GeoJSONSource;
              (
                src.getClusterExpansionZoom as (
                  clusterId: number,
                  callback: (error: Error | null, zoom: number) => void,
                ) => void
              )(clusterId, (_: Error | null, zoom: number) => {
                try {
                  map.easeTo({ center, zoom });
                } catch {}
              });
            } catch {}
          };

          map.on("click", "stable-clusters", zoomIntoCluster);
          map.on("click", "stable-cluster-count", zoomIntoCluster);
          // Hover cursor
          ["stable-clusters", "stable-cluster-count"].forEach((id) => {
            map.on("mouseenter", id, () => {
              try {
                map.getCanvas().style.cursor = "pointer";
              } catch {}
            });
            map.on("mouseleave", id, () => {
              try {
                map.getCanvas().style.cursor = "";
              } catch {}
            });
          });
        }

        const withCoords = finalListings.filter((l) => {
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

        if (STABLE_MAP) {
          const src = map.getSource(
            "stable_listings",
          ) as maplibregl.GeoJSONSource | null;
          if (src && src.setData) src.setData(fc);
        } else {
          const src = map.getSource(
            "listings",
          ) as maplibregl.GeoJSONSource | null;
          if (src && src.setData) src.setData(fc);
        }

        try {
          // Ensure cluster/point layers are visible and above base
          [
            STABLE_MAP ? "stable-clusters" : "clusters",
            STABLE_MAP ? "stable-cluster-count" : "cluster-count",
            STABLE_MAP ? "stable-unclustered" : "unclustered-point",
          ].forEach((id) => {
            try {
              map.setLayoutProperty(id, "visibility", "visible");
            } catch {}
            try {
              // Optional moveLayer method - may not exist in all MapLibre versions
              if (
                typeof (map as { moveLayer?: (id: string) => void })
                  .moveLayer === "function"
              ) {
                (map as { moveLayer: (id: string) => void }).moveLayer(id);
              }
            } catch {}
          });
        } catch {}

        try {
          setMarkerCount(withCoords.length);
        } catch {}

        // Note: Auto-centering disabled to allow free map navigation
        // Previously this would snap the map back to listings bounds if you navigated away
        try {
          if (withCoords.length) {
            // const b = new (mapboxRef.current as any).LngLatBounds();
            // withCoords.forEach((l) =>
            //   b.extend([l.longitude as number, l.latitude as number]),
            // );
            // const c = map.getCenter();
            // const within = b.contains([c.lng, c.lat]);
            // if (!within) map.fitBounds(b, { padding: 40, duration: 0 });
          }
        } catch {}
      } catch {}
    };

    earlyInit();

    return () => {
      try {
        // @ts-expect-error - MapLibre types don't properly support layer-specific event handlers
        map.off("click", "stable-clusters");
        // @ts-expect-error - MapLibre types don't properly support layer-specific event handlers
        map.off("click", "stable-cluster-count");
        ["stable-clusters", "stable-cluster-count"].forEach((id) => {
          // @ts-expect-error - MapLibre types don't properly support layer-specific event handlers
          map.off("mouseenter", id);
          // @ts-expect-error - MapLibre types don't properly support layer-specific event handlers
          map.off("mouseleave", id);
        });
      } catch {}
    };
  }, [mapRef, mapboxRef, finalListings, setMarkerCount]);
}
