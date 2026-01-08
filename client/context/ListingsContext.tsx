import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { geocodeAddress } from "@/lib/geocode";
import { generateUUID } from "@/lib/utils";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";
import { seedListings as defaultSeed } from "@shared/seed-listings";
import { useAuth } from "@/context/AuthContext";
import { useApiQuery, useApiMutation } from "@/hooks/useApiQuery";
import { useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";

interface SupabaseError {
  message?: string;
  details?: string;
  hint?: string;
  code?: string | number;
  status?: string | number;
  error?: {
    message?: string;
    code?: string | number;
  };
}

function safeStringify(obj: unknown) {
  const seen = new WeakSet();
  return JSON.stringify(obj, function (_k, v) {
    if (v && typeof v === "object") {
      if (seen.has(v)) return "[Circular]";
      seen.add(v);
    }
    return v;
  });
}

function showError(err: unknown, fallback: string) {
  try {
    let msg = "";
    if (!err) msg = "Unknown error";
    else if (typeof err === "string") msg = err;
    else if (err && typeof err === "object") {
      const errObj = err as Record<string, unknown>;
      if ("message" in errObj && typeof errObj.message === "string") {
        msg = errObj.message;
      } else if (
        ("code" in errObj || "details" in errObj || "hint" in errObj) &&
        typeof errObj === "object"
      ) {
        const parts = [] as string[];
        if (errObj.code) parts.push(String(errObj.code));
        if (errObj.message) parts.push(String(errObj.message));
        if (errObj.details) parts.push(String(errObj.details));
        if (errObj.hint) parts.push(String(errObj.hint));
        msg = parts.join(" — ");
      } else if ("error" in errObj) {
        const errorValue = errObj.error;
        msg =
          typeof errorValue === "string"
            ? errorValue
            : safeStringify(errorValue);
      } else {
        msg = safeStringify(err);
      }
    } else {
      msg = safeStringify(err);
    }
    try {
      toast.error(`${fallback}: ${msg}`);
    } catch {}
    console.error("Detailed error:", err);
  } catch (e) {
    try {
      toast.error(fallback);
    } catch {}
    console.error(e);
  }
}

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

export type ListingsContextType = {
  listings: Listing[];
  loading: boolean;
  error: string | null;
  addListing: (
    l: Omit<Listing, "id" | "rating" | "reviews"> &
      Partial<Pick<Listing, "rating" | "reviews">>,
  ) => void;
  deleteListing: (id: string) => void;
  updateListing: (id: string, data: Partial<Listing>) => void;
  refreshListings: () => void;
  clearAllCaches: () => void;
  currentPage: number;
  totalPages: number;
  hasMore: boolean;
  loadPage: (page: number) => Promise<void>;
  nextPage: () => void;
  prevPage: () => void;
};

const ListingsContext = createContext<ListingsContextType | undefined>(
  undefined,
);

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

export function ListingsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();

  // Deterministic seeded random so ratings/reviews are stable per listing id
  function hash32(str: string) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  const seededFloat = useCallback(
    (id: string, salt: string, min: number, max: number) => {
      const h = hash32(id + "::" + salt);
      const frac = (h % 1000000) / 1000000;
      return min + frac * (max - min);
    },
    [],
  );
  const seededInt = useCallback(
    (id: string, salt: string, min: number, max: number) => {
      const v = seededFloat(id, salt, min, max + 1);
      return Math.floor(Math.min(max, Math.max(min, v)));
    },
    [seededFloat],
  );
  const applySeededRatings = useCallback(
    (items: Listing[]): Listing[] => {
      // Group listings by address to apply same rating/reviews for same location
      const addressGroups = new Map<
        string,
        { rating: number; reviews: number }
      >();

      return items.map((it) => {
        // Use address (or title as fallback) as the seed for consistent ratings per location
        const locationKey = (it.address || it.title || it.id)
          .toLowerCase()
          .trim();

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
    },
    [seededFloat, seededInt],
  );
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const queryClient = useQueryClient();

  // React Query mutation for creating/updating listings
  const createListingMutation = useApiMutation<
    { ok: boolean; error?: string },
    Record<string, unknown>
  >("/listings", "POST", {
    onSuccess: (js) => {
      if (js && js.ok) {
        try {
          toast.success("Listing submitted for approval");
        } catch {}
        // Invalidate listings query to refresh data
        queryClient.invalidateQueries({ queryKey: ["public-listings"] });
      } else {
        console.error("Server create failed", js);
        try {
          const emsg = String((js && js.error) || "");
          if (emsg.toLowerCase().includes("supabase not configured")) {
            toast.error(
              "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE; ask an admin to configure server env vars",
            );
          } else {
            toast.error(
              (js && js.error) ||
                "Failed to save listing to server; it will remain locally.",
            );
          }
        } catch {}
      }
    },
    onError: (e) => {
      console.error(e);
      const errorObj = e as { message?: string } | null;
      try {
        const emsg = String(errorObj?.message || "").toLowerCase();
        if (emsg.includes("supabase not configured")) {
          toast.error(
            "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE; ask an admin to configure server env vars",
          );
        } else {
          toast.error(
            errorObj?.message ||
              "Failed to save listing to server; it will remain locally.",
          );
        }
      } catch {}
    },
  });

  // React Query mutation for updating listings
  const updateListingMutation = useApiMutation<
    { ok: boolean; error?: string },
    Record<string, unknown>
  >("/listings", "POST", {
    onSuccess: (js) => {
      if (js && js.ok) {
        // Success - listing updated via API
        // Invalidate listings query to refresh data
        queryClient.invalidateQueries({ queryKey: ["public-listings"] });
        return;
      } else {
        console.error("Server update failed", js);
        try {
          const emsg = String((js && js.error) || "");
          if (emsg.toLowerCase().includes("supabase not configured")) {
            toast.error(
              "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE; ask an admin to configure server env vars",
            );
          } else {
            toast.error(
              (js && js.error) ||
                "Failed to update listing on server; changes saved locally.",
            );
          }
        } catch {}
      }
    },
    onError: (e) => {
      console.error("Failed to update listing:", e);
      const errorObj = e as { message?: string } | null;
      try {
        const emsg = String(errorObj?.message || "").toLowerCase();
        if (emsg.includes("supabase not configured")) {
          toast.error(
            "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE; ask an admin to configure server env vars",
          );
        } else {
          toast.error(
            errorObj?.message ||
              "Failed to update listing on server; changes saved locally.",
          );
        }
      } catch {}
    },
  });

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

  // Helper function to normalize listings from API response
  const normalizeListings = useCallback((rows: unknown[]): Listing[] => {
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
          row.sqm !== null && row.sqm !== undefined
            ? Number(row.sqm)
            : undefined,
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
        status: (row.status ?? "pending") as
          | "approved"
          | "pending"
          | "rejected",
        photos: row.photos as string[] | undefined,
      };
    });
  }, []);

  // Process listings data from React Query
  useEffect(() => {
    if (queryLoading) {
      setLoading(true);
      return;
    }

    if (queryError) {
      setError("Failed to load listings");
      setLoading(false);
      const localFallback = load();
      setListings(applySeededRatings(localFallback));
      return;
    }

    if (listingsData?.listings && Array.isArray(listingsData.listings)) {
      const normalized = normalizeListings(listingsData.listings);
      const local = load();
      const merged = applySeededRatings([
        ...local.filter((l) => !normalized.some((s) => s.id === l.id)),
        ...normalized,
      ]);
      setListings(merged);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {}
      setLoading(false);
      setError(null);
    } else {
      const localFallback = load();
      setListings(applySeededRatings(localFallback));
      setLoading(false);
    }
  }, [
    listingsData,
    queryLoading,
    queryError,
    normalizeListings,
    applySeededRatings,
  ]);

  useEffect(() => {
    // Optional: allow clearing local listings via env var for debugging
    try {
      interface ImportMetaEnv {
        VITE_CLEAR_LOCAL_LISTINGS?: string;
      }
      const shouldClear =
        (import.meta as unknown as { env?: ImportMetaEnv }).env
          ?.VITE_CLEAR_LOCAL_LISTINGS === "1";
      if (shouldClear) {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch (e) {
          console.error("Failed to clear local listings", e);
        }
      }
    } catch {}

    const supa = getSupabase();
    if (!supa) {
      interface ImportMetaEnv {
        VITE_INCLUDE_SEED_LISTINGS?: string;
      }
      const includeSeed =
        (import.meta as unknown as { env?: ImportMetaEnv }).env
          ?.VITE_INCLUDE_SEED_LISTINGS === "1";
      if (includeSeed) {
        (async () => {
          try {
            interface PublicListingsResponse {
              listings?: unknown[];
            }
            const json = await queryClient.fetchQuery<PublicListingsResponse>({
              queryKey: ["public-listings", "seed", session?.access_token],
              queryFn: async () => {
                const headers: HeadersInit = {};
                if (session?.access_token) {
                  headers.Authorization = `Bearer ${session.access_token}`;
                }
                const resp = await api.get("/public-listings", { headers });
                return resp.data;
              },
              staleTime: 5 * 60 * 1000, // 5 minutes
              retry: 1,
            });
            if (json) {
              if (
                json &&
                Array.isArray(json.listings) &&
                json.listings.length
              ) {
                const local = load();
                const merged = applySeededRatings([
                  ...local.filter(
                    (l) =>
                      !(json.listings as unknown[]).some((s: unknown) => {
                        const sRecord = s as Record<string, unknown>;
                        return String(sRecord.id) === l.id;
                      }),
                  ),
                  ...(json.listings as Listing[]),
                ]);
                setListings(merged);
                try {
                  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
                } catch {}
                return;
              }
            }
          } catch {
            // ignore
          }
          const localFallback = load();
          setListings(applySeededRatings(localFallback));
        })();
        return;
      }

      const localFallback = load();
      setListings(applySeededRatings(localFallback));
      return;
    }

    (async () => {
      try {
        let error: SupabaseError | null = null;

        // Helper to fetch pages (default PostgREST limit is 1000)
        const _fetchPaged = async (
          build: () => unknown,
          max = 5000,
        ): Promise<{ data: unknown[]; error: unknown }> => {
          const pageSize = 1000;
          let from = 0;
          const out: unknown[] = [];
          for (let i = 0; i < Math.ceil(max / pageSize); i++) {
            const to = from + pageSize - 1;
            const q = build() as {
              range: (
                from: number,
                to: number,
              ) => Promise<{ data: unknown[] | null; error: unknown }>;
            };
            const { data: rows, error: err } = await q.range(from, to);
            if (err) return { data: [], error: err };
            out.push(...(rows || []));
            if (!rows || rows.length < pageSize) break;
            from += pageSize;
          }
          return { data: out, error: null };
        };

        // Use /api/public-listings endpoint which handles user listings properly
        interface PublicListingsResponse {
          listings?: unknown[];
        }
        const json = await queryClient.fetchQuery<PublicListingsResponse>({
          queryKey: ["public-listings", "initial", session?.access_token],
          queryFn: async () => {
            const headers: HeadersInit = {};
            if (session?.access_token) {
              headers.Authorization = `Bearer ${session.access_token}`;
            }
            const resp = await api.get("/public-listings", { headers });
            if (resp.status !== 200) {
              throw new Error("Failed to load listings");
            }
            return resp.data;
          },
          staleTime: 30000, // 30 seconds
          retry: 1,
        });
        if (!json || !Array.isArray(json.listings)) {
          setError("Invalid response format");
          setLoading(false);
          return;
        }

        const rows = json.listings as unknown[];
        const mapped: Listing[] = rows.map((r: unknown) => {
          const row = r as Record<string, unknown>;
          const listing = {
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
              row.sqm !== null && row.sqm !== undefined
                ? Number(row.sqm)
                : undefined,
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
            status: (row.status ?? "pending") as
              | "approved"
              | "pending"
              | "rejected",
            photos: row.photos as string[] | undefined,
          };
          return listing;
        });

        error = null;

        // Set pagination info
        const itemsPerPage = 100;
        const totalCount = mapped.length;
        const totalPagesCount = Math.ceil(totalCount / itemsPerPage);
        setTotalPages(totalPagesCount);
        setHasMore(currentPage < totalPagesCount);

        if (!error && Array.isArray(mapped) && mapped.length) {
          // Sanitize obviously incorrect tiny daily prices (likely monthly/30)
          const mappedSanitized: Listing[] = mapped.map((l) => {
            const cat = (l.category ?? "self-storage") as
              | "private"
              | "self-storage";
            let ppd = Number(l.pricePerDay || 0);
            if (cat === "self-storage" && ppd > 0) {
              if (ppd < 1) {
                ppd = Math.round(ppd * 30 * 100) / 100;
              } else if (ppd * 30 < 20) {
                ppd = Math.round(ppd * 30 * 100) / 100;
              }
              return { ...l, pricePerDay: ppd };
            }
            return l;
          });
          // Keep paths in state - SecureImage will generate fresh signed URLs dynamically
          // This prevents expired URLs from being stored in state
          // No need to fetch signed URLs here - they'll be generated on-demand
          (async () => {
            let mappedWithUrls = [...mappedSanitized];

            const local = load();
            const localKeep = local; // Load all local listings, not just private ones
            mappedWithUrls = applySeededRatings(mappedWithUrls as Listing[]);

            const merged = applySeededRatings([
              ...localKeep.filter(
                (l) => !mappedWithUrls.some((s: Listing) => s.id === l.id),
              ),
              ...mappedWithUrls,
            ] as Listing[]);
            setListings(merged);

            // Attempt to persist local-only listings to Supabase so they don't stay local-only
            interface ImportMetaEnv {
              VITE_AUTO_MIGRATE_LOCAL_TO_SERVER?: string;
            }
            const allowAutoMigrate =
              (import.meta as unknown as { env?: ImportMetaEnv }).env
                ?.VITE_AUTO_MIGRATE_LOCAL_TO_SERVER === "1";
            if (allowAutoMigrate)
              try {
                const localOnly = local.filter(
                  (l) => !mappedWithUrls.some((s: Listing) => s.id === l.id),
                );
                if (localOnly && localOnly.length) {
                  const upsertRows = localOnly.map((item) =>
                    normalizeForDb({
                      id: item.id,
                      title: item.title,
                      subtitle: item.subtitle,
                      priceperday: item.pricePerDay,
                      image: item.image,
                      rating: item.rating,
                      reviews: item.reviews,
                      badge: item.badge ?? null,
                      sqm: item.sqm ?? null,
                      features: item.features ?? null,
                      description: item.description ?? null,
                      latitude: item.latitude ?? null,
                      longitude: item.longitude ?? null,
                      address: item.address ?? null,
                      owner_email: item.ownerEmail ?? null,
                      type: item.category ?? "self-storage",
                      created_at: new Date().toISOString(),
                    }),
                  );
                  (async () => {
                    try {
                      let attemptRows = upsertRows.map((r) =>
                        normalizeForDb(r),
                      );
                      let lastError: SupabaseError | null = null;
                      for (let i = 0; i < 5; i++) {
                        const { error } = await supa
                          .from("listings")
                          .upsert(attemptRows, { onConflict: "id" });
                        if (!error) {
                          lastError = null;
                          break;
                        }
                        const msg = String(error.message || "");
                        // Handle legacy 'type' vs 'category'
                        if (msg.includes("Could not find the 'type'")) {
                          attemptRows = attemptRows.map(
                            (row: Record<string, unknown>) => {
                              const copy: Record<string, unknown> = { ...row };
                              copy.category = copy.type;
                              delete copy.type;
                              return copy;
                            },
                          );
                          lastError = error;
                          continue;
                        }
                        // Generic: strip missing column reported by PostgREST
                        const m = msg.match(
                          /Could not find the '(.+?)' column/,
                        );
                        if (m && m[1]) {
                          const missing = m[1];
                          attemptRows = attemptRows.map(
                            (row: Record<string, unknown>) => {
                              const copy: Record<string, unknown> = { ...row };
                              delete copy[missing];
                              const camel = missing.replace(
                                /_([a-z])/g,
                                (_match: string, c: string) =>
                                  String(c).toUpperCase(),
                              );
                              delete copy[camel];
                              return copy;
                            },
                          );
                          lastError = error;
                          continue;
                        }
                        lastError = error;
                        break;
                      }
                      if (lastError) {
                        const emsgRaw =
                          (lastError &&
                            (lastError.message ||
                              lastError.details ||
                              lastError.hint ||
                              lastError.error?.message)) ||
                          "";
                        const emsg = String(emsgRaw);
                        const ecode = String(
                          lastError.code ||
                            lastError.status ||
                            lastError.error?.code ||
                            "",
                        );
                        const combo = [
                          emsg,
                          String(lastError.details || ""),
                          String(lastError.hint || ""),
                          String(lastError.error?.message || ""),
                        ].join(" | ");
                        const isUnique =
                          /uniq_listings_/i.test(combo) ||
                          /duplicate key value/i.test(combo) ||
                          /unique constraint/i.test(combo) ||
                          ecode === "23505";
                        if (isUnique) {
                          // Duplicate natural key on listings: treat as already persisted and do not alert
                          return;
                        }
                        console.error(
                          "Failed to migrate local listings to server:",
                          lastError,
                        );
                        try {
                          showError(
                            lastError,
                            "Could not persist local listings to server",
                          );
                        } catch {}
                      } else {
                        try {
                          toast.success("Persisted local listings to server");
                        } catch {}
                      }
                    } catch (e) {
                      console.error(e);
                    }
                  })();
                }
              } catch {
                // ignore
              }
          })();
        }
      } catch (e) {
        console.error("Failed to load listings:", e);
        setError(e instanceof Error ? e.message : "Failed to load listings");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (listings.length) {
      save(listings);
    }
  }, [listings]);

  const addListing: ListingsContextType["addListing"] = useCallback(
    async (data) => {
      const supa = getSupabase();
      const userEmail = (() => {
        try {
          const supaWithAuth = supa as {
            _auth?: {
              currentSession?: {
                user?: { email?: string };
              };
            };
          };
          const u = supaWithAuth?._auth?.currentSession?.user || null;
          return (u?.email ? String(u.email).toLowerCase() : null) as
            | string
            | null;
        } catch {
          return null;
        }
      })();

      const newId = generateUUID();
      // Use address or title as seed for consistent ratings across same location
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
        ownerEmail: userEmail ?? (data as { ownerEmail?: string }).ownerEmail,
        ...data,
      } as Listing;

      setListings((prev) => [item, ...prev]);

      // Always persist via server (service role) to avoid RLS errors from client anon key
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
      // Use React Query mutation (axios will automatically add auth token via interceptor)
      createListingMutation.mutate(row);
    },
    [seededFloat, seededInt],
  );

  const deleteListing: ListingsContextType["deleteListing"] = (id) => {
    setListings((prev) => prev.filter((l) => l.id !== id));
    const supa = getSupabase();
    if (supa) {
      (async () => {
        try {
          const { error } = await supa.from("listings").delete().eq("id", id);
          if (error) {
            console.error("Failed to delete listing on server:", error);
            try {
              toast.error(
                "Failed to delete listing on server; deletion only applied locally.",
              );
            } catch {}
          }
        } catch (e: unknown) {
          console.error(e);
          try {
            toast.error(
              "Failed to delete listing on server; deletion only applied locally.",
            );
          } catch {}
        }
      })();
    }
  };

  const updateListing: ListingsContextType["updateListing"] = useCallback(
    (id, data) => {
      // Check current listing status before updating
      const currentListing = listings.find((l) => l.id === id);
      const currentStatus = currentListing?.status;

      // If listing was approved and status is not explicitly set in update data,
      // set it back to pending for re-approval
      const updatedData = { ...data };
      const statusChangedToPending =
        currentStatus === "approved" && updatedData.status === undefined;

      if (statusChangedToPending) {
        updatedData.status = "pending";
      }

      // NEVER include ownerEmail or owner_email in update data
      // These fields should only be set when creating a NEW listing
      // Remove them from updatedData to prevent accidental updates
      const dataToUpdate = updatedData as Record<string, unknown>;
      delete dataToUpdate.ownerEmail;
      delete dataToUpdate.owner_email;
      delete dataToUpdate.ownerId;
      delete dataToUpdate.owner_id;

      setListings((prev) =>
        prev.map((l) => (l.id === id ? { ...l, ...dataToUpdate } : l)),
      );

      // Show notification if status changed to pending
      if (statusChangedToPending) {
        try {
          toast.info(
            "Listing changes submitted for approval. Your listing will be reviewed before the changes go live.",
          );
        } catch {}
      }

      // Use API endpoint instead of direct Supabase client to avoid RLS issues
      (async () => {
        try {
          const supa = getSupabase();

          // Merge current listing data with updated data to preserve all fields
          // Start with current listing data, then apply updates
          const mergedData: Record<string, unknown> = {
            ...(currentListing as Record<string, unknown>),
            ...dataToUpdate,
            id, // Ensure ID is set
          };

          // Translate client model to DB column names (same format as addListing)
          // IMPORTANT: Never include owner_email or owner_id in update requests
          // These fields should only be set when creating a NEW listing
          // If they need to be changed, it should be done explicitly through admin panel
          const row: Record<string, unknown> = {
            id,
            title: mergedData.title ?? "",
            subtitle: mergedData.subtitle ?? "",
            priceperday: mergedData.pricePerDay ?? mergedData.priceperday ?? 0,
            price_per_day:
              mergedData.pricePerDay ?? mergedData.priceperday ?? 0,
            image: mergedData.image ?? "",
            photos: mergedData.photos
              ? typeof mergedData.photos === "string"
                ? mergedData.photos
                : Array.isArray(mergedData.photos)
                  ? JSON.stringify(mergedData.photos)
                  : null
              : null,
            rating: mergedData.rating ?? 4.8,
            reviews: mergedData.reviews ?? 0,
            badge: mergedData.badge ?? null,
            sqm: mergedData.sqm ?? null,
            features: mergedData.features ?? null,
            description: mergedData.description ?? null,
            latitude: mergedData.latitude ?? null,
            longitude: mergedData.longitude ?? null,
            address: mergedData.address ?? null,
            // DO NOT include owner_email or owner_id in update requests
            // These fields are set only when creating new listings
            type: mergedData.category ?? mergedData.type ?? "self-storage",
            category: mergedData.category ?? mergedData.type ?? "self-storage",
            status: mergedData.status ?? "pending",
            created_at: mergedData.createdAt
              ? new Date(String(mergedData.createdAt)).toISOString()
              : mergedData.created_at
                ? new Date(String(mergedData.created_at)).toISOString()
                : new Date().toISOString(),
          };

          // Use React Query mutation (axios will automatically add auth token via interceptor)
          updateListingMutation.mutate(row);
        } catch (e: unknown) {
          console.error("Failed to update listing:", e);
          const errorObj = e as { message?: string } | null;
          try {
            const emsg = String(errorObj?.message || "").toLowerCase();
            if (emsg.includes("supabase not configured")) {
              toast.error(
                "Server is missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE; ask an admin to configure server env vars",
              );
            } else {
              toast.error(
                errorObj?.message ||
                  "Failed to update listing on server; changes saved locally.",
              );
            }
          } catch {}
        }
      })();
    },
    [listings],
  );

  // track which listings we've attempted geocoding for to avoid repeated requests
  const geocodeAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const toGeocode = listings
          .filter(
            (l) =>
              !Number.isFinite(l.latitude) || !Number.isFinite(l.longitude),
          )
          .filter((l) => !geocodeAttemptedRef.current.has(l.id));
        if (!toGeocode.length) return;
        for (const l of toGeocode) {
          geocodeAttemptedRef.current.add(l.id);
          try {
            // prefer explicit address, fall back to title for fuzzy geocoding
            const query =
              (l.address && String(l.address).trim()) ||
              (l.title && String(l.title).trim());
            if (!query) continue;
            const res = await geocodeAddress(query);
            if (res && mounted) {
              setListings((prev) =>
                prev.map((p) =>
                  p.id === l.id
                    ? { ...p, latitude: res.latitude, longitude: res.longitude }
                    : p,
                ),
              );
            }
          } catch (e) {
            // ignore individual geocode failures
            console.warn("geocode failed for", l.id, e);
          }
        }

        // After attempting geocoding, as a last-resort assign Paris center to listings that
        // still lack coords and contain "paris" in their title.
        try {
          const parisLat = 48.8566;
          const parisLng = 2.3522;
          const needParis = listings.filter(
            (l) =>
              (!Number.isFinite(l.latitude) || !Number.isFinite(l.longitude)) &&
              /paris/i.test(l.title || ""),
          );
          if (needParis.length) {
            setListings((prev) =>
              prev.map((p) =>
                needParis.some((n) => n.id === p.id)
                  ? { ...p, latitude: parisLat, longitude: parisLng }
                  : p,
              ),
            );
            try {
              needParis.forEach((n) => geocodeAttemptedRef.current.add(n.id));
            } catch {}
          }
        } catch {}
      } catch {}
    })();
    return () => {
      mounted = false;
    };
  }, [listings.length, listings]);

  const refreshListings: ListingsContextType["refreshListings"] =
    useCallback(() => {
      // Invalidate and refetch using React Query
      queryClient.invalidateQueries({ queryKey: ["public-listings"] });
    }, [queryClient]);

  const loadPage = useCallback(
    async (page: number) => {
      setCurrentPage(page);
      setLoading(true);
      setError(null);

      try {
        // Use data from React Query if available, otherwise fetch directly
        let mapped: Listing[] = [];

        if (listingsData?.listings && Array.isArray(listingsData.listings)) {
          mapped = normalizeListings(listingsData.listings);
        } else {
          // Fallback: use queryClient to fetch if React Query data not available
          try {
            interface PublicListingsResponse {
              listings?: unknown[];
            }
            const json = await queryClient.fetchQuery<PublicListingsResponse>({
              queryKey: ["public-listings", "fallback"],
              queryFn: async () => {
                const response = await api.get("/public-listings");
                return response.data;
              },
              staleTime: 30000, // 30 seconds
              retry: 1,
            });
            if (!json || !Array.isArray(json.listings)) {
              setError("Invalid response format");
              setLoading(false);
              return;
            }
            mapped = normalizeListings(json.listings);
          } catch (error) {
            console.error("Failed to load listings:", error);
            setError("Failed to load listings");
            setLoading(false);
            return;
          }
        }

        if (mapped && mapped.length > 0) {
          // Set pagination info
          const itemsPerPage = 100;
          const totalCount = mapped.length;
          const totalPagesCount = Math.ceil(totalCount / itemsPerPage);
          setTotalPages(totalPagesCount);
          setHasMore(page < totalPagesCount);

          // Apply pagination to mapped results
          const startIndex = (page - 1) * itemsPerPage;
          const endIndex = startIndex + itemsPerPage;
          const paginatedMapped = mapped.slice(startIndex, endIndex);

          // Keep paths in state - SecureImage will generate fresh signed URLs dynamically
          // This prevents expired URLs from being stored in state
          // No need to fetch signed URLs here - they'll be generated on-demand
          const mappedWithUrls = [...paginatedMapped];

          // Check for invalid URLs
          const invalidUrls = mappedWithUrls.filter(
            (l) => l.image && l.image.includes("/_next/image"),
          );
          if (invalidUrls.length > 0) {
            console.warn(
              "ListingsContext: loadPage - Found invalid URLs:",
              invalidUrls.map((l) => ({ id: l.id, image: l.image })),
            );
          }

          // Check for zero prices
          const zeroPrices = mappedWithUrls.filter((l) => l.pricePerDay === 0);
          if (zeroPrices.length > 0) {
            console.warn(
              "ListingsContext: loadPage - Found zero prices:",
              zeroPrices.map((l) => ({
                id: l.id,
                title: l.title,
                pricePerDay: l.pricePerDay,
              })),
            );
          }

          // Merge with local listings (same logic as refreshListings)
          const local = load();
          // console.log(
          //   `📊 loadPage: Server data: ${mappedWithUrls.length}, Local data: ${local.length}`,
          // );

          const merged = applySeededRatings([
            // keep local listings that are not present on server (by id)
            ...local.filter(
              (l) => !mappedWithUrls.some((s: Listing) => s.id === l.id),
            ),
            ...mappedWithUrls,
          ] as Listing[]);

          // console.log(`📊 loadPage: Merged data: ${merged.length} listings`);
          setListings(merged);

          // Save merged data to localStorage
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          } catch (e) {
            console.warn("Failed to save merged data to localStorage:", e);
          }
        } else {
          // Fallback to local storage if server has no data
          const local = load();
          if (local.length > 0) {
            const withSeededRatings = applySeededRatings(local);
            setListings(withSeededRatings);
          } else {
            setListings([]);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    },
    [session?.access_token, applySeededRatings],
  );

  const clearAllCaches: ListingsContextType["clearAllCaches"] =
    useCallback(() => {
      // console.log("🧹 Clearing all caches and resetting state");

      // Clear localStorage cache
      try {
        localStorage.removeItem(STORAGE_KEY);
        // console.log("🗑️ Cleared listings cache from localStorage");
      } catch (e) {
        console.warn("Failed to clear localStorage cache:", e);
      }

      // Reset all state
      setListings([]);
      setLoading(true);
      setError(null);
      setCurrentPage(1);
      setTotalPages(1);
      setHasMore(true);

      // Force fresh data load using refreshListings (simpler approach)
      // console.log("🔄 Loading fresh data from server...");
      refreshListings();
    }, [refreshListings]);

  // Auto-load first page on mount
  useEffect(() => {
    if (listings.length === 0 && !loading) {
      loadPage(1);
    }
  }, [listings.length, loading, loadPage]);

  const nextPage = useCallback(() => {
    if (hasMore) {
      loadPage(currentPage + 1);
    }
  }, [hasMore, currentPage, loadPage]);

  const prevPage = useCallback(() => {
    if (currentPage > 1) {
      loadPage(currentPage - 1);
    }
  }, [currentPage, loadPage]);

  const value = useMemo(
    () => ({
      listings,
      loading,
      error,
      addListing,
      deleteListing,
      updateListing,
      refreshListings,
      clearAllCaches,
      currentPage,
      totalPages,
      hasMore,
      loadPage,
      nextPage,
      prevPage,
    }),
    [
      listings,
      loading,
      error,
      currentPage,
      totalPages,
      hasMore,
      clearAllCaches,
      addListing,
      loadPage,
      nextPage,
      prevPage,
      refreshListings,
      updateListing,
    ],
  );

  return (
    <ListingsContext.Provider value={value}>
      {children}
    </ListingsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useListings() {
  const ctx = useContext(ListingsContext);
  if (ctx) return ctx;
  // Safe fallback for environments where the provider tree may not mount (e.g., preview/HMR)
  const fallback: ListingsContextType = {
    listings: load(),
    loading: false,
    error: null,
    addListing: () => {},
    deleteListing: () => {},
    updateListing: () => {},
    refreshListings: () => {},
    clearAllCaches: () => {},
    currentPage: 1,
    totalPages: 1,
    hasMore: false,
    loadPage: async () => {},
    nextPage: () => {},
    prevPage: () => {},
  };
  return fallback;
}
