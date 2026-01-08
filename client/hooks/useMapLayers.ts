import { useEffect } from "react";
import { formatCurrency } from "@/lib/currency";
import type { Listing } from "@/stores/useListingsStore";
import type maplibregl from "maplibre-gl";

interface UseMapLayersProps {
  mapRef: React.RefObject<maplibregl.Map | null>;
  mapboxRef: React.RefObject<typeof maplibregl | null>;
  mapReady: boolean;
  STABLE_MAP: boolean;
  finalListings: Listing[];
  visibleListings: Listing[];
  setMarkerCount: (count: number) => void;
  startCheckout: (listing: Listing) => void;
}

/**
 * Hook to initialize and manage map layers, including clusters, points, and popups.
 * Handles click events, hover effects, and data visualization.
 */
export function useMapLayers({
  mapRef,
  mapboxRef,
  mapReady,
  STABLE_MAP,
  finalListings,
  visibleListings,
  setMarkerCount,
  startCheckout,
}: UseMapLayersProps) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    try {
      // Create pin icons using canvas
      const createPinIcon = (color: string) => {
        const canvas = document.createElement("canvas");
        const size = 32;
        canvas.width = size;
        canvas.height = size * 1.15; // Very compact proportions
        const ctx = canvas.getContext("2d")!;

        const centerX = size / 2;
        const circleY = size * 0.4;
        const radius = size * 0.32;
        const pointY = canvas.height - 2;

        // Create smooth pin shape without borders
        ctx.fillStyle = color;
        ctx.beginPath();

        // Top circle
        ctx.arc(centerX, circleY, radius, 0, Math.PI * 2);
        ctx.fill();

        // Short teardrop bottom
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

        // White center dot with slight shadow for depth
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
          // MapLibre expects ImageData or HTMLImageElement
          map.addImage("pin-blue", imageData, { pixelRatio: 1 });
        }
        if (!map.hasImage("pin-orange")) {
          const imageData = createPinIcon("#d97706");
          map.addImage("pin-orange", imageData, { pixelRatio: 1 });
        }
      } catch {
        // Ignore errors
      }

      const srcId = "listings";
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
          cluster: true,
          clusterMaxZoom: 12,
          clusterRadius: 50,
          clusterMinPoints: 2,
        });

        // Cluster circles
        if (!STABLE_MAP && !map.getLayer("clusters"))
          map.addLayer({
            id: "clusters",
            type: "circle",
            source: srcId,
            filter: ["has", "point_count"],
            layout: { visibility: "visible" },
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

        // Alternate cluster layer using 'cluster' boolean (robustness)
        if (!STABLE_MAP && !map.getLayer("clusters-alt"))
          map.addLayer({
            id: "clusters-alt",
            type: "circle",
            source: srcId,
            filter: ["==", ["get", "cluster"], true],
            layout: { visibility: "visible" },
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

        // Skip numeric labels to avoid glyph dependency
        if (!STABLE_MAP && !map.getLayer("cluster-count"))
          map.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: srcId,
            filter: ["has", "point_count"],
            layout: {
              visibility: "visible",
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
              "text-size": 14,
            },
            paint: { "text-color": "#ffffff" },
          });

        // Unclustered points (pin markers)
        if (
          (STABLE_MAP && !map.getLayer("stable-unclustered")) ||
          (!STABLE_MAP && !map.getLayer("unclustered-point"))
        )
          map.addLayer({
            id: STABLE_MAP ? "stable-unclustered" : "unclustered-point",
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

        // Extra fail-safe debug layer: disabled (using pin markers now)
        // if (!map.getLayer("points-debug"))
        //   map.addLayer({
        //     id: "points-debug",
        //     type: "circle",
        //     source: srcId,
        //     filter: ["!", ["has", "point_count"]],
        //     paint: {
        //       "circle-color": "#22c55e",
        //       "circle-opacity": 0.4,
        //       "circle-radius": 6,
        //     },
        //   } as any);

        // Click cluster (and label): always zoom in (don't register if STABLE_MAP since useMapClusters handles it)
        if (!STABLE_MAP) {
          const zoomCluster = (e: maplibregl.MapLayerMouseEvent) => {
            try {
              const features = map.queryRenderedFeatures(e.point, {
                layers: ["clusters"],
              });
              if (!features || !features.length) return;
              const f = features[0];
              if (!f.properties) return;
              const clusterId = f.properties.cluster_id as number;
              const geometry = f.geometry;
              if (geometry.type !== "Point") return;
              const center = geometry.coordinates as [number, number];
              const source = map.getSource(srcId) as maplibregl.GeoJSONSource;
              (
                source.getClusterExpansionZoom as (
                  clusterId: number,
                  callback: (error: Error | null, zoom: number) => void,
                ) => void
              )(clusterId, (err: Error | null, zoom: number) => {
                if (err) return;
                map.easeTo({ center, zoom });
              });
            } catch {}
          };
          map.on("click", "clusters", zoomCluster);
          map.on("click", "cluster-count", zoomCluster);
          // Hover cursor
          ["clusters", "cluster-count"].forEach((id) => {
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

        // Click single point to open popup and enable checkout
        map.on(
          "click",
          STABLE_MAP ? "stable-unclustered" : "unclustered-point",
          (e: maplibregl.MapLayerMouseEvent) => {
            try {
              const feat = e.features && e.features[0];
              if (!feat) return;
              interface PointProperties {
                id?: string;
                title?: string;
                subtitle?: string;
                pricePerDay?: number;
                image?: string;
                rating?: number;
                reviews?: number;
                badge?: string;
                sqm?: number;
                features?: string;
                latitude?: number;
                longitude?: number;
                category?: string;
                ownerEmail?: string;
                address?: string;
              }
              const p = (feat.properties || {}) as PointProperties;
              if (feat.geometry.type !== "Point") return;
              const lngLat = feat.geometry.coordinates as [number, number];
              const found = finalListings.find((x) => x.id === String(p.id));
              const l: Listing =
                found ||
                ({
                  id: String(p.id || ""),
                  title: String(p.title || "Unit"),
                  subtitle: String(p.subtitle || ""),
                  pricePerDay: Number(p.pricePerDay || 0),
                  image: String(p.image || ""),
                  rating: Number(p.rating || 0),
                  reviews: Number(p.reviews || 0),
                  badge: p.badge ? String(p.badge) : undefined,
                  sqm: p.sqm ? Number(p.sqm) : undefined,
                  features: p.features ? String(p.features) : undefined,
                  latitude: Number(p.latitude || 0),
                  longitude: Number(p.longitude || 0),
                  category:
                    (p.category as "private" | "self-storage") ||
                    "self-storage",
                  ownerEmail: p.ownerEmail ? String(p.ownerEmail) : undefined,
                  address: p.address ? String(p.address) : undefined,
                } as Listing);

              const sameLoc = (visibleListings || []).filter(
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
                  : (l.pricePerDay || 0) * 30;

              const city = String(l.address || l.subtitle || "");
              const MapboxGL = mapboxRef.current;
              if (!MapboxGL) return;
              const popup = new MapboxGL.Popup({
                offset: 10,
                closeButton: true,
                closeOnClick: true,
                className: "custom-map-popup",
              })
                .setHTML(
                  `<div role="button" aria-label="Open checkout" data-listing-id="${l.id}" style="display:block;min-width:200px;padding:0;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6);text-decoration:none;cursor:pointer">
                <img src="${l.image}" alt="" style="display:block;width:100%;height:120px;object-fit:cover;" />
                <div style="position:relative">
                  <div style="padding:8px">
                    <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">${l.title}</div>
                    ${city ? `<div style="margin-top:2px;color:#9ca3af">${city}</div>` : ""}
                    <div style="margin-top:6px;color:#22c55e">★ ${Number(l.rating || 0).toFixed(1)} <span style="color:#22c55e">· ${Number(l.reviews || 0)} reviews</span></div>
                    <div style="margin-top:6px;font-weight:700;font-size:13px;color:#d1d5db">${formatCurrency(startPrice)}/m²</div>
                  </div>
                </div>
              </div>`,
                )
                .setLngLat(lngLat)
                .addTo(map);

              setTimeout(() => {
                try {
                  const el = popup.getElement();
                  el?.addEventListener("click", (ev: MouseEvent) => {
                    try {
                      ev.preventDefault();
                    } catch {}
                    const orig = finalListings.find((x) => x.id === l.id) || l;
                    startCheckout(orig);
                  });
                } catch {}
              }, 0);
            } catch {}
          },
        );

        map.on("mouseenter", "unclustered-point", () => {
          try {
            map.getCanvas().style.cursor = "pointer";
          } catch {}
        });
        map.on("mouseleave", "unclustered-point", () => {
          try {
            map.getCanvas().style.cursor = "";
          } catch {}
        });

        // Seed the GeoJSON source with current listings immediately
        try {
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
          const srcNow = map.getSource(
            srcId,
          ) as maplibregl.GeoJSONSource | null;
          if (srcNow && srcNow.setData) srcNow.setData(fc);
          try {
            setMarkerCount(withCoords.length);
          } catch {}
        } catch {}
      }
    } catch {}
  }, [
    mapRef,
    mapboxRef,
    mapReady,
    STABLE_MAP,
    finalListings,
    visibleListings,
    setMarkerCount,
    startCheckout,
  ]);
}
