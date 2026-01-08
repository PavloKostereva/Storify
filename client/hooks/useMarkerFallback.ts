import { useEffect, useRef } from "react";
import type { Listing } from "@/stores/useListingsStore";
import type maplibregl from "maplibre-gl";

interface UseMarkerFallbackProps {
  mapRef: React.MutableRefObject<maplibregl.Map | null>;
  mapboxRef: React.MutableRefObject<typeof maplibregl | null>;
  sortedListings: Listing[];
  markersRef: React.MutableRefObject<maplibregl.Marker[]>;
  usingMarkerFallbackRef: React.MutableRefObject<boolean>;
  disposingRef: React.MutableRefObject<boolean>;
  formatCurrency: (amount: number) => string;
  mapReady: boolean;
}

const STABLE_MAP = true;

export function useMarkerFallback({
  mapRef,
  mapboxRef,
  sortedListings,
  markersRef,
  usingMarkerFallbackRef,
  disposingRef,
  formatCurrency,
  mapReady,
}: UseMarkerFallbackProps) {
  const markerFallbackTimerRef = useRef<NodeJS.Timeout | null>(null);
  const markerFallbackMonitorRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || disposingRef.current) return;

    try {
      markersRef.current.forEach((mk) => {
        try {
          mk.remove();
        } catch {}
      });
      markersRef.current = [];
      usingMarkerFallbackRef.current = false;
    } catch {}

    try {
      if (markerFallbackTimerRef.current)
        clearTimeout(markerFallbackTimerRef.current);
    } catch {}

    markerFallbackTimerRef.current = setTimeout(() => {
      try {
        if (disposingRef.current) return;
        const m = mapRef.current;
        if (!m) return;

        const clusterLayer = STABLE_MAP ? "stable-clusters" : "clusters";
        const pointLayer = STABLE_MAP
          ? "stable-unclustered"
          : "unclustered-point";

        const hasAnyLayer = !!(
          m.getLayer(clusterLayer) ||
          m.getLayer(pointLayer) ||
          m.getLayer("clusters-alt")
        );

        const getRenderedCount = () => {
          try {
            const f1 =
              m.queryRenderedFeatures(undefined, {
                layers: [clusterLayer],
              }) || [];
            const f2 =
              m.queryRenderedFeatures(undefined, {
                layers: [pointLayer],
              }) || [];
            return (f1.length || 0) + (f2.length || 0);
          } catch {
            return 0;
          }
        };

        const withCoords = sortedListings.filter(
          (l) =>
            l.latitude !== undefined &&
            l.longitude !== undefined &&
            Number.isFinite(l.latitude) &&
            Number.isFinite(l.longitude),
        );

        const createMarkers = () => {
          const max = Math.min(withCoords.length, 1500);
          for (let i = 0; i < max; i++) {
            const l = withCoords[i];
            const el = document.createElement("div");
            const isPrivate = (l.category || "self-storage") === "private";
            el.style.cursor = "pointer";
            const pinColor = isPrivate ? "#d97706" : "#06b6d4";

            // Create canvas pin
            const canvas = document.createElement("canvas");
            const size = 28;
            canvas.width = size;
            canvas.height = size * 1.15;
            const ctx = canvas.getContext("2d")!;

            const centerX = size / 2;
            const circleY = size * 0.4;
            const radius = size * 0.32;
            const pointY = canvas.height - 2;

            // Fill pin shape without borders
            ctx.fillStyle = pinColor;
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

            // White center with slight shadow
            ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
            ctx.shadowBlur = 2;
            ctx.shadowOffsetY = 1;
            ctx.beginPath();
            ctx.fillStyle = "white";
            ctx.arc(centerX, circleY, radius * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowColor = "transparent";

            el.appendChild(canvas);
            const MapboxGL = mapboxRef.current;
            if (!MapboxGL) continue;
            const mk = new MapboxGL.Marker({
              element: el,
              anchor: "bottom",
            })
              .setLngLat([l.longitude!, l.latitude!])
              .addTo(m);
            try {
              el.addEventListener("click", () => {
                try {
                  const sameLoc = withCoords.filter(
                    (x) =>
                      x.latitude !== undefined &&
                      x.longitude !== undefined &&
                      l.latitude !== undefined &&
                      l.longitude !== undefined &&
                      Math.abs(x.latitude - l.latitude) < 1e-6 &&
                      Math.abs(x.longitude - l.longitude) < 1e-6,
                  );
                  const monthlys = sameLoc.map(
                    (s) => (s.pricePerDay || 0) * 30,
                  );
                  const filtered = monthlys.filter((m) => m >= 20);
                  const startPrice = sameLoc.length
                    ? filtered.length
                      ? Math.min(...filtered)
                      : Math.min(...monthlys)
                    : (l.pricePerDay || 0) * 30;
                  const city = String(l.address || l.subtitle || "");
                  const MapboxGL = mapboxRef.current;
                  if (!MapboxGL) return;
                  new MapboxGL.Popup({
                    offset: 10,
                    closeButton: true,
                    closeOnClick: true,
                  })
                    .setHTML(
                      `
                        <div style="display:block;min-width:200px;padding:0;font-size:13px;background:rgba(15,23,42,0.95);color:#fff;border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,0.6);">
                          <img src="${l.image}" alt="" style="display:block;width:100%;height:120px;object-fit:cover;" />
                          <div style="padding:8px">
                            <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">${l.title || "Unit"}</div>
                            ${city ? `<div style="margin-top:2px;color:#9ca3af">${city}</div>` : ""}
                            <div style="margin-top:6px;color:#22c55e">★ ${Number(l.rating || 0).toFixed(1)} <span style="color:#22c55e">· ${Number(l.reviews || 0)} reviews</span></div>
                            <div style="margin-top:6px;font-weight:700;font-size:13px;color:#d1d5db">${formatCurrency(startPrice)}/m²</div>
                          </div>
                        </div>
                      `,
                    )
                    .setLngLat([l.longitude!, l.latitude!])
                    .addTo(m);
                } catch {}
              });
            } catch {}
            markersRef.current.push(mk);
          }
        };

        const rendered = getRenderedCount();
        if (hasAnyLayer && rendered === 0 && withCoords.length) {
          if (!usingMarkerFallbackRef.current) {
            usingMarkerFallbackRef.current = true;
            try {
              markersRef.current.forEach((mk) => {
                try {
                  mk.remove();
                } catch {}
              });
            } catch {}
            markersRef.current = [];
            createMarkers();
          }
        }

        try {
          if (markerFallbackMonitorRef.current)
            clearInterval(markerFallbackMonitorRef.current);
        } catch {}
        let stableSeen = 0;
        markerFallbackMonitorRef.current = setInterval(() => {
          try {
            if (disposingRef.current) return;
            const count = getRenderedCount();
            const wantFallback = count === 0 && withCoords.length > 0;

            if (wantFallback && !usingMarkerFallbackRef.current) {
              usingMarkerFallbackRef.current = true;
              createMarkers();
              stableSeen = 0;
            } else if (!wantFallback && usingMarkerFallbackRef.current) {
              stableSeen++;
              if (stableSeen >= 6) {
                try {
                  markersRef.current.forEach((mk) => {
                    try {
                      mk.remove();
                    } catch {}
                  });
                } catch {}
                markersRef.current = [];
                usingMarkerFallbackRef.current = false;
                stableSeen = 0;
              }
            } else if (wantFallback) {
              stableSeen = 0;
            }
          } catch {}
        }, 1000);
      } catch {}
    }, 800);

    return () => {
      try {
        if (markerFallbackTimerRef.current)
          clearTimeout(markerFallbackTimerRef.current);
      } catch {}
      try {
        if (markerFallbackMonitorRef.current)
          clearInterval(markerFallbackMonitorRef.current);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedListings, mapReady]);
}
