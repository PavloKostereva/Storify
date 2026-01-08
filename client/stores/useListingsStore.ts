import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { toast } from "sonner";
import { seedListings as defaultSeed } from "@shared/seed-listings";
import api from "@/lib/axios";
import { getSupabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useApiMutation, useApiQuery } from "@/hooks/useApiQuery";
import { useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { generateUUID } from "@/lib/utils";

export type Listing = {
  id: string;
  title: string;
  subtitle: string;
  pricePerDay: number;
  image: string;
  photos?: string[];
  rating: number;
  reviews: number;
  badge?: string;
  sqm?: number;
  features?: string;
  description?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  category?: "private" | "self-storage";
  ownerEmail?: string;
  status?: "approved" | "pending" | "rejected";
};

const STORAGE_KEY = "pulse_market_listings_v1";

function load(): Listing[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    interface ImportMetaEnv {
      VITE_INCLUDE_SEED_LISTINGS?: string;
    }
    const includeSeed =
      (import.meta as unknown as { env?: ImportMetaEnv }).env
        ?.VITE_INCLUDE_SEED_LISTINGS === "1";
    if (!raw) return includeSeed ? defaultSeed : [];
    const parsed = JSON.parse(raw) as Listing[];

    const normalized = parsed.map((p) => {
      const latitude =
        p.latitude !== null && p.latitude !== undefined
          ? Number(p.latitude)
          : undefined;
      const longitude =
        p.longitude !== null && p.longitude !== undefined
          ? Number(p.longitude)
          : undefined;
      const pRecord = p as Record<string, unknown>;
      const category = (pRecord.category || pRecord.type || "self-storage") as
        | "private"
        | "self-storage";
      let pricePerDay = Number(pRecord.pricePerDay ?? pRecord.priceperday ?? 0);
      if (category === "self-storage" && pricePerDay > 0) {
        if (pricePerDay < 1) {
          pricePerDay = Math.round(pricePerDay * 30 * 100) / 100;
        } else if (pricePerDay * 30 < 20) {
          pricePerDay = Math.round(pricePerDay * 30 * 100) / 100;
        }
      }
      return { ...p, latitude, longitude, pricePerDay } as Listing;
    });
    return normalized.length ? normalized : includeSeed ? defaultSeed : [];
  } catch {
    interface ImportMetaEnv {
      VITE_INCLUDE_SEED_LISTINGS?: string;
    }
    return (import.meta as unknown as { env?: ImportMetaEnv }).env
      ?.VITE_INCLUDE_SEED_LISTINGS === "1"
      ? defaultSeed
      : [];
  }
}

function save(listings: Listing[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(listings));
  } catch {}
}

function normalizeForDb(obj: Record<string, unknown>) {
  const copy = { ...obj };
  if (copy.category !== undefined) {
    copy.type = copy.category;
    delete copy.category;
  }
  return copy;
}

// Deterministic seeded random so ratings/reviews are stable per listing id
function hash32(str: string) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededFloat(id: string, salt: string, min: number, max: number) {
  const h = hash32(id + "::" + salt);
  const frac = (h % 1000000) / 1000000;
  return min + frac * (max - min);
}

function seededInt(id: string, salt: string, min: number, max: number) {
  const v = seededFloat(id, salt, min, max + 1);
  return Math.floor(Math.min(max, Math.max(min, v)));
}

function applySeededRatings(items: Listing[]): Listing[] {
  // Group listings by address to apply same rating/reviews for same location
  const addressGroups = new Map<string, { rating: number; reviews: number }>();

  return items.map((it) => {
    // Use address (or title as fallback) as the seed for consistent ratings per location
    const locationKey = (it.address || it.title || it.id).toLowerCase().trim();

    // Get or create rating/reviews for this location
    if (!addressGroups.has(locationKey)) {
      const rating =
        Math.round(seededFloat(locationKey, "rating", 4.1, 4.9) * 10) / 10;
      const reviews = seededInt(locationKey, "reviews", 3, 29);
      addressGroups.set(locationKey, { rating, reviews });
    }

    const { rating, reviews } = addressGroups.get(locationKey)!;
    // Always use seeded ratings/reviews, ignore database values if they're 0 or missing
    return { ...it, rating, reviews } as Listing;
  });
}

