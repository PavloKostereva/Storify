import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { formatCurrency } from "@/lib/currency";
import SecureImage from "@/components/ui/SecureImage";
import SegmentedToggle from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { ListingCardSkeletonList } from "@/components/ui/ListingCardSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import type { Listing } from "@/stores/useListingsStore";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { useTheme } from "@/context/ThemeContext";
import { Badge } from "@/components/ui/badge";
import type maplibregl from "maplibre-gl";

interface MapSectionProps {
  mapContainerRef: React.RefObject<HTMLDivElement>;
  mapRef: React.RefObject<maplibregl.Map | null>;
  finalListings: Listing[];
  nearestListings: Listing[];
  markersComputed: number;
  mapError: string | null;
  mapLoading: boolean;
  mapProgress: number;
  sortedListings: Listing[];
  categoryToggleValue: "both" | "self-storage" | "private";
  autoUpdateOnMove: boolean;
  imageReloadKey?: number;
  onCategoryChange: (val: "both" | "self-storage" | "private") => void;
  onAutoUpdateChange: (value: boolean) => void;
  onListingClick: (listing: Listing) => void;
}

export function MapSection({
  mapContainerRef,
  mapRef,
  finalListings,
  nearestListings,
  markersComputed: _markersComputed,
  mapError,
  mapLoading,
  mapProgress,
  sortedListings,
  categoryToggleValue,
  autoUpdateOnMove,
  imageReloadKey = 0,
  onCategoryChange,
  onAutoUpdateChange,
  onListingClick,
}: MapSectionProps) {
  const { t } = useTranslation();
  const { actualTheme } = useTheme();
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Get button styles based on theme
  const getButtonStyles = useCallback((isDark: boolean) => {
    if (isDark) {
      return {
        background: "rgba(0, 0, 0, 0.8)",
        color: "white",
        border: "1px solid rgba(255, 255, 255, 0.2)",
        hoverBackground: "rgba(0, 0, 0, 0.95)",
        normalBackground: "rgba(0, 0, 0, 0.8)",
      };
    } else {
      return {
        background: "white",
        color: "#333",
        border: "1px solid rgba(0, 0, 0, 0.1)",
        hoverBackground: "rgba(0, 0, 0, 0.05)",
        normalBackground: "white",
      };
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!mapContainerRef.current) return;

    if (!isFullscreen) {
      // Enter fullscreen
      interface ElementWithFullscreen extends HTMLElement {
        webkitRequestFullscreen?: () => void;
        msRequestFullscreen?: () => void;
      }
      const enterFullscreen = () => {
        if (mapContainerRef.current?.requestFullscreen) {
          mapContainerRef.current.requestFullscreen();
        } else {
          const el = mapContainerRef.current as ElementWithFullscreen;
          if (el?.webkitRequestFullscreen) {
            el.webkitRequestFullscreen();
          } else if (el?.msRequestFullscreen) {
            el.msRequestFullscreen();
          }
        }
      };

      enterFullscreen();
    } else {
      // Exit fullscreen
      interface DocumentWithFullscreen extends Document {
        webkitExitFullscreen?: () => void;
        msExitFullscreen?: () => void;
        webkitFullscreenElement?: Element | null;
        msFullscreenElement?: Element | null;
      }
      if (document.exitFullscreen) {
        document.exitFullscreen();
      } else {
        const doc = document as DocumentWithFullscreen;
        if (doc.webkitExitFullscreen) {
          doc.webkitExitFullscreen();
        } else if (doc.msExitFullscreen) {
          doc.msExitFullscreen();
        }
      }
    }
  }, [mapContainerRef, isFullscreen]);

  // Refs to store button elements
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const fullscreenBtnRef = useRef<HTMLButtonElement | null>(null);

  // Create fullscreen controls that persist in fullscreen mode
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const mapContainer = mapContainerRef.current;
    const isDark = actualTheme === "dark";
    const buttonStyles = getButtonStyles(isDark);

    // Function to check if any modal is open
    const isModalOpen = () => {
      return (
        document.querySelector("[data-radix-portal]") !== null ||
        document.querySelector('[role="dialog"]') !== null ||
        document.querySelector(".fixed.inset-0.z-50") !== null
      );
    };

    // Function to update controls visibility
    const updateControlsVisibility = () => {
      if (controlsRef.current) {
        const modalOpen = isModalOpen();
        controlsRef.current.style.display = modalOpen ? "none" : "flex";
      }
    };

    // Create controls only once
    if (!controlsRef.current) {
      // Create controls container
      const controlsContainer = document.createElement("div");
      controlsContainer.id = "map-fullscreen-controls";
      controlsContainer.style.cssText = `
        position: absolute;
        bottom: 16px;
        right: 16px;
        z-index: 1000;
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: auto;
      `;

      // Create fullscreen button
      const fullscreenBtn = document.createElement("button");
      fullscreenBtn.style.cssText = `
        width: 32px;
        height: 32px;
        border-radius: 50%;
        border: ${buttonStyles.border};
        background: ${buttonStyles.background};
        color: ${buttonStyles.color};
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.2s;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
      `;
      fullscreenBtn.onclick = toggleFullscreen;

      // Create zoom controls container
      const zoomControlsContainer = document.createElement("div");
      zoomControlsContainer.style.cssText = `
        width: 32px;
        border-radius: 6px;
        border: ${buttonStyles.border};
        background: ${buttonStyles.background};
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        overflow: hidden;
      `;

      // Create zoom in button
      const zoomInBtn = document.createElement("button");
      zoomInBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
      zoomInBtn.style.cssText = `
        width: 100%;
        height: 32px;
        border: none;
        background: ${buttonStyles.background};
        color: ${buttonStyles.color};
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.2s;
        border-bottom: 1px solid ${isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)"};
      `;
      zoomInBtn.onclick = () => {
        if (mapRef.current) {
          mapRef.current.zoomIn();
        }
      };

      // Create zoom out button
      const zoomOutBtn = document.createElement("button");
      zoomOutBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/></svg>';
      zoomOutBtn.style.cssText = `
        width: 100%;
        height: 32px;
        border: none;
        background: ${buttonStyles.background};
        color: ${buttonStyles.color};
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.2s;
      `;
      zoomOutBtn.onclick = () => {
        if (mapRef.current) {
          mapRef.current.zoomOut();
        }
      };

      // Add buttons to zoom container
      zoomControlsContainer.appendChild(zoomInBtn);
      zoomControlsContainer.appendChild(zoomOutBtn);

      // Add hover effects
      fullscreenBtn.onmouseenter = () => {
        fullscreenBtn.style.background = buttonStyles.hoverBackground;
        fullscreenBtn.style.transform = "scale(1.05)";
      };
      fullscreenBtn.onmouseleave = () => {
        fullscreenBtn.style.background = buttonStyles.normalBackground;
        fullscreenBtn.style.transform = "scale(1)";
      };

      zoomInBtn.onmouseenter = () => {
        zoomInBtn.style.background = buttonStyles.hoverBackground;
      };
      zoomInBtn.onmouseleave = () => {
        zoomInBtn.style.background = buttonStyles.normalBackground;
      };

      zoomOutBtn.onmouseenter = () => {
        zoomOutBtn.style.background = buttonStyles.hoverBackground;
      };
      zoomOutBtn.onmouseleave = () => {
        zoomOutBtn.style.background = buttonStyles.normalBackground;
      };

      // Append buttons to controls container
      controlsContainer.appendChild(fullscreenBtn);
      controlsContainer.appendChild(zoomControlsContainer);

      // Add controls to map container
      mapContainer.appendChild(controlsContainer);

      // Store references
      controlsRef.current = controlsContainer;
      fullscreenBtnRef.current = fullscreenBtn;
    }

    // Update fullscreen button icon when state changes
    if (fullscreenBtnRef.current) {
      fullscreenBtnRef.current.innerHTML = isFullscreen
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
    }

    // Set up observer to watch for modal changes
    const observer = new MutationObserver(() => {
      updateControlsVisibility();
    });

    // Start observing
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "class"],
    });

    // Initial visibility check
    updateControlsVisibility();

    return () => {
      observer.disconnect();
      if (controlsRef.current) {
        controlsRef.current.remove();
        controlsRef.current = null;
        fullscreenBtnRef.current = null;
      }
    };
  }, [mapContainerRef, mapRef, toggleFullscreen, isFullscreen, actualTheme]);

  // Handle fullscreen change events
  interface DocumentWithFullscreen extends Document {
    webkitFullscreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  }
  const handleFullscreenChange = useCallback(() => {
    const doc = document as DocumentWithFullscreen;
    const isCurrentlyFullscreen = !!(
      document.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.msFullscreenElement
    );
    setIsFullscreen(isCurrentlyFullscreen);

    // Resize map when fullscreen state changes
    if (mapRef.current) {
      setTimeout(() => {
        try {
          mapRef.current.resize();
        } catch (e) {
          console.warn("Failed to resize map:", e);
        }
      }, 100);
    }
  }, [mapRef]);

  useEffect(() => {
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("msfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange,
      );
      document.removeEventListener(
        "msfullscreenchange",
        handleFullscreenChange,
      );
    };
  }, [handleFullscreenChange]);

  return (
    <section className="container py-4 sm:py-6 md:py-8">
      <div className="grid gap-6 md:grid-cols-[1.5fr_minmax(280px,0.8fr)] items-start md:items-stretch">
        {/* Map Container */}
        <div className="relative rounded-xl border bg-card p-0 overflow-hidden flex flex-col">
          <div className="relative w-full min-h-[clamp(220px,45svh,420px)] sm:min-h-[clamp(260px,52svh,520px)] md:min-h-[520px]">
            <div className="absolute inset-0 h-full w-full">
              <div
                ref={mapContainerRef}
                className="absolute inset-0 h-full w-full rounded-lg"
                style={
                  {
                    // Hide Mapbox attribution
                    "--mapbox-attribution-display": "none",
                  } as React.CSSProperties
                }
              />

              {/* Map Error */}
              {mapError ? (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 p-4">
                  <div className="max-w-md rounded-md border bg-card p-4 text-center">
                    <h3 className="mb-2 text-lg font-semibold">
                      Map unavailable
                    </h3>
                    <p className="text-sm text-muted-foreground">{mapError}</p>
                  </div>
                </div>
              ) : null}

              {/* Map Loading */}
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
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <aside className="rounded-xl border bg-card p-2 sm:p-3 overflow-hidden">
          <div className="mb-3 space-y-3">
            {/* Category Filter Buttons */}
            {mapLoading ? (
              <div className="flex gap-2">
                <Skeleton className="h-8 w-20 rounded-full" />
                <Skeleton className="h-8 w-16 rounded-full" />
                <Skeleton className="h-8 w-12 rounded-full" />
              </div>
            ) : (
              <div className="w-full">
                <SegmentedToggle
                  value={categoryToggleValue}
                  onChange={onCategoryChange}
                />
              </div>
            )}

            {/* Auto-update Toggle */}
            {mapLoading ? (
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-5 w-9 rounded-full" />
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 p-2 rounded-md bg-muted/30 border border-border/50">
                <label className="text-xs sm:text-sm text-muted-foreground whitespace-nowrap font-medium">
                  {t("common.autoUpdate")}
                </label>
                <Switch
                  checked={autoUpdateOnMove}
                  onCheckedChange={onAutoUpdateChange}
                />
              </div>
            )}
          </div>
          <div className="space-y-3">
            {sortedListings.length === 0 || mapLoading ? (
              <ListingCardSkeletonList count={4} />
            ) : (
              sortedListings.slice(0, 4).map((l) => {
                const isNearby = nearestListings.some((n) => n.id === l.id);

                return (
                  <button
                    key={l.id}
                    onClick={() => onListingClick(l)}
                    className={
                      "fade-up group flex w-full items-center gap-2 sm:gap-3 rounded-lg border p-2 text-left transition hover:bg-accent/40 relative " +
                      (isNearby ? "ring-2 ring-primary/30" : "")
                    }
                  >
                    <div className="relative flex-shrink-0">
                      <div className="absolute -top-1 -left-1 z-10">
                        <div className="rounded-full bg-background/90 backdrop-blur-sm p-0.5 shadow-md">
                          <FavoriteButton listing={l} size="xs" />
                        </div>
                      </div>
                      <SecureImage
                        key={`${l.id}-${imageReloadKey}`}
                        src={l.image}
                        alt=""
                        className="h-12 w-16 sm:h-14 sm:w-20 rounded-md object-cover"
                        forceReload={imageReloadKey > 0}
                      />
                      {l.status && l.status !== "approved" && (
                        <div className="absolute top-1 right-[-300px] z-10 md:right-[-500px]">
                          <Badge
                            variant={
                              l.status === "rejected"
                                ? "destructive"
                                : "outline"
                            }
                            className={
                              l.status === "pending"
                                ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800 text-[10px] sm:text-xs"
                                : "text-[10px] sm:text-xs"
                            }
                          >
                            {l.status === "rejected" ? "Rejected" : "Pending"}
                          </Badge>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <p className="truncate text-xs sm:text-sm font-medium leading-tight">
                          {l.title}
                        </p>
                        {isNearby ? (
                          <span className="inline-block rounded-full bg-primary/10 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-xs font-medium shrink-0">
                            {t("common.nearby")}
                          </span>
                        ) : null}
                        {finalListings.filter(
                          (x) =>
                            x.id !== l.id &&
                            x.title.trim().toLowerCase() ===
                              l.title.trim().toLowerCase(),
                        ).length ? (
                          <span className="inline-block rounded-full bg-secondary/10 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-xs font-medium shrink-0">
                            {
                              finalListings.filter(
                                (x) =>
                                  x.id !== l.id &&
                                  x.title.trim().toLowerCase() ===
                                    l.title.trim().toLowerCase(),
                              ).length
                            }{" "}
                            {t("common.more")}
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-[10px] sm:text-xs text-muted-foreground">
                        {l.subtitle}
                      </p>
                      <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
                        {l.rating.toFixed(1)} ★ ({l.reviews})
                      </p>
                    </div>
                    <div className="text-right text-[10px] sm:text-xs flex-shrink-0">
                      <div className="font-semibold whitespace-nowrap">
                        {formatCurrency(l.pricePerDay * 30)}/m²
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
