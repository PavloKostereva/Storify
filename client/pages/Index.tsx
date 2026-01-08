import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListings, type Listing } from "@/stores/useListingsStore";
import { CheckoutDialog } from "@/components/checkout/CheckoutDialog";
import { MapSection } from "@/components/map/MapSection";
import { ListingsTable } from "@/components/browse/ListingsTable";
import { SearchSection } from "@/components/SearchSection";
import { FiltersSection } from "@/components/FiltersSection";
import { useMapInitialization } from "@/hooks/useMapInitialization";
import { useImageReload } from "@/hooks/useImageReload";
import { useSearchSuggestions } from "@/hooks/useSearchSuggestions";
import { distanceKm } from "@/lib/geography";
import { getZoomLevelForPlaceType } from "@/lib/geocode";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";

export default function Index() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const {
    listings,
    loading,
    error,
    currentPage,
    totalPages,
    hasMore,
    loadPage,
    nextPage,
    prevPage,
    refreshListings,
  } = useListings();
  const visibleListings = listings;

  const [selected, setSelected] = useState<Listing | null>(null);
  const [nearestListings, setNearestListings] = useState<Listing[]>([]);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const [searchLocation, setSearchLocation] = useState<{
    lat: number;
    lng: number;
    radius: number;
    bbox?: number[];
  } | null>(null);
  const listingsSectionRef = useRef<HTMLDivElement>(null);

  // Filter states
  const [showPrivate, setShowPrivate] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem("show_private");
      return raw ? JSON.parse(raw) : true;
    } catch {
      return true;
    }
  });

  const [showSelfStorage, setShowSelfStorage] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem("show_self_storage");
      return raw ? JSON.parse(raw) : true;
    } catch {
      return true;
    }
  });

  const [autoUpdateOnMove, setAutoUpdateOnMove] = useState<boolean>(() => {
    try {
      return JSON.parse(localStorage.getItem("auto_update_nearest") || "true");
    } catch {
      return true;
    }
  });

  const [unitsNearMe, setUnitsNearMe] = useState(false);
  const [priceSort, setPriceSort] = useState<"asc" | "desc" | "none">("none");
  const [sizeFilter, setSizeFilter] = useState<string>("all");
  const [labelFilter, setLabelFilter] = useState<string>("all");
  const [categoryTab, setCategoryTab] = useState<
    "all" | "self-storage" | "private"
  >("all");

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("show_private", JSON.stringify(showPrivate));
    } catch {}
  }, [showPrivate]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "show_self_storage",
        JSON.stringify(showSelfStorage),
      );
    } catch {}
  }, [showSelfStorage]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "auto_update_nearest",
        JSON.stringify(autoUpdateOnMove),
      );
    } catch {}
  }, [autoUpdateOnMove]);

  // Category toggle value
  const categoryToggleValue = useMemo(() => {
    if (showSelfStorage && showPrivate) return "both" as const;
    if (showSelfStorage) return "self-storage" as const;
    if (showPrivate) return "private" as const;
    return "both" as const;
  }, [showSelfStorage, showPrivate]);

  // Filter listings by category
  const filteredListings = useMemo(() => {
    return visibleListings.filter((l) => {
      const cat = l.category || "self-storage";
      if (cat === "private") return showPrivate;
      return showSelfStorage;
    });
  }, [visibleListings, showPrivate, showSelfStorage]);

  // Update category tab when filters change
  useEffect(() => {
    if (showSelfStorage && showPrivate) {
      setCategoryTab("all");
    } else if (showSelfStorage) {
      setCategoryTab("self-storage");
    } else if (showPrivate) {
      setCategoryTab("private");
    }
  }, [showSelfStorage, showPrivate]);

  // Final listings after category filtering
  const finalListings = useMemo(() => {
    if (categoryTab === "all") return filteredListings;
    return filteredListings.filter(
      (l) => (l.category || "self-storage") === categoryTab,
    );
  }, [filteredListings, categoryTab]);

  // Sort and filter listings
  const sortedListings = useMemo(() => {
    let result = finalListings;

    // Location/Search filter - filter by bbox or radius from search
    if (searchLocation) {
      result = result.filter((l) => {
        const lat = l.latitude;
        const lng = l.longitude;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;

        // If bbox available (for countries/regions), check if point is within bbox
        if (searchLocation.bbox && searchLocation.bbox.length === 4) {
          const [west, south, east, north] = searchLocation.bbox;
          return lng >= west && lng <= east && lat >= south && lat <= north;
        }

        // Otherwise use radius-based filtering
        const distance = distanceKm(
          searchLocation.lat,
          searchLocation.lng,
          lat as number,
          lng as number,
        );
        return distance <= searchLocation.radius;
      });
    }

    // Size filter
    if (sizeFilter !== "all") {
      result = result.filter((l) => {
        const sqm = l.sqm || 0;
        if (sizeFilter === "s") return sqm > 0 && sqm < 10;
        if (sizeFilter === "m") return sqm >= 10 && sqm < 20;
        if (sizeFilter === "l") return sqm >= 20;
        return true;
      });
    }

    // Label filter
    if (labelFilter !== "all") {
      result = result.filter((l) => {
        if (labelFilter === "new") {
          return l.badge && l.badge.toLowerCase().includes("new");
        }
        return l.badge === labelFilter;
      });
    }

    // Sort by nearest listings
    if (nearestListings && nearestListings.length > 0) {
      const nearestIds = new Set(nearestListings.map((n) => n.id));
      const nearest = result.filter((l) => nearestIds.has(l.id));
      const others = result.filter((l) => !nearestIds.has(l.id));
      result = [...nearest, ...others];
    }

    // Price sort
    if (priceSort === "asc") {
      result = [...result].sort((a, b) => a.pricePerDay - b.pricePerDay);
    } else if (priceSort === "desc") {
      result = [...result].sort((a, b) => b.pricePerDay - a.pricePerDay);
    }

    return result;
  }, [
    finalListings,
    nearestListings,
    priceSort,
    sizeFilter,
    labelFilter,
    searchLocation,
  ]);

  // Clear all filters
  const clearAllFilters = useCallback(() => {
    setUnitsNearMe(false);
    setPriceSort("none");
    setSizeFilter("all");
    setLabelFilter("all");
    setSearchLocation(null);
  }, []);

  // Handle category change
  const handleCategoryChange = useCallback(
    (val: "both" | "self-storage" | "private") => {
      setShowSelfStorage(val !== "private");
      setShowPrivate(val !== "self-storage");

      // Update categoryTab to match the selection
      if (val === "both") {
        setCategoryTab("all");
      } else if (val === "self-storage") {
        setCategoryTab("self-storage");
      } else if (val === "private") {
        setCategoryTab("private");
      }

      try {
        localStorage.setItem(
          "show_self_storage",
          JSON.stringify(val !== "private"),
        );
        localStorage.setItem(
          "show_private",
          JSON.stringify(val !== "self-storage"),
        );
      } catch {}
    },
    [],
  );

  // Handle category tab change
  const handleCategoryTabChange = useCallback(
    (tab: "all" | "self-storage" | "private") => {
      setCategoryTab(tab);

      // Update upper filters to match the selection
      if (tab === "all") {
        setShowSelfStorage(true);
        setShowPrivate(true);
      } else if (tab === "self-storage") {
        setShowSelfStorage(true);
        setShowPrivate(false);
      } else if (tab === "private") {
        setShowSelfStorage(false);
        setShowPrivate(true);
      }
    },
    [],
  );

  const startCheckout = useCallback(
    (l: Listing) => {
      // Check if user is trying to book their own listing
      if (auth?.user?.email && l.ownerEmail) {
        const userEmail = auth.user.email.toLowerCase().trim();
        const ownerEmail = l.ownerEmail.toLowerCase().trim();
        if (userEmail === ownerEmail) {
          toast.error(
            "You cannot book your own listing. Please choose a different storage.",
          );
          return;
        }
      }

      // Close all map popups before opening checkout dialog
      try {
        const mapElement = document.querySelector(".mapboxgl-map");
        if (mapElement) {
          const popups = mapElement.querySelectorAll(".mapboxgl-popup");
          popups.forEach((popup) => {
            try {
              popup.remove();
            } catch (e) {
              console.warn("Failed to remove popup:", e);
            }
          });
        }
      } catch (e) {
        console.warn("Failed to close map popups:", e);
      }

      setSelected(l);
      setOpen(true);

      // Update nearest listings when clicking on a marker
      if (l.latitude && l.longitude) {
        const candidates = sortedListings
          .filter(
            (item) =>
              item.latitude !== undefined &&
              item.longitude !== undefined &&
              Number.isFinite(item.latitude) &&
              Number.isFinite(item.longitude),
          )
          .map((item) => ({
            l: item,
            d: distanceKm(
              l.latitude as number,
              l.longitude as number,
              item.latitude as number,
              item.longitude as number,
            ),
          }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 6)
          .map((x) => x.l);

        setNearestListings(candidates);
      }
    },
    [auth?.user?.email, sortedListings],
  );

  // Initialize map
  const {
    mapContainerRef,
    mapRef,
    mapboxRef,
    userMarkerRef,
    mapReady,
    mapError,
    mapLoading,
    mapProgress,
    markerCount: _markerCount,
    disposingRef: _disposingRef,
  } = useMapInitialization({
    finalListings: sortedListings,
    visibleListings,
    sortedListings,
    onListingClick: startCheckout,
    onNearestListingsChange: setNearestListings,
  });

  // Find nearby listings using geolocation
  const [findingNearby, setFindingNearby] = useState(false);

  const findNearby = async () => {
    if (findingNearby) return;
    setFindingNearby(true);

    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser.", {
        id: "geolocation-unsupported",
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
            id: "location-denied",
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
              "circle-radius": {
                stops: [
                  [0, 0],
                  [10, 2000],
                  [15, 5000],
                  [20, 10000],
                ],
                base: 2,
              },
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
      const allListings = sortedListings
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
            { id: "no-units-50km" },
          );
        }
      }

      setNearestListings(candidates);

      if (candidates.length === 0) {
        toast.warning(
          "No storage units found. Try searching for a specific city.",
          { id: "no-units-found" },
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
            if (c.latitude && c.longitude) {
              bounds.extend([c.longitude as number, c.latitude as number]);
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
        { id: "nearby-listings-success" },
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
            id: "location-error-1",
          },
        );
      } else if (error.code === 2) {
        toast.error(
          "GPS cannot determine your location. Try:\n• Enable GPS/Location Services on your device\n• Move to an area with better signal\n• Or search for your city manually",
          {
            id: "location-error-2",
            duration: 8000,
          },
        );
      } else if (error.code === 3) {
        toast.error("Location request timed out. Please try again.", {
          id: "location-error-3",
          duration: 7000,
        });
      } else {
        toast.error("Failed to find nearby listings. Please try again.", {
          id: "location-error-unknown",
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

  // Update nearest listings when map moves (only if auto-update is enabled)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !autoUpdateOnMove) {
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

          const candidates = sortedListings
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
            .slice(0, 6);

          const nearestListings = candidates.map((x) => x.l);
          setNearestListings(nearestListings);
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
  }, [sortedListings, mapReady, autoUpdateOnMove, mapRef]);

  // Update nearest listings when data changes and map exists (only if auto-update is enabled)
  useEffect(() => {
    try {
      const map = mapRef.current;
      if (!map || !mapReady || !autoUpdateOnMove) return;
      const c = map.getCenter();
      const lat0 = c.lat;
      const lng0 = c.lng;

      const candidates = sortedListings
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
      setNearestListings(candidates);
    } catch {}
  }, [sortedListings, mapReady, autoUpdateOnMove, mapRef]);

  // Initialize image reload
  const {
    imageReloadKey,
    isRefetching,
    showSkeleton: _showSkeleton,
  } = useImageReload({
    listingsLength: listings.length,
    loading,
    loadPage,
    refreshListings,
  });

  // Handle checkout redirect
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const ok = sp.get("checkout");
      const sid = sp.get("session_id");
      if (ok === "success" && sid) {
        const next = `/confirmation?session_id=${encodeURIComponent(sid)}`;
        window.history.replaceState(null, "", next);
        window.location.assign(next);
      }
    } catch {}
  }, []);

  // Computed values
  const availableCount = sortedListings.length;
  const rentedOutCount = Math.round(availableCount * 8);

  const getSimilarListings = (base: Listing | null) => {
    if (!base) return [] as Listing[];
    const titleKey = base.title.trim().toLowerCase();
    const matches = sortedListings.filter(
      (l) => l.id !== base.id && l.title.trim().toLowerCase() === titleKey,
    );
    if ((base.latitude || base.longitude) && matches.length) {
      return matches
        .filter((m) => m.latitude !== undefined && m.longitude !== undefined)
        .sort((a, b) => {
          if (!a.latitude || !a.longitude || !b.latitude || !b.longitude)
            return 0;
          return (
            Math.abs(a.latitude - base.latitude!) +
            Math.abs(a.longitude - base.longitude!) -
            Math.abs(b.latitude - base.latitude!) -
            Math.abs(b.longitude - base.longitude!)
          );
        });
    }
    return matches;
  };

  const PAGE_SIZE = 20;
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [sortedListings.length]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el) return;
    let obs: IntersectionObserver | null = null;
    try {
      obs = new IntersectionObserver(
        (entries) => {
          const e = entries[0];
          if (e && e.isIntersecting) {
            setVisibleCount((c) =>
              Math.min(c + PAGE_SIZE, sortedListings.length),
            );
          }
        },
        { root: null, rootMargin: "1000px 0px 1000px 0px", threshold: 0 },
      );
      obs.observe(el);
    } catch {}
    return () => {
      try {
        if (obs) {
          obs.disconnect();
        }
      } catch {}
    };
  }, [sortedListings.length]);

  const [viewMode, setViewMode] = useState<"list" | "grid">(() => {
    try {
      const raw = localStorage.getItem("view_mode");
      return raw === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("view_mode", viewMode);
    } catch {}
  }, [viewMode]);

  return (
    <div className="bg-background text-foreground overflow-x-hidden">
      {/* Top banner */}
      <section className="border-b bg-[radial-gradient(600px_200px_at_20%_-20%,rgba(59,130,246,0.25),transparent),radial-gradient(600px_200px_at_80%_-20%,rgba(99,102,241,0.25),transparent)] overflow-hidden">
        <div className="container py-6 sm:py-8 md:py-10">
          <div className="grid gap-4 sm:gap-6 md:grid-cols-[1fr_auto] md:items-center w-full">
            <div className="w-full min-w-0 max-w-full">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground md:text-3xl">
                {t("home.title")}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("home.subtitle")}
              </p>
              <div className="mt-4 rounded-xl border bg-card/60 p-3 sm:p-4 shadow-xl backdrop-blur w-full overflow-hidden">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3 w-full min-w-0">
                  <div className="w-full lg:flex-1 lg:min-w-0">
                    <SearchSection
                      finalListings={filteredListings}
                      onSearchResult={(listings, center) => {
                        // Handle reset case (when search is cleared)
                        if (listings.length === 0 && !center) {
                          setNearestListings([]);
                          setSearchLocation(null);
                          // Reset map view to show all listings
                          if (mapRef.current && filteredListings.length > 0) {
                            const map = mapRef.current;
                            const withCoords = filteredListings.filter(
                              (l) =>
                                l.latitude !== undefined &&
                                l.longitude !== undefined &&
                                Number.isFinite(l.latitude) &&
                                Number.isFinite(l.longitude),
                            );
                            if (withCoords.length > 0 && mapboxRef.current) {
                              const MapboxGL = mapboxRef.current;
                              const bounds = new MapboxGL.LngLatBounds();
                              withCoords.forEach((l) => {
                                bounds.extend([
                                  l.longitude as number,
                                  l.latitude as number,
                                ]);
                              });
                              map.fitBounds(bounds, {
                                padding: 40,
                                maxZoom: 12,
                                duration: 1000,
                              });
                            }
                          }
                          return;
                        }

                        if (listings.length > 0) {
                          setNearestListings(listings);
                        }

                        // Set location filter based on search
                        if (center) {
                          let radius = 50;
                          if (center.place_type) {
                            const type = center.place_type[0];
                            if (type === "country") radius = 2000;
                            else if (type === "region") radius = 500;
                            else if (type === "place" || type === "locality")
                              radius = 100;
                            else if (type === "address") radius = 20;
                          }

                          setSearchLocation({
                            lat: center.lat,
                            lng: center.lng,
                            radius,
                            bbox: center.bbox,
                          });
                        }

                        // Show scroll hint after search
                        setShowScrollHint(true);
                        setTimeout(() => setShowScrollHint(false), 10000);

                        if (center && mapRef.current) {
                          const map = mapRef.current;

                          // For countries and regions, use bbox to fit the entire area if available
                          if (
                            center.place_type &&
                            (center.place_type[0] === "country" ||
                              center.place_type[0] === "region") &&
                            center.bbox &&
                            center.bbox.length === 4
                          ) {
                            try {
                              const [west, south, east, north] = center.bbox;
                              const maxZoom =
                                center.place_type[0] === "country" ? 7 : 8;
                              map.fitBounds(
                                [
                                  [west, south],
                                  [east, north],
                                ],
                                {
                                  padding: {
                                    top: 40,
                                    bottom: 40,
                                    left: 40,
                                    right: 40,
                                  },
                                  maxZoom: maxZoom,
                                  duration: 1500,
                                },
                              );
                            } catch {
                              const zoom = getZoomLevelForPlaceType(
                                center.place_type,
                              );
                              map.easeTo({
                                center: [center.lng, center.lat],
                                zoom: zoom,
                                duration: 1500,
                              });
                            }
                          } else {
                            // For other place types, use zoom level
                            const zoom = getZoomLevelForPlaceType(
                              center.place_type,
                            );
                            map.easeTo({
                              center: [center.lng, center.lat],
                              zoom: zoom,
                              duration: 1500,
                            });
                          }
                        }
                      }}
                    />
                  </div>
                  <div className="w-full lg:w-auto lg:flex-shrink-0">
                    <FiltersSection
                      finalListings={sortedListings}
                      mapRef={mapRef}
                      mapboxRef={mapboxRef}
                      userMarkerRef={userMarkerRef}
                      onNearestListingsChange={setNearestListings}
                      unitsNearMe={unitsNearMe}
                      setUnitsNearMe={setUnitsNearMe}
                      priceSort={priceSort}
                      setPriceSort={setPriceSort}
                      sizeFilter={sizeFilter}
                      setSizeFilter={setSizeFilter}
                      labelFilter={labelFilter}
                      setLabelFilter={setLabelFilter}
                      clearAllFilters={clearAllFilters}
                      findNearby={findNearby}
                      clearLocationFilter={clearLocationFilter}
                      findingNearby={findingNearby}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="hidden md:block h-28 w-full rounded-xl bg-gradient-to-br from-blue-600/20 to-indigo-600/20 ring-1 ring-white/10" />
          </div>
        </div>
      </section>

      {/* Map + Sidebar */}
      <MapSection
        mapContainerRef={mapContainerRef}
        mapRef={mapRef}
        finalListings={sortedListings}
        nearestListings={nearestListings}
        markersComputed={
          sortedListings.filter(
            (l) =>
              l.latitude !== undefined &&
              l.longitude !== undefined &&
              Number.isFinite(l.latitude) &&
              Number.isFinite(l.longitude),
          ).length
        }
        mapError={mapError}
        mapLoading={mapLoading}
        mapProgress={mapProgress}
        sortedListings={sortedListings}
        categoryToggleValue={categoryToggleValue}
        autoUpdateOnMove={autoUpdateOnMove}
        imageReloadKey={imageReloadKey}
        onCategoryChange={handleCategoryChange}
        onAutoUpdateChange={useCallback(
          (value: boolean) => setAutoUpdateOnMove(value),
          [],
        )}
        onListingClick={startCheckout}
      />

      {/* Floating Scroll Hint - appears after search */}
      {showScrollHint && sortedListings.length > 0 && (
        <div className="fixed bottom-8 right-8 z-50 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <button
            onClick={() => {
              if (listingsSectionRef.current) {
                const yOffset = -100;
                const y =
                  listingsSectionRef.current.getBoundingClientRect().top +
                  window.pageYOffset +
                  yOffset;
                window.scrollTo({ top: y, behavior: "smooth" });
              }
              setShowScrollHint(false);
            }}
            className="group relative bg-primary hover:bg-primary/90 text-primary-foreground rounded-full p-4 shadow-2xl hover:shadow-xl transition-all duration-300 hover:scale-110"
            aria-label="Scroll to results"
          >
            <ChevronDown className="h-6 w-6 animate-bounce" />
            <span className="absolute -top-12 right-0 bg-popover text-popover-foreground px-3 py-1.5 rounded-lg text-sm font-medium shadow-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
              {availableCount}{" "}
              {t("common.available")?.toLowerCase() || "results"}
            </span>
          </button>
        </div>
      )}

      {/* Listings Table */}
      <section ref={listingsSectionRef}>
        <ListingsTable
          sortedListings={sortedListings}
          finalListings={sortedListings}
          nearestListings={nearestListings}
          visibleCount={visibleCount}
          availableCount={availableCount}
          rentedOutCount={rentedOutCount}
          categoryTab={categoryTab}
          viewMode={viewMode}
          loadMoreRef={loadMoreRef}
          imageReloadKey={imageReloadKey}
          loading={loading}
          onCategoryChange={handleCategoryTabChange}
          onViewModeChange={setViewMode}
          onLoadMore={useCallback(
            () =>
              setVisibleCount((c) =>
                Math.min(c + PAGE_SIZE, sortedListings.length),
              ),
            [sortedListings.length],
          )}
          onCheckout={startCheckout}
          priceSort={priceSort}
          setPriceSort={setPriceSort}
          sizeFilter={sizeFilter}
          setSizeFilter={setSizeFilter}
          labelFilter={labelFilter}
          setLabelFilter={setLabelFilter}
          clearAllFilters={clearAllFilters}
        />
      </section>

      {/* Loading indicator */}
      {loading && listings.length === 0 && (
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center gap-4">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span className="text-muted-foreground">Loading listings...</span>
          </div>
        </div>
      )}

      {/* Refetch indicator */}
      {isRefetching && (
        <div className="fixed top-4 right-4 z-50 bg-blue-500 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
          <span className="text-sm font-medium">Refreshing data...</span>
        </div>
      )}

      {/* Error recovery button */}
      {!loading && listings.length === 0 && (
        <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 bg-red-500 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2">
          <span className="text-sm font-medium">No data loaded</span>
          <button
            onClick={() => {
              refreshListings();
            }}
            className="bg-white text-red-500 px-2 py-1 rounded text-xs font-medium hover:bg-gray-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="container mx-auto px-4 py-4">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-center">
            <p className="text-destructive font-medium">
              Error loading data: {error}
            </p>
            <Button
              variant="outline"
              onClick={() => loadPage(1)}
              className="mt-2"
            >
              Retry
            </Button>
          </div>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center gap-4">
            <Button
              variant="outline"
              onClick={prevPage}
              disabled={currentPage === 1 || loading}
              className="flex items-center gap-2"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>

            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Page</span>
              <Select
                value={currentPage.toString()}
                onValueChange={(value) => loadPage(parseInt(value))}
                disabled={loading}
              >
                <SelectTrigger className="w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                    (page) => (
                      <SelectItem key={page} value={page.toString()}>
                        {page}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
              <span className="text-sm text-muted-foreground">
                of {totalPages}
              </span>
              {loading && (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              )}
            </div>

            <Button
              variant="outline"
              onClick={nextPage}
              disabled={!hasMore || loading}
              className="flex items-center gap-2"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Checkout Dialog */}
      {selected && (
        <CheckoutDialog
          open={open}
          onOpenChange={setOpen}
          listing={selected}
          similar={getSimilarListings(selected)}
        />
      )}
    </div>
  );
}