// Helper function to normalize listings from API response
function normalizeListings(rows: unknown[]): Listing[] {
  return rows.map((r: unknown) => {
    const row = r as Record<string, unknown>;
    return {
      id: String(row.id ?? ""),
      title: String(row.title ?? ""),
      subtitle: String(row.subtitle ?? ""),
      pricePerDay: Number(
        row.priceperday ?? row.price_per_day ?? row.pricePerDay ?? 0,
      ),
      image: String(row.image ?? ""),
      rating: Number(row.rating ?? 4.8),
      reviews:
        row.reviews !== null && row.reviews !== undefined
          ? Number(row.reviews)
          : 0,
      badge: row.badge ? String(row.badge) : undefined,
      sqm:
        row.sqm !== null && row.sqm !== undefined ? Number(row.sqm) : undefined,
      features: row.features ? String(row.features) : undefined,
      description: row.description ? String(row.description) : undefined,
      latitude:
        row.latitude !== null && row.latitude !== undefined
          ? Number(row.latitude)
          : undefined,
      longitude:
        row.longitude !== null && row.longitude !== undefined
          ? Number(row.longitude)
          : undefined,
      address: row.address ? String(row.address) : undefined,
      category: (row.category ?? row.type ?? "self-storage") as
        | "private"
        | "self-storage",
      ownerEmail:
        row.owner_email || row.ownerEmail
          ? String(row.owner_email || row.ownerEmail)
          : undefined,
      status: (row.status ?? "pending") as "approved" | "pending" | "rejected",
      photos: row.photos as string[] | undefined,
    };
  });
}

interface ListingsStore {
  // State
  listings: Listing[];
  loading: boolean;
  error: string | null;
  currentPage: number;
  totalPages: number;
  hasMore: boolean;

  // Actions
  setListings: (listings: Listing[]) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setCurrentPage: (page: number) => void;
  setTotalPages: (pages: number) => void;
  setHasMore: (hasMore: boolean) => void;

  // Complex actions
  addListing: (
    l: Omit<Listing, "id" | "rating" | "reviews"> &
      Partial<Pick<Listing, "rating" | "reviews">>,
  ) => void;
  deleteListing: (id: string) => void;
  updateListing: (id: string, data: Partial<Listing>) => void;
  refreshListings: () => Promise<void>;
  clearAllCaches: () => void;
  loadPage: (page: number, session?: Session | null) => Promise<void>;
  nextPage: () => void;
  prevPage: () => void;
}

