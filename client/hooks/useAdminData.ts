import { useState, useCallback } from "react";
import { toast } from "sonner";
import { getSupabase } from "@/lib/supabase";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";
import type { AxiosError } from "axios";
import { useApiQuery } from "@/hooks/useApiQuery";

interface AdminRow {
  id: string;
  image?: string;
  [key: string]: unknown;
}

interface IbanSubmission {
  id: string;
  email?: string;
  iban?: string;
  submitted_at?: string;
  iban_submitted_at?: string | number | Date;
  [key: string]: unknown;
}

interface SupabaseResponse<T> {
  data: T[] | null;
  count?: number | null;
  error?: { message?: string } | null;
}

interface WindowWithNativeFetch extends Window {
  __native_fetch__?: typeof fetch;
}

// Utility functions
function nativeFetchCompat(input: RequestInfo | URL, init?: RequestInit) {
  try {
    const nf = (window as WindowWithNativeFetch).__native_fetch__;
    return (nf ? nf : fetch)(input, init);
  } catch {
    return fetch(input, init);
  }
}

async function fetchApi(path: string, init?: RequestInit) {
  try {
    const resp = await nativeFetchCompat(path, init);
    const ct = resp.headers.get("content-type") || "";
    if (!resp.ok && /text\/html/i.test(ct) && path.startsWith("/api/")) {
      const alt = path.replace(/^\/api\//, "/.netlify/functions/api/");
      return await nativeFetchCompat(alt, init);
    }
    return resp;
  } catch (e) {
    if (path.startsWith("/api/")) {
      try {
        const alt = path.replace(/^\/api\//, "/.netlify/functions/api/");
        return await nativeFetchCompat(alt, init);
      } catch {
        // Ignore fallback errors
      }
    }
    throw e;
  }
}

export function useAdminData() {
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [data, setData] = useState<AdminRow[] | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [offset, setOffset] = useState(0);
  const [serverOk, setServerOk] = useState(true);
  const queryClient = useQueryClient();

  const PAGE_SIZE = 50;

  // React Query for IBAN submissions
  const {
    data: ibanData,
    isLoading: ibanLoading,
    refetch: refetchIban,
  } = useQuery<{ ok: boolean; submissions?: IbanSubmission[] }>({
    queryKey: ["admin", "iban-submissions"],
    queryFn: async () => {
      // This will be called with token from the component
      // For now, return empty - token will be passed via mutation
      return { ok: false, submissions: [] };
    },
    enabled: false, // Disabled by default, will be enabled when token is available
  });

  const load = async (
    token: string,
    opts?: { append?: boolean; atOffset?: number; status?: string },
  ) => {
    const atOffset = opts?.atOffset ?? 0;
    const isAppend = !!opts?.append;
    if (isAppend) setLoadingMore(true);
    else setLoading(true);

    try {
      const qs = new URLSearchParams({
        offset: String(atOffset),
        limit: String(PAGE_SIZE),
      });
      if (opts?.status) qs.set("status", opts.status);

      const response = await api.get(`/admin/listings?${qs.toString()}`, {
        headers: { "x-admin-token": token, Authorization: `Bearer ${token}` },
      });
      const js = response.data;
      if (!js || js.ok === false) {
        throw new Error(js?.error || "Failed to load listings");
      }

      const rows = (js.rows || []) as AdminRow[];
      setCount(js.count ?? null);
      setServerOk(true);

      // Process image URLs for listings (ghost claims are now in listings table)
      let rowsWithUrls = await Promise.all(
        rows.map(async (r: AdminRow) => {
          if (!r?.image || /^https?:/i.test(String(r.image))) return r;
          try {
            interface ListingPhotoResponse {
              url?: string;
              data?: { signedUrl?: string };
            }
            const data = await queryClient.fetchQuery<ListingPhotoResponse>({
              queryKey: ["listing-photo", r.image],
              queryFn: async () => {
                const resp = await api.get(
                  `/listing-photo?path=${encodeURIComponent(r.image!)}`,
                );
                return resp.data;
              },
              staleTime: 20 * 60 * 60 * 1000, // 20 hours
              retry: 1,
            });
            if (data?.url || data?.data?.signedUrl) {
              return { ...r, image: data.url || data.data?.signedUrl };
            }
          } catch {}
          return r;
        }),
      );

      // Fallback for pending approvals
      if ((opts?.status || "") === "pending" && rowsWithUrls.length === 0) {
        try {
          const supa = getSupabase();
          if (supa) {
            let q2 = supa
              .from("listings")
              .select("*")
              .order("created_at", { ascending: false })
              .range(atOffset, atOffset + PAGE_SIZE - 1);
            try {
              q2 = (q2 as { is: (col: string, val: null) => typeof q2 }).is(
                "deleted_at",
                null,
              );
            } catch {}
            const r2 = await q2;
            const raw = ((r2 as SupabaseResponse<AdminRow>).data ||
              []) as AdminRow[];
            const filtered = raw.filter(
              (x: AdminRow) =>
                String(
                  (x as { status?: string }).status || "",
                ).toLowerCase() === "pending" ||
                (x as { status?: string }).status == null,
            );
            rowsWithUrls = await Promise.all(
              filtered.map(async (row: AdminRow) => {
                if (!row?.image || /^https?:/i.test(String(row.image)))
                  return row;
                try {
                  interface ListingPhotoResponse {
                    url?: string;
                    data?: { signedUrl?: string };
                  }
                  const data =
                    await queryClient.fetchQuery<ListingPhotoResponse>({
                      queryKey: ["listing-photo", row.image],
                      queryFn: async () => {
                        const resp = await api.get(
                          `/listing-photo?path=${encodeURIComponent(row.image!)}`,
                        );
                        return resp.data;
                      },
                      staleTime: 20 * 60 * 60 * 1000, // 20 hours
                      retry: 1,
                    });
                  if (data?.url || data?.data?.signedUrl) {
                    return { ...row, image: data.url || data.data?.signedUrl };
                  }
                } catch {}
                return row;
              }),
            );
            if (!rowsWithUrls.length) setServerOk(false);
          }
        } catch {}
      }

      if (isAppend) {
        setData((prev) => {
          const base = prev ? prev : [];
          const existing = new Set(base.map((x: AdminRow) => x.id));
          const filtered = rowsWithUrls.filter((x) => !existing.has(x.id));
          return [...base, ...filtered];
        });
        setOffset(atOffset + PAGE_SIZE);
      } else {
        setData(rowsWithUrls);
        setOffset(PAGE_SIZE);
      }
    } catch (e: unknown) {
      // Fallback logic
      try {
        const errorMessage = e instanceof Error ? e.message : String(e);
        const msg = errorMessage.toLowerCase();
        if (msg.includes("unauthorized")) {
          toast.error("Invalid admin token for approvals");
          return;
        }
        const shouldFallback =
          msg.includes("supabase not configured") ||
          msg.includes("admin token not configured") ||
          msg.includes("failed to fetch");
        if (shouldFallback) {
          const supa = getSupabase();
          if (!supa) throw e;

          let r: SupabaseResponse<AdminRow> | null = null;
          try {
            let q = supa
              .from("listings")
              .select("*", { count: "exact" })
              .order("created_at", { ascending: false })
              .range(atOffset, atOffset + PAGE_SIZE - 1);
            if (opts?.status) {
              try {
                if (String(opts.status).toLowerCase() === "pending")
                  q = (q as unknown as { or: (filter: string) => unknown }).or(
                    "status.eq.pending,status.is.null,status.neq.approved",
                  ) as typeof q;
                else
                  q = (
                    q as unknown as {
                      eq: (col: string, val: string) => unknown;
                    }
                  ).eq("status", opts.status) as typeof q;
              } catch {}
            }
            try {
              q = (
                q as unknown as { is: (col: string, val: null) => unknown }
              ).is("deleted_at", null) as typeof q;
            } catch {}
            r = await q;
          } catch {
            // Retry without created_at ordering if column missing
            let q = supa
              .from("listings")
              .select("*", { count: "exact" })
              .range(atOffset, atOffset + PAGE_SIZE - 1);
            try {
              q = (
                q as unknown as { is: (col: string, val: null) => unknown }
              ).is("deleted_at", null) as typeof q;
            } catch {}
            if (opts?.status) {
              try {
                if (String(opts.status).toLowerCase() === "pending")
                  q = (q as unknown as { or: (filter: string) => unknown }).or(
                    "status.eq.pending,status.is.null,status.neq.approved",
                  ) as typeof q;
                else
                  q = (
                    q as unknown as {
                      eq: (col: string, val: string) => unknown;
                    }
                  ).eq("status", opts.status) as typeof q;
              } catch {}
            }
            r = await q;
          }

          // If status filter errored, fetch unfiltered and filter locally
          const err = r?.error || null;
          if (err && /status/.test(String(err.message || ""))) {
            let q3 = supa
              .from("listings")
              .select("*", { count: "exact" })
              .range(atOffset, atOffset + PAGE_SIZE - 1);
            try {
              q3 = (
                q3 as unknown as { is: (col: string, val: null) => unknown }
              ).is("deleted_at", null) as typeof q3;
            } catch {}
            const r3 = await q3;
            const raw = ((r3 as SupabaseResponse<AdminRow>).data ||
              []) as AdminRow[];
            const filtered =
              opts?.status || ""
                ? String(opts.status).toLowerCase() === "pending"
                  ? raw.filter(
                      (x: AdminRow) =>
                        ((x as { status?: string }).status ?? null) ===
                          "pending" ||
                        (x as { status?: string }).status == null,
                    )
                  : raw.filter(
                      (x: AdminRow) =>
                        String(
                          (x as { status?: string }).status || "",
                        ).toLowerCase() ===
                        String(opts?.status || "").toLowerCase(),
                    )
                : raw;
            r = { data: filtered, count: filtered.length };
          }

          const rowsOutRaw = (r?.data || []) as AdminRow[];
          const total = r?.count ?? rowsOutRaw.length ?? null;
          setCount(total);
          setServerOk(false);

          const rowsOut = await Promise.all(
            rowsOutRaw.map(async (row: AdminRow) => {
              if (!row?.image || /^https?:/i.test(String(row.image)))
                return row;
              try {
                interface ListingPhotoResponse {
                  url?: string;
                  data?: { signedUrl?: string };
                }
                const data = await queryClient.fetchQuery<ListingPhotoResponse>(
                  {
                    queryKey: ["listing-photo", row.image],
                    queryFn: async () => {
                      const resp = await api.get(
                        `/listing-photo?path=${encodeURIComponent(row.image!)}`,
                      );
                      return resp.data;
                    },
                    staleTime: 20 * 60 * 60 * 1000, // 20 hours
                    retry: 1,
                  },
                );
                if (data?.url || data?.data?.signedUrl) {
                  return { ...row, image: data.url || data.data?.signedUrl };
                }
              } catch {}
              return row;
            }),
          );

          if (isAppend) {
            setData((prev) => {
              const base = prev ? prev : [];
              const existing = new Set(base.map((x: AdminRow) => x.id));
              const filtered = rowsOut.filter((x) => !existing.has(x.id));
              return [...base, ...filtered];
            });
            setOffset(atOffset + PAGE_SIZE);
          } else {
            setData(rowsOut);
            setOffset(PAGE_SIZE);
          }
          toast.error(
            "Server Supabase not configured; using client read-only fallback",
          );
          return;
        }
      } catch (fallbackErr: unknown) {
        console.error("Admin list fallback failed", fallbackErr);
      }

      if (!opts?.append) {
        setData(null);
        setCount(null);
      }
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
    } finally {
      if (isAppend) setLoadingMore(false);
      else setLoading(false);
    }
  };

  // React Query for loading IBAN submissions (will be refetched manually with token)
  const loadIbanSubmissions = useCallback(
    async (token: string) => {
      if (!token) return;
      try {
        // Use queryClient to fetch and set data
        const data = await queryClient.fetchQuery<{
          ok: boolean;
          submissions?: IbanSubmission[];
          error?: string;
        }>({
          queryKey: ["admin", "iban-submissions", token],
          queryFn: async () => {
            const response = await api.get("/admin/iban-submissions", {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            });
            return response.data;
          },
          staleTime: 30000,
        });

        if (data?.ok) {
          queryClient.setQueryData<{
            ok: boolean;
            submissions?: IbanSubmission[];
            error?: string;
          }>(["admin", "iban-submissions"], {
            ok: true,
            submissions: (data.submissions || []) as IbanSubmission[],
          });
        } else {
          const error = data?.error || "Unknown error";
          console.error("Failed to load IBAN submissions:", error);
          toast.error(`Failed to load IBAN submissions: ${error}`);
        }
      } catch (e: unknown) {
        const error = e as AxiosError;
        const errorMessage =
          error.response?.data && typeof error.response.data === "object"
            ? (error.response.data as { error?: string }).error ||
              error.message ||
              "Unknown error"
            : error.message || "Unknown error";
        console.error("Error loading IBAN submissions:", errorMessage);
        toast.error(`Error loading IBAN submissions: ${errorMessage}`);
      }
    },
    [queryClient],
  );

  const ibanSubmissions = (ibanData?.submissions || []) as IbanSubmission[];

  return {
    loading,
    loadingMore,
    data,
    count,
    offset,
    serverOk,
    ibanSubmissions,
    ibanLoading,
    load,
    loadIbanSubmissions,
    setData,
    setCount,
  };
}

export { fetchApi, nativeFetchCompat };
