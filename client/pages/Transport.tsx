import { useEffect, useMemo, useRef, useState } from "react";
// Use default import for runtime, type-only imports for types (better tree-shaking)
import maplibregl from "maplibre-gl";
import type {
  Map,
  Marker,
  StyleSpecification,
  GeoJSONSource,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useListings, type Listing } from "@/stores/useListingsStore";
import { geocodeAddress } from "@/lib/geocode";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/currency";
import { distanceKm } from "@/lib/geography";
import { OSM_STYLE } from "@/lib/osm-style";
import SecureImage from "@/components/ui/SecureImage";
import { useApiMutation } from "@/hooks/useApiQuery";
import type { AxiosError } from "axios";

interface GeocodeSuggestion {
  place_name?: string;
  text?: string;
  center?: [number, number];
}

const safeFetch = async (
  url: string,
  opts?: RequestInit,
): Promise<Response | null> => {
  try {
    return await fetch(url, opts);
  } catch {
    return null;
  }
};

function useQuery() {
  const { search } = useLocation();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export default function Transport() {
  const disposedRef = useRef(false);
  const { listings } = useListings();
  const navigate = useNavigate();
  const qs = useQuery();
  const listingId = qs.get("id") || qs.get("listingId") || "";
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);

  useEffect(() => {
    if (listingId) {
      const found = listings.find((l) => l.id === listingId);
      if (found) setSelectedListing(found);
    }
  }, [listingId, listings]);

  const [manualListingId, setManualListingId] = useState("");
  useEffect(() => {
    if (!listingId && listings.length && !selectedListing) {
      setManualListingId(listings[0].id);
      setSelectedListing(listings[0]);
    }
  }, [listingId, listings, selectedListing]);

  const notifyInputRef = useRef<HTMLInputElement | null>(null);
  const [notifyEmail, setNotifyEmail] = useState<string>("");
  const [notifyLoading, setNotifyLoading] = useState<boolean>(false);

  useEffect(() => {
    try {
      notifyInputRef.current?.focus();
    } catch {}
  }, []);

  // Notify mutation
  const notifyMutation = useApiMutation<
    { ok: boolean; error?: string },
    {
      userEmail: string;
      subject: string;
      message: string;
      meta: { page: string };
    }
  >("/notify", "POST", {
    onSuccess: () => {
      toast.success("We&apos;ll notify you when Transport launches");
      setNotifyEmail("");
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            "Failed to register"
          : error.message || "Failed to register";
      toast.error("Failed to register: " + errorMessage);
    },
  });

  const handleNotify = async () => {
    const email = String(notifyEmail || "").trim();
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      toast.error("Enter a valid email address");
      return;
    }
    setNotifyLoading(true);
    notifyMutation.mutate(
      {
        userEmail: email,
        subject: "Notify when Transport launches in my area",
        message: `User requested to be notified when Transport is available in their area. Email: ${email}`,
        meta: { page: "transport" },
      },
      {
        onSettled: () => {
          setNotifyLoading(false);
        },
      },
    );
  };

  // Address autocomplete state
  const [pickupSearch, setPickupSearch] = useState("");
  const [pickup, setPickup] = useState<{
    latitude: number;
    longitude: number;
    text: string;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!pickupSearch || pickupSearch.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(async () => {
      try {
        const countries =
          "us,ca,gb,de,fr,es,it,nl,se,no,fi,dk,be,lu,ie,pl,cz,at,ch,pt,ro,hu,gr";
        const url = `/api/geocode?address=${encodeURIComponent(pickupSearch)}&suggest=1&limit=5&countries=${encodeURIComponent(countries)}`;
        const resp = await safeFetch(url);
        const data = resp && resp.ok ? await resp.json() : null;
        setSuggestions((data && data.features) || []);
      } catch {
        setSuggestions([]);
      }
    }, 300);
  }, [pickupSearch]);

  // Map init
  const mapRef = useRef<Map | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const routeId = "transport-route";
  const pickupMarkerRef = useRef<Marker | null>(null);
  const facilityMarkerRef = useRef<Marker | null>(null);
  const swallowMapErrorRef = useRef<
    ((ev: { preventDefault?: () => void }) => void) | null
  >(null);

  const pickupCoords = useMemo(
    () =>
      pickup ? ([pickup.longitude, pickup.latitude] as [number, number]) : null,
    [pickup],
  );
  const facilityCoords = useMemo(
    () =>
      selectedListing &&
      selectedListing.longitude !== undefined &&
      selectedListing.latitude !== undefined
        ? ([
            selectedListing.longitude as number,
            selectedListing.latitude as number,
          ] as [number, number])
        : null,
    [selectedListing],
  );

  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    const center: [number, number] =
      selectedListing &&
      selectedListing.longitude !== undefined &&
      selectedListing.latitude !== undefined
        ? [
            selectedListing.longitude as number,
            selectedListing.latitude as number,
          ]
        : [10.0, 50.0]; // Europe center

    let styleToUse: StyleSpecification | null = null;
    (async () => {
      try {
        const sresp = await safeFetch(`/api/map-style`);
        styleToUse = sresp && sresp.ok ? await sresp.json() : OSM_STYLE;
      } catch {
        styleToUse = OSM_STYLE;
      }
      if (!styleToUse) styleToUse = OSM_STYLE;
      try {
        const map = new maplibregl.Map({
          container: containerRef.current as HTMLElement,
          style: styleToUse,
          center,
          zoom: 4,
          failIfMajorPerformanceCaveat: false,
          transformRequest: (url: string) => {
            try {
              const u = new URL(url, window.location.origin);
              const sameOrigin = u.origin === window.location.origin;
              const isHttp = u.protocol === "http:" || u.protocol === "https:";
              if (!sameOrigin && isHttp) {
                const proxyHosts = new Set([
                  "tile.openstreetmap.org",
                  "a.tile.openstreetmap.org",
                  "b.tile.openstreetmap.org",
                  "c.tile.openstreetmap.org",
                  // Do not proxy CARTO; fetch directly for broader hosting compatibility
                  // "basemaps.cartocdn.com",
                  "maps.geoapify.com",
                ]);
                if (u.hostname === "api.mapbox.com") {
                  return { url };
                }
                if (proxyHosts.has(u.hostname)) {
                  const abs = new URL(
                    `/api/map-proxy?url=${encodeURIComponent(u.toString())}`,
                    window.location.origin,
                  ).toString();
                  return { url: abs };
                }
              }
            } catch {}
            return { url };
          },
        });
        mapRef.current = map;

        // ensure tiles render properly when the container becomes visible or window resizes
        try {
          setTimeout(() => {
            try {
              map.resize();
            } catch {}
          }, 150);
        } catch {}
        const _onResizeTransport = () => {
          try {
            map.resize();
          } catch {}
        };
        (
          window as Window & { _onResizeTransport?: () => void }
        )._onResizeTransport = _onResizeTransport;
        window.addEventListener("resize", _onResizeTransport);

        map.once("load", () => {
          if (facilityCoords) {
            facilityMarkerRef.current?.remove();
            facilityMarkerRef.current = new maplibregl.Marker({
              color: "#111827",
            })
              .setLngLat(facilityCoords)
              .addTo(map);
          }
        });

        const swallowMapError = (ev: { preventDefault?: () => void }) => {
          try {
            if (ev && ev.preventDefault) {
              ev.preventDefault();
            }
          } catch {}
        };
        swallowMapErrorRef.current = swallowMapError;
        map.on(
          "error",
          async (ev: {
            preventDefault?: () => void;
            error?: { name?: string; message?: string; stack?: string };
            message?: string;
          }) => {
            try {
              const isAbort =
                ev &&
                ((ev.error && ev.error.name === "AbortError") ||
                  (ev &&
                    ev.message &&
                    String(ev.message).includes("AbortError")) ||
                  String(ev).includes("AbortError"));
              if (isAbort) {
                try {
                  if (ev && ev.preventDefault) {
                    ev.preventDefault();
                  }
                } catch {}
                return;
              }
              // suppress noisy fetch failures originating from mapbox internals
              const reasonMsg =
                (ev && ev.message) ||
                (ev && ev.error && ev.error.message) ||
                "";
              const reasonStack = (ev && ev.error && ev.error.stack) || "";
              const isAbortLike =
                String(reasonMsg).includes("Failed to fetch") ||
                String(reasonMsg).includes("AbortError") ||
                String(reasonMsg).includes("signal is aborted") ||
                (ev && ev.error && ev.error.name === "AbortError");
              if (isAbortLike || String(reasonStack).includes("mapbox-gl")) {
                try {
                  if (ev && ev.preventDefault) {
                    ev.preventDefault();
                  }
                } catch {}
                return;
              }
              const s2 = await safeFetch(`/api/map-style`);
              const style = s2 && s2.ok ? await s2.json() : OSM_STYLE;
              try {
                if (
                  !(window as Window & { __transport_disposed?: boolean })
                    .__transport_disposed
                )
                  map.setStyle(style);
              } catch {
                if (
                  !(window as Window & { __transport_disposed?: boolean })
                    .__transport_disposed
                )
                  map.setStyle(OSM_STYLE);
              }
            } catch {
              try {
                if (!disposedRef.current) map.setStyle(OSM_STYLE);
              } catch {}
            }
          },
        );

        // Suppress noisy mapbox fetch errors globally in this view
        const _onUnhandledRejectionT = (ev: PromiseRejectionEvent) => {
          try {
            const reason: unknown = ev?.reason || null;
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
              msg.includes("signal is aborted")
            ) {
              try {
                ev.preventDefault();
              } catch {}
              return;
            }
          } catch {}
        };
        const _onErrorEventT = (ev: ErrorEvent) => {
          try {
            const msg = ev?.message ? String(ev.message) : "";
            const _filename = ev?.filename ? String(ev.filename) : "";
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
        (
          window as Window & {
            _onUnhandledRejectionT?: (ev: PromiseRejectionEvent) => void;
            _onErrorEventT?: (ev: ErrorEvent) => void;
          }
        )._onUnhandledRejectionT = _onUnhandledRejectionT;
        (
          window as Window & {
            _onUnhandledRejectionT?: (ev: PromiseRejectionEvent) => void;
            _onErrorEventT?: (ev: ErrorEvent) => void;
          }
        )._onErrorEventT = _onErrorEventT;
        window.addEventListener("unhandledrejection", _onUnhandledRejectionT);
        window.addEventListener("error", _onErrorEventT);
        try {
          map.on("error", swallowMapError);
        } catch {}
      } catch {
        // Graceful fallback: render a lightweight placeholder when WebGL/worker fails
        const el = containerRef.current as HTMLElement;
        if (el) {
          el.innerHTML = "";
          const msg = document.createElement("div");
          msg.className =
            "flex h-full items-center justify-center text-sm text-muted-foreground";
          msg.textContent = "Map preview unavailable on this device.";
          el.appendChild(msg);
        }
      }
    })();

    return () => {
      try {
        disposedRef.current = true;
      } catch {}
      try {
        const h = (window as Window & { _onResizeTransport?: () => void })
          ._onResizeTransport;
        if (h) window.removeEventListener("resize", h);
      } catch {}
      try {
        const u = (
          window as Window & {
            _onUnhandledRejectionT?: (ev: PromiseRejectionEvent) => void;
          }
        )._onUnhandledRejectionT;
        if (u) window.removeEventListener("unhandledrejection", u);
      } catch {}
      try {
        const v = (
          window as Window & { _onErrorEventT?: (ev: ErrorEvent) => void }
        )._onErrorEventT;
        if (v) window.removeEventListener("error", v);
      } catch {}
      try {
        if (mapRef.current) {
          try {
            if (swallowMapErrorRef.current) {
              mapRef.current.off("error", swallowMapErrorRef.current);
            }
          } catch {}
          try {
            mapRef.current.remove();
          } catch {}
          mapRef.current = null;
        }
      } catch {}
    };
  }, [selectedListing, facilityCoords]);

  // Date/time and options
  const [date, setDate] = useState<Date | undefined>(undefined);
  const [windowSlot, setWindowSlot] = useState<string>("12-16");
  const [helpers, setHelpers] = useState<number>(0);
  const [boxes, setBoxes] = useState<number>(0);
  const [floors, setFloors] = useState<number>(0);
  const [longCarry, setLongCarry] = useState<number>(0);
  const [insurance, setInsurance] = useState<boolean>(false);

  // Pricing config (can be adjusted later)
  const baseFee = 49; // city-tier base
  const perKm = 2.5; // per km rate
  const helperPerBlock = 39; // per helper flat add-on
  const perFloor = 8;
  const per10mCarry = 6;
  const boxUnit = 2;
  const vatRate = 0.2; // 20%

  const distance = useMemo(() => {
    if (!pickupCoords || !facilityCoords) return 0;
    return distanceKm(
      pickupCoords[1],
      pickupCoords[0],
      facilityCoords[1],
      facilityCoords[0],
    );
  }, [pickupCoords, facilityCoords]);

  const peakSurchargeRate = useMemo(() => {
    if (!date) return 0;
    const day = date.getDay(); // 0=Sun .. 6=Sat
    const isPeakDay = day === 5 || day === 6; // Fri/Sat
    const isPeakWindow = windowSlot === "08-12";
    return isPeakDay && isPeakWindow ? 0.1 : 0;
  }, [date, windowSlot]);

  const subtotal = useMemo(() => {
    const base = baseFee + distance * perKm;
    const addOns =
      helpers * helperPerBlock +
      floors * perFloor +
      Math.ceil(longCarry / 10) * per10mCarry +
      boxes * boxUnit +
      (insurance
        ? Math.round(
            (selectedListing ? selectedListing.pricePerDay * 30 * 0.1 : 0) * 10,
          ) / 10
        : 0);
    const peak = (base + addOns) * peakSurchargeRate;
    let s = base + addOns + peak;
    if (s < 35) s = 35; // minimum charge guardrail
    return s;
  }, [
    distance,
    helpers,
    floors,
    longCarry,
    boxes,
    insurance,
    peakSurchargeRate,
    selectedListing,
  ]);

  const vat = useMemo(() => subtotal * vatRate, [subtotal]);
  const total = useMemo(() => subtotal + vat, [subtotal, vat]);

  // Draw/update route line and markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (facilityCoords) {
      facilityMarkerRef.current?.remove();
      facilityMarkerRef.current = new maplibregl.Marker({
        color: "#111827",
      })
        .setLngLat(facilityCoords)
        .addTo(map);
    }

    if (!pickupCoords || !facilityCoords) return;

    const draw = () => {
      pickupMarkerRef.current?.remove();
      pickupMarkerRef.current = new maplibregl.Marker({
        color: "#2563eb",
      })
        .setLngLat(pickupCoords)
        .addTo(map);

      const geojson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [pickupCoords, facilityCoords],
            },
            properties: {},
          },
        ],
      };
      if (map.getSource(routeId)) {
        (map.getSource(routeId) as GeoJSONSource).setData(geojson);
      } else {
        map.addSource(routeId, { type: "geojson", data: geojson });
        map.addLayer({
          id: routeId,
          type: "line",
          source: routeId,
          paint: { "line-color": "#2563eb", "line-width": 4 },
        });
      }
      map.fitBounds([pickupCoords, facilityCoords], {
        padding: 60,
        maxZoom: 13,
      });
    };

    if (map.isStyleLoaded && map.isStyleLoaded()) draw();
    else map.once("load", draw);
  }, [pickupCoords, facilityCoords]);

  const onSelectSuggestion = async (s: GeocodeSuggestion) => {
    try {
      setPickupSearch(s.place_name || s.text || pickupSearch);
      setShowSuggestions(false);
      setSuggestions([]);
      const coords =
        s.center && s.center.length >= 2
          ? {
              latitude: s.center[1],
              longitude: s.center[0],
              text: s.place_name || s.text,
            }
          : await geocodeAddress(s.place_name || s.text || pickupSearch);
      if (coords)
        setPickup({ ...coords, text: s.place_name || s.text || pickupSearch });
    } catch {}
  };

  const disabledDays = (d: Date) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // lead time: 1 day
    if (d < new Date(today.getTime() + 24 * 60 * 60 * 1000)) return true;
    // blackout Sundays
    if (d.getDay() === 0) return true;
    return false;
  };

  const checkoutMutation = useApiMutation<
    { id?: string; url?: string; ok?: boolean; error?: string },
    {
      listingId: string;
      title: string;
      location_text: string;
      duration: number;
      cycle: string;
      amount_cents: number;
      transport_meta: {
        pickup: string;
        pickup_lat: number;
        pickup_lng: number;
        date: string;
        window: string;
        distance_km: number;
        helpers: number;
        boxes: number;
        floors: number;
        longCarry: boolean;
        insurance: boolean;
      };
    }
  >("/create-checkout-session", "POST", {
    onSuccess: async (data) => {
      if (data && data.id && (window as Window & { Stripe?: unknown }).Stripe) {
        const stripe = (
          window as unknown as {
            Stripe: {
              redirectToCheckout: (options: {
                sessionId: string;
              }) => Promise<void>;
            };
          }
        ).Stripe;
        await stripe.redirectToCheckout({ sessionId: data.id });
        return;
      }
      if (data && data.url) {
        window.location.href = data.url;
        return;
      }
      toast.error(
        "Failed to start checkout: " + (data?.error || "Unknown error"),
      );
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            "Failed to start checkout"
          : error.message || "Failed to start checkout";
      toast.error(errorMessage);
    },
  });

  const handleCheckout = async () => {
    if (!selectedListing) return toast.error("Select a listing first");
    if (!pickup) return toast.error("Enter a pickup address");
    if (!date) return toast.error("Choose a date");
    checkoutMutation.mutate({
      listingId: selectedListing.id,
      title: `Transport for ${selectedListing.title}`,
      location_text: pickup.text,
      duration: 1,
      cycle: "oneoff",
      amount_cents: Math.max(100, Math.round(total * 100)),
      transport_meta: {
        pickup: pickup.text,
        pickup_lat: pickup.latitude,
        pickup_lng: pickup.longitude,
        date: date.toISOString().slice(0, 10),
        window: windowSlot,
        distance_km: Math.round(distance * 10) / 10,
        helpers,
        boxes,
        floors,
        longCarry: longCarry > 0,
        insurance,
      },
    });
  };

  return (
    <div className="container py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 overflow-x-hidden">
      <div className="lg:col-span-2 space-y-4 sm:space-y-6 overflow-hidden">
        <div className="rounded-md border p-3 sm:p-4 overflow-hidden">
          <h2 className="font-semibold text-sm sm:text-base mb-2 sm:mb-3">
            Listing selection
          </h2>
          {selectedListing ? (
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
              <SecureImage
                src={selectedListing.image}
                alt="listing"
                className="h-20 w-full sm:h-16 sm:w-24 rounded object-cover flex-shrink-0"
              />
              <div className="flex-1 min-w-0 overflow-hidden">
                <div className="font-medium text-sm sm:text-base truncate">
                  {selectedListing.title}
                </div>
                <div className="text-[10px] sm:text-xs text-muted-foreground truncate">
                  {selectedListing.subtitle}
                </div>
                {selectedListing.address ? (
                  <div className="text-[10px] sm:text-xs text-muted-foreground truncate">
                    {selectedListing.address}
                  </div>
                ) : null}
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <Badge className="text-xs">
                    {formatCurrency(selectedListing.pricePerDay * 30)} / month
                  </Badge>
                  {pickup ? (
                    <Badge variant="outline" className="text-xs">
                      {Math.round(distance * 10) / 10} km
                    </Badge>
                  ) : null}
                </div>
              </div>
              <Button
                variant="outline"
                onClick={() => navigate("/browse")}
                className="text-xs sm:text-sm shrink-0 w-full sm:w-auto"
              >
                Change
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Label htmlFor="listing">Choose listing:</Label>
              <select
                id="listing"
                value={manualListingId}
                onChange={(e) => {
                  const id = e.target.value;
                  setManualListingId(id);
                  const found = listings.find((l) => l.id === id) || null;
                  setSelectedListing(found);
                }}
                className="h-9 rounded border px-2"
              >
                {listings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="rounded-md border p-3 sm:p-4 overflow-hidden">
          <h2 className="font-semibold text-sm sm:text-base mb-2 sm:mb-3">
            Pickup address
          </h2>
          <div className="relative overflow-hidden">
            <Input
              placeholder="Pickup from"
              value={pickupSearch}
              onChange={(e) => {
                setPickupSearch(e.target.value);
                setShowSuggestions(true);
              }}
            />
            {showSuggestions && suggestions && suggestions.length ? (
              <div className="absolute z-50 mt-1 w-full rounded-md border bg-card shadow-lg max-h-64 overflow-auto">
                {suggestions.map((s: GeocodeSuggestion, i: number) => (
                  <button
                    key={i}
                    className="block w-full text-left px-3 py-2 hover:bg-accent"
                    onClick={() => onSelectSuggestion(s)}
                  >
                    {s.place_name || s.text}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div
            ref={containerRef}
            className="mt-3 h-64 w-full rounded-md border"
          />
        </div>

        <div className="rounded-md border p-3 sm:p-4 overflow-hidden">
          <h2 className="font-semibold text-sm sm:text-base mb-2 sm:mb-3">
            Date & time
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 overflow-hidden">
            <Calendar
              mode="single"
              selected={date}
              onSelect={setDate}
              disabled={disabledDays}
              weekStartsOn={1}
              className="rounded-md border bg-card shadow-sm mx-auto"
            />
            <div className="space-y-2">
              <Label>Time window</Label>
              <RadioGroup
                value={windowSlot}
                onValueChange={setWindowSlot}
                className="grid grid-cols-2 gap-2"
              >
                {(["08-12", "12-16", "16-20"] as const).map((w) => (
                  <label
                    key={w}
                    className={`flex items-center justify-between rounded-md border p-3 ${windowSlot === w ? "border-primary" : ""}`}
                  >
                    <div>{w}</div>
                    <RadioGroupItem value={w} />
                  </label>
                ))}
              </RadioGroup>
              <div className="text-xs text-muted-foreground">
                Capacity left is shown during final confirmation.
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-md border p-3 sm:p-4 overflow-hidden">
          <h2 className="font-semibold text-sm sm:text-base mb-2 sm:mb-3">
            Add-ons
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 overflow-hidden">
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <div className="font-medium">Packing helpers</div>
                <div className="text-xs text-muted-foreground">
                  0/1/2 helpers
                </div>
              </div>
              <select
                className="h-9 rounded border px-2"
                value={helpers}
                onChange={(e) => setHelpers(Number(e.target.value))}
              >
                <option value={0}>0</option>
                <option value={1}>1</option>
                <option value={2}>2</option>
              </select>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <div className="font-medium">Box rental</div>
                <div className="text-xs text-muted-foreground">Per unit</div>
              </div>
              <input
                type="number"
                className="h-9 w-24 rounded border px-2"
                value={boxes}
                onChange={(e) => setBoxes(Math.max(0, Number(e.target.value)))}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <div className="font-medium">Stairs</div>
                <div className="text-xs text-muted-foreground">
                  Floors to carry
                </div>
              </div>
              <input
                type="number"
                className="h-9 w-24 rounded border px-2"
                value={floors}
                onChange={(e) => setFloors(Math.max(0, Number(e.target.value)))}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <div className="font-medium">Long carry</div>
                <div className="text-xs text-muted-foreground">
                  Meters from truck
                </div>
              </div>
              <input
                type="number"
                className="h-9 w-24 rounded border px-2"
                value={longCarry}
                onChange={(e) =>
                  setLongCarry(Math.max(0, Number(e.target.value)))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3 md:col-span-2">
              <div>
                <div className="font-medium">Insurance</div>
                <div className="text-xs text-muted-foreground">
                  10% of monthly price
                </div>
              </div>
              <Switch
                checked={insurance}
                onCheckedChange={(v) => setInsurance(Boolean(v))}
              />
            </div>
          </div>
        </div>
      </div>

      <aside className="lg:col-span-1 overflow-hidden">
        <div className="sticky top-20 rounded-md border p-3 sm:p-4 space-y-2 sm:space-y-3 overflow-hidden">
          <h3 className="font-semibold text-sm sm:text-base">Quote</h3>
          <div className="text-xs sm:text-sm text-muted-foreground">
            Distance: {Math.round(distance * 10) / 10} km
          </div>
          <div className="text-sm">
            Base + distance: {formatCurrency(baseFee + distance * perKm)}
          </div>
          <div className="text-sm">
            Add-ons:{" "}
            {formatCurrency(
              helpers * helperPerBlock +
                floors * perFloor +
                Math.ceil(longCarry / 10) * per10mCarry +
                boxes * boxUnit +
                (insurance
                  ? Math.round(
                      (selectedListing
                        ? selectedListing.pricePerDay * 30 * 0.1
                        : 0) * 10,
                    ) / 10
                  : 0),
            )}
          </div>
          {peakSurchargeRate > 0 ? (
            <div className="text-sm">
              Peak surcharge: {Math.round(peakSurchargeRate * 100)}%
            </div>
          ) : null}
          <div className="flex justify-between pt-2 border-t">
            <span>Subtotal</span>
            <span className="font-medium">{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>VAT</span>
            <span className="font-medium">{formatCurrency(vat)}</span>
          </div>
          <div className="flex justify-between text-lg">
            <span>Total</span>
            <span className="font-semibold">{formatCurrency(total)}</span>
          </div>
          <Button
            className="w-full text-xs sm:text-sm"
            onClick={handleCheckout}
            disabled={!selectedListing || !pickup || !date}
          >
            Add transport & continue
          </Button>
          <div className="text-xs text-muted-foreground">
            By continuing you accept our transport T&Cs. Free reschedule up to
            24h before pickup. Cancelation fees may apply.
          </div>
        </div>
      </aside>

      {/* Non-closable modal informing about limited availability */}
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden"
      >
        <div className="fixed inset-0 bg-black/80" />
        <div className="relative z-50 max-w-lg w-full bg-background rounded-lg p-4 sm:p-6 shadow-lg mx-4 overflow-hidden">
          <h2 className="text-base sm:text-lg font-semibold">
            BoxBox Transport isn&apos;t available here (yet)
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-2">
            For now, Transport operates only in Estonia{" "}
            <span aria-hidden>🇪🇪</span>, Finland <span aria-hidden>🇫🇮</span>,
            and Sweden <span aria-hidden>🇸🇪</span>. You can still browse
            listings or get notified when we launch in your area.
          </p>

          <div className="pt-4">
            <Label htmlFor="notify-email" className="text-xs sm:text-sm">
              Email
            </Label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-2">
              <Input
                id="notify-email"
                ref={notifyInputRef}
                placeholder="you@domain.com"
                value={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.value)}
                className="text-xs sm:text-sm"
              />
              <Button
                onClick={handleNotify}
                disabled={notifyLoading}
                className="text-xs sm:text-sm shrink-0"
              >
                {notifyLoading ? "Sending..." : "Notify me"}
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <Button
              variant="outline"
              onClick={() => navigate("/browse")}
              className="text-xs sm:text-sm w-full sm:w-auto"
            >
              Browse listings
            </Button>
            <div className="text-[10px] sm:text-xs text-muted-foreground">
              We will only contact you about Transport availability.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