export const useListingsStore = create<ListingsStore>()(
  subscribeWithSelector((set, get) => ({
    // Initial state
    listings: load(),
    loading: true,
    error: null,
    currentPage: 1,
    totalPages: 1,
    hasMore: true,

    // Basic setters
    setListings: (listings) => {
      set({ listings });
      save(listings);
    },
    setLoading: (loading) => set({ loading }),
    setError: (error) => set({ error }),
    setCurrentPage: (page) => set({ currentPage: page }),
    setTotalPages: (pages) => set({ totalPages: pages }),
    setHasMore: (hasMore) => set({ hasMore }),

    // Add listing
    addListing: (newListing) => {
      const { listings } = get();
      const id = `local-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const listing: Listing = {
        ...newListing,
        id,
        rating: newListing.rating ?? 4.8,
        reviews: newListing.reviews ?? 0,
      };
      const updated = applySeededRatings([...listings, listing]);
      get().setListings(updated);
    },

    // Delete listing
    deleteListing: (id) => {
      const { listings } = get();
      const updated = listings.filter((l) => l.id !== id);
      get().setListings(updated);
    },

    // Update listing
    updateListing: (id, data) => {
      const { listings } = get();
      const updated = listings.map((l) =>
        l.id === id ? { ...l, ...data } : l,
      );
      get().setListings(updated);
    },

    // Clear all caches
    clearAllCaches: () => {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
      set({
        listings: [],
        loading: true,
        error: null,
        currentPage: 1,
        totalPages: 1,
        hasMore: true,
      });
    },

    // Refresh listings (simplified - actual implementation needs React Query)
    refreshListings: async () => {
      // This will be handled by React Query integration
      get().setLoading(true);
      get().setError(null);
    },

    // Load page (simplified - needs React Query integration)
    loadPage: async (page, session) => {
      get().setLoading(true);
      get().setError(null);
      get().setCurrentPage(page);
      // Actual loading logic will be in a hook that uses this store
    },

    // Next page
    nextPage: () => {
      const { currentPage, totalPages } = get();
      if (currentPage < totalPages) {
        get().setCurrentPage(currentPage + 1);
      }
    },

    // Previous page
    prevPage: () => {
      const { currentPage } = get();
      if (currentPage > 1) {
        get().setCurrentPage(currentPage - 1);
      }
    },
  })),
);

// Hook to integrate with React Query - this replaces the old useListings from Context
// This hook maintains the same API as the old Context-based useListings
export function useListings() {
  // Use Zustand selectors to avoid re-renders
  const listings = useListingsStore((state) => state.listings);
  const loading = useListingsStore((state) => state.loading);
  const error = useListingsStore((state) => state.error);
  const currentPage = useListingsStore((state) => state.currentPage);
  const totalPages = useListingsStore((state) => state.totalPages);
  const hasMore = useListingsStore((state) => state.hasMore);
  const setListings = useListingsStore((state) => state.setListings);
  const setLoading = useListingsStore((state) => state.setLoading);
  const setError = useListingsStore((state) => state.setError);
  const setCurrentPage = useListingsStore((state) => state.setCurrentPage);
  const setTotalPages = useListingsStore((state) => state.setTotalPages);
  const setHasMore = useListingsStore((state) => state.setHasMore);
  const deleteListing = useListingsStore((state) => state.deleteListing);
  const updateListing = useListingsStore((state) => state.updateListing);
  const clearAllCaches = useListingsStore((state) => state.clearAllCaches);
  const nextPage = useListingsStore((state) => state.nextPage);
  const prevPage = useListingsStore((state) => state.prevPage);

  const { session } = useAuth();
  const queryClient = useQueryClient();

  // React Query for fetching listings
  const {
    data: listingsData,
    isLoading: queryLoading,
    error: queryError,
  } = useApiQuery<{ listings: unknown[] }>(
    ["public-listings"],
    "/public-listings",
    {
      enabled: true,
      retry: 1,
      staleTime: 30000,
      refetchOnWindowFocus: false,
    },
  );

  // Track if we've initialized
  const initializedRef = useRef(false);

  // Initialize store with local data on first load
  useEffect(() => {
    if (!initializedRef.current && listings.length === 0 && !queryLoading) {
      initializedRef.current = true;
      const local = load();
      if (local.length > 0) {
        setListings(applySeededRatings(local));
        setLoading(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  // Track previous data to avoid unnecessary updates
  const prevListingsDataRef = useRef<unknown[] | null>(null);

  // Sync React Query data with Zustand store
  useEffect(() => {
    if (listingsData?.listings && Array.isArray(listingsData.listings)) {
      // Check if data actually changed
      const listingsArray = listingsData.listings;
      const prevArray = prevListingsDataRef.current;

      // Simple check: compare array lengths and first item ID
      const dataChanged =
        !prevArray ||
        prevArray.length !== listingsArray.length ||
        (listingsArray.length > 0 &&
          prevArray.length > 0 &&
          (listingsArray[0] as { id?: unknown })?.id !==
            (prevArray[0] as { id?: unknown })?.id);

      if (dataChanged) {
        prevListingsDataRef.current = listingsArray;
        const normalized = normalizeListings(listingsArray);
        const withRatings = applySeededRatings(normalized);
        const local = load();
        const merged = applySeededRatings([
          ...local.filter(
            (l) => !withRatings.some((s: Listing) => s.id === l.id),
          ),
          ...withRatings,
        ]);
        setListings(merged);
      }
      setLoading(false);
    } else if (queryError) {
      setError(
        queryError instanceof Error
          ? queryError.message
          : "Failed to load listings",
      );
      setLoading(false);
    } else if (queryLoading) {
      // Only set loading if we don't have any listings yet
      const currentListings = useListingsStore.getState().listings;
      if (currentListings.length === 0) {
        setLoading(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingsData, queryError, queryLoading]);

  // React Query mutations
  const createListingMutation = useApiMutation<
    { ok: boolean; error?: string },
    Record<string, unknown>
  >("/listings", "POST", {
    onSuccess: (js) => {
      if (js && js.ok) {
        toast.success("Listing submitted for approval");
        queryClient.invalidateQueries({ queryKey: ["public-listings"] });
      } else {
        const emsg = String((js && js.error) || "");
        if (emsg.toLowerCase().includes("supabase not configured")) {
          toast.error(
            "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE",
          );
        } else {
          toast.error(js?.error || "Failed to save listing to server");
        }
      }
    },
    onError: (e) => {
      const errorObj = e as { message?: string } | null;
      const emsg = String(errorObj?.message || "").toLowerCase();
      if (emsg.includes("supabase not configured")) {
        toast.error(
          "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE",
        );
      } else {
        toast.error(errorObj?.message || "Failed to save listing to server");
      }
    },
  });

  const updateListingMutation = useApiMutation<
    { ok: boolean; error?: string },
    Record<string, unknown>
  >("/listings", "POST", {
    onSuccess: (js) => {
      if (js && js.ok) {
        queryClient.invalidateQueries({ queryKey: ["public-listings"] });
      } else {
        const emsg = String((js && js.error) || "");
        if (emsg.toLowerCase().includes("supabase not configured")) {
          toast.error(
            "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE",
          );
        } else {
          toast.error(js?.error || "Failed to update listing on server");
        }
      }
    },
    onError: (e) => {
      const errorObj = e as { message?: string } | null;
      const emsg = String(errorObj?.message || "").toLowerCase();
      if (emsg.includes("supabase not configured")) {
        toast.error(
          "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE",
        );
      } else {
        toast.error(errorObj?.message || "Failed to update listing on server");
      }
    },
  });

  // Enhanced actions that integrate with React Query
  const addListing = useCallback(
    async (
      data: Omit<Listing, "id" | "rating" | "reviews"> &
        Partial<Pick<Listing, "rating" | "reviews">>,
    ) => {
      const newId = generateUUID();
      const locationKey = (
        (data as { address?: string }).address ||
        data.title ||
        newId
      )
        .toLowerCase()
        .trim();
      const item: Listing = {
        id: newId,
        rating:
          Math.round(seededFloat(locationKey, "rating", 4.1, 4.9) * 10) / 10,
        reviews: seededInt(locationKey, "reviews", 3, 29),
        category:
          (data as { category?: "private" | "self-storage" }).category ??
          "self-storage",
        ...data,
      } as Listing;

      // Optimistic update
      setListings([item, ...listings]);

      // Persist via server
      const row = normalizeForDb({
        id: item.id,
        title: item.title,
        subtitle: item.subtitle,
        priceperday: item.pricePerDay,
        image: item.image,
        photos: item.photos
          ? typeof item.photos === "string"
            ? item.photos
            : JSON.stringify(item.photos)
          : null,
        rating: item.rating,
        reviews: item.reviews,
        badge: item.badge ?? null,
        sqm: item.sqm ?? null,
        features: item.features ?? null,
        description: item.description ?? null,
        latitude: item.latitude ?? null,
        longitude: item.longitude ?? null,
        address: item.address ?? null,
        owner_email: item.ownerEmail
          ? String(item.ownerEmail).toLowerCase()
          : null,
        type: item.category ?? "self-storage",
        status: "pending",
        created_at: new Date().toISOString(),
      });
      createListingMutation.mutate(row);
    },
    [listings, setListings, createListingMutation],
  );

  const deleteListingWithServer = useCallback(
    (id: string) => {
      deleteListing(id);
      const supa = getSupabase();
      if (supa) {
        (async () => {
          try {
            const { error } = await supa.from("listings").delete().eq("id", id);
            if (error) {
              toast.error(
                "Failed to delete listing on server; deletion only applied locally.",
              );
            }
          } catch (e) {
            toast.error(
              "Failed to delete listing on server; deletion only applied locally.",
            );
          }
        })();
      }
    },
    [deleteListing],
  );

  const updateListingWithServer = useCallback(
    (id: string, data: Partial<Listing>) => {
      updateListing(id, data);
      // Server update logic would go here
      // For now, just update locally
    },
    [updateListing],
  );

  const refreshListings = useCallback(async () => {
    setLoading(true);
    setError(null);
    queryClient.invalidateQueries({ queryKey: ["public-listings"] });
  }, [setLoading, setError, queryClient]);

  const loadPage = useCallback(
    async (page: number) => {
      setLoading(true);
      setError(null);
      setCurrentPage(page);
      // Additional pagination logic if needed
      // The actual loading will be handled by React Query
    },
    [setLoading, setError, setCurrentPage],
  );

  // Return the same API as the old Context
  return {
    listings,
    loading: loading || queryLoading,
    error: error || (queryError ? String(queryError) : null),
    addListing,
    deleteListing: deleteListingWithServer,
    updateListing: updateListingWithServer,
    refreshListings,
    clearAllCaches,
    currentPage,
    totalPages,
    hasMore,
    loadPage,
    nextPage,
    prevPage,
  };
}
