import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

interface ListingRow {
  id: string;
  title?: string;
  subtitle?: string;
  priceperday?: number;
  image?: string;
  rating?: number;
  reviews?: number;
  badge?: string;
  sqm?: number;
  features?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  owner_email?: string;
  owner_id?: string;
  status?: string;
  created_at?: string;
  was_approved_before?: boolean;
  [key: string]: unknown;
}

// Use any for query builder to avoid type conflicts with Supabase's complex types
// This is necessary because Supabase's types are complex and we need flexibility for fallback queries
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type _SupabaseQueryBuilder = any;

interface SupabaseResponse<T> {
  data: T[] | null;
  error?: { message: string } | null;
  count?: number | null;
}

interface AuditRow {
  listing_id?: string;
  action?: string;
}

export const handleAdminListings: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!SUPA_URL || !SERVICE_KEY)
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured on server",
        missing: [
          !SUPA_URL ? "SUPABASE_URL (or VITE_SUPABASE_URL)" : null,
          !SERVICE_KEY
            ? "SUPABASE_SERVICE_ROLE (or SUPABASE_SERVICE_KEY)"
            : null,
        ]
          .filter(Boolean)
          .join(", "),
      });
    if (!ADMIN_TOKEN)
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });

    // protect endpoint: require x-admin-token header or Bearer token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    // Debug convenience: allow token via query param when headers aren't available
    if (!authOk) {
      const qToken = (req.query.token as string) || "";
      if (qToken && qToken === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk)
      return res.status(401).json({ ok: false, error: "Unauthorized" });

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Optional: if migrate=1, upsert seed rows
    if (req.query.migrate) {
      const seed = [
        {
          id: "l1",
          title: "Climate‑Controlled Storage Unit",
          subtitle: "Ideal for sensitive items",
          priceperday: 59,
          image:
            "https://images.unsplash.com/photo-1580089056076-8a56f98cc5ac?q=80&w=1600&auto=format&fit=crop",
          rating: 4.9,
          reviews: 321,
          badge: "Popular",
          sqm: 12,
          features: "Climate controlled",
          latitude: 37.7749,
          longitude: -122.4194,
          address: "San Francisco, CA",
          created_at: new Date().toISOString(),
        },
        {
          id: "l2",
          title: "Indoor Self‑Storage Unit",
          subtitle: "Easy access, 24/7 CCTV",
          priceperday: 39,
          image:
            "https://images.unsplash.com/photo-1582582621959-48d6f8f1d9c7?q=80&w=1600&auto=format&fit=crop",
          rating: 4.8,
          reviews: 188,
          sqm: 12,
          features: "Lockers",
          latitude: 37.8044,
          longitude: -122.2711,
          address: "Oakland, CA",
          created_at: new Date().toISOString(),
        },
        {
          id: "l3",
          title: "Compact Storage Locker",
          subtitle: "Perfect for boxes & gear",
          priceperday: 29,
          image:
            "https://images.unsplash.com/photo-1519710164239-da123dc03ef4?q=80&w=1600&auto=format&fit=crop",
          rating: 4.7,
          reviews: 240,
          sqm: 8,
          features: "Climate",
          latitude: 37.76,
          longitude: -122.435,
          address: "Mission District, SF",
          created_at: new Date().toISOString(),
        },
      ];
      const { error: upsertErr } = await supa
        .from("listings")
        .upsert(seed, { onConflict: "id" });
      if (upsertErr) {
        console.error("Migration upsert error", upsertErr);
        return res.status(502).json({
          ok: false,
          error: "Failed to upsert seed rows",
          detail: upsertErr.message,
        });
      }
    }

    // Pagination params
    const limit = Math.max(
      1,
      Math.min(200, Number((req.query.limit as string | undefined) ?? 50)),
    );
    const offset = Math.max(
      0,
      Number((req.query.offset as string | undefined) ?? 0),
    );

    // Fetch recent rows, prefer non-deleted and support status filter if provided; fallback if columns not present
    let rows: ListingRow[] | null = null;
    let rowsErr: { message: string } | Error | null = null;
    const wantStatus = (req.query.status as string | undefined)?.toLowerCase();
    const ownerEmail = (req.query.owner_email as string | undefined)?.trim();
    const ownerId = (req.query.owner_id as string | undefined)?.trim();

    try {
      let q = supa.from("listings").select("*");

      // IMPORTANT: Apply filters BEFORE range() to get correct results
      // Try to apply deleted_at filter first
      try {
        q = q.is("deleted_at", null);
      } catch {}

      // Filter by owner_email if provided (apply BEFORE range)
      // Use case-insensitive comparison by normalizing email to lowercase
      if (ownerEmail && ownerEmail.length > 0) {
        try {
          const normalizedEmail = ownerEmail.toLowerCase().trim();
          // Try exact match first (most common case)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          q = (q as any).eq("owner_email", normalizedEmail);
        } catch (e) {
          console.warn("Failed to filter by owner_email:", e);
          // If exact match fails, we'll filter in memory
        }
      }

      // Filter by owner_id if provided (apply BEFORE range)
      if (ownerId && ownerId.length > 0) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          q = (q as any).eq("owner_id", ownerId.trim());
        } catch (e) {
          console.warn("Failed to filter by owner_id:", e);
        }
      }

      // Also filter out listings with NULL or empty owner_email/owner_id when filtering by owner
      // This ensures we only return listings that actually belong to the owner
      if (
        (ownerEmail && ownerEmail.length > 0) ||
        (ownerId && ownerId.length > 0)
      ) {
        try {
          // Ensure owner_email is not null when filtering by email
          if (ownerEmail && ownerEmail.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            q = (q as any).not("owner_email", "is", null);
          }
          // Ensure owner_id is not null when filtering by id
          if (ownerId && ownerId.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            q = (q as any).not("owner_id", "is", null);
          }
        } catch (e) {
          // If not() operator is not supported, we'll filter in memory
          console.warn("Failed to exclude NULL owner fields:", e);
        }
      }

      // Apply status filter if provided
      if (wantStatus) {
        try {
          const s = String(wantStatus).toLowerCase();
          if (s === "pending") {
            // Include any non-approved rows and NULL status (legacy)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            q = (q as any).or(
              "status.eq.pending,status.is.null,status.neq.approved",
            );
          } else {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            q = (q as any).eq("status", s);
          }
        } catch (e) {
          console.error("Error applying status filter:", e);
        }
      }

      // Apply ordering and range AFTER filters
      q = q.order("created_at", { ascending: false });
      q = q.range(offset, offset + limit - 1);

      const resp = await q;
      const response = resp as SupabaseResponse<ListingRow>;
      rows = response.data || null;
      rowsErr = response.error || null;

      if (rowsErr) {
        console.error("Admin listings query error:", rowsErr);
      }
      // Fallbacks: created_at, deleted_at, then status
      if (rowsErr && /created_at/.test(String(rowsErr.message || ""))) {
        let alt = supa.from("listings").select("*");
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          alt = (alt as any).is("deleted_at", null);
        } catch {}
        // Apply owner filters in fallback too
        if (ownerEmail && ownerEmail.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            alt = (alt as any).eq("owner_email", ownerEmail);
          } catch {}
        }
        if (ownerId && ownerId.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            alt = (alt as any).eq("owner_id", ownerId);
          } catch {}
        }
        if (wantStatus) {
          try {
            const s = String(wantStatus).toLowerCase();
            if (s === "pending") {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              alt = (alt as any).or(
                "status.eq.pending,status.is.null,status.neq.approved",
              );
            } else {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              alt = (alt as any).eq("status", s);
            }
          } catch {}
        }
        alt = alt.order("created_at", { ascending: false });
        alt = alt.range(offset, offset + limit - 1);
        const r0 = await alt;
        const r0Response = r0 as SupabaseResponse<ListingRow>;
        rows = r0Response.data || null;
        rowsErr = r0Response.error || null;
      }
      if (rowsErr && /deleted_at/.test(String(rowsErr.message || ""))) {
        let alt = supa.from("listings").select("*");
        // Apply owner filters in fallback too
        if (ownerEmail && ownerEmail.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            alt = (alt as any).eq("owner_email", ownerEmail);
          } catch {}
        }
        if (ownerId && ownerId.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            alt = (alt as any).eq("owner_id", ownerId);
          } catch {}
        }
        if (wantStatus) {
          try {
            const s = String(wantStatus).toLowerCase();
            if (s === "pending") {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              alt = (alt as any).or(
                "status.eq.pending,status.is.null,status.neq.approved",
              );
            } else {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              alt = (alt as any).eq("status", s);
            }
          } catch {}
        }
        alt = alt.order("created_at", { ascending: false });
        alt = alt.range(offset, offset + limit - 1);
        const r2 = await alt;
        const r2Response = r2 as SupabaseResponse<ListingRow>;
        rows = r2Response.data || null;
        rowsErr = r2Response.error || null;
      }
      if (
        rowsErr &&
        wantStatus &&
        /status/.test(String(rowsErr.message || ""))
      ) {
        let r3 = supa.from("listings").select("*");
        // Apply owner filters in fallback too
        if (ownerEmail && ownerEmail.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            r3 = (r3 as any).eq("owner_email", ownerEmail);
          } catch {}
        }
        if (ownerId && ownerId.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            r3 = (r3 as any).eq("owner_id", ownerId);
          } catch {}
        }
        r3 = r3.order("created_at", { ascending: false });
        r3 = r3.range(offset, offset + limit - 1);
        const r3Result = await r3;
        const r3Response = r3Result as SupabaseResponse<ListingRow>;
        rows = r3Response.data || null;
        rowsErr = r3Response.error || null;
      }
    } catch (e) {
      rowsErr = e instanceof Error ? e : { message: String(e) };
    }
    if (rowsErr) {
      console.error("Supabase rows error", rowsErr);
      const errorMessage =
        rowsErr instanceof Error
          ? rowsErr.message
          : rowsErr.message || String(rowsErr);
      return res.status(502).json({
        ok: false,
        error: "Failed to fetch listings rows",
        detail: errorMessage,
      });
    }

    // As a safety net, enforce filtering in-memory as well
    // This is CRITICAL to ensure we only return listings that match the owner
    if (Array.isArray(rows)) {
      // Filter by owner in-memory if filters were applied
      // This ensures correct filtering even if database-level filtering failed
      if (ownerEmail && ownerEmail.length > 0) {
        const expectedEmail = ownerEmail.toLowerCase().trim();
        rows = rows.filter((r: ListingRow) => {
          // Skip listings with null or empty owner_email
          if (!r?.owner_email || String(r.owner_email).trim().length === 0) {
            return false;
          }
          const listingEmail = String(r.owner_email).toLowerCase().trim();
          const matches = listingEmail === expectedEmail;
          return matches;
        });
      }

      if (ownerId && ownerId.length > 0) {
        const expectedId = ownerId.trim();
        rows = rows.filter((r: ListingRow) => {
          // Skip listings with null or empty owner_id
          if (!r?.owner_id || String(r.owner_id).trim().length === 0) {
            return false;
          }
          const listingId = String(r.owner_id).trim();
          const matches = listingId === expectedId;
          return matches;
        });
      }

      // Filter by status in-memory
      if (wantStatus) {
        const s = String(wantStatus).toLowerCase();
        if (s === "pending")
          rows = rows.filter((r: ListingRow) => {
            const st = String(
              (r?.status ?? "").toString().trim(),
            ).toLowerCase();
            return (
              st === "pending" ||
              st === "" ||
              st === "null" ||
              st !== "approved"
            );
          });
        else
          rows = rows.filter(
            (r: ListingRow) =>
              String((r?.status || "").toString().trim()).toLowerCase() === s,
          );
      }
    }

    // get exact count via head select; fallback if deleted_at/status missing
    let count: number | null = null;
    try {
      let c1q = supa
        .from("listings")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null);
      if (wantStatus) {
        try {
          const s = String(wantStatus).toLowerCase();
          if (s === "pending") {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            c1q = (c1q as any).or(
              "status.eq.pending,status.is.null,status.neq.approved",
            );
          } else {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            c1q = (c1q as any).eq("status", s);
          }
        } catch {}
      }
      const c1 = await c1q;
      const c1Response = c1 as SupabaseResponse<{ id: string }>;
      if (!c1Response.error) count = c1Response.count ?? null;
      else if (/deleted_at/.test(String(c1Response.error?.message || ""))) {
        let c2q = supa
          .from("listings")
          .select("id", { count: "exact", head: true });
        if (wantStatus) {
          try {
            const s = String(wantStatus).toLowerCase();
            if (s === "pending") {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              c2q = (c2q as any).or(
                "status.eq.pending,status.is.null,status.neq.approved",
              );
            } else {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              c2q = (c2q as any).eq("status", s);
            }
          } catch {}
        }
        const c2 = await c2q;
        const c2Response = c2 as SupabaseResponse<{ id: string }>;
        count = c2Response.count ?? null;
      } else if (
        wantStatus &&
        /status/.test(String(c1Response.error?.message || ""))
      ) {
        const c3 = await supa
          .from("listings")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null);
        const c3Response = c3 as SupabaseResponse<{ id: string }>;
        count = c3Response.count ?? null;
      }
    } catch {}

    if (count == null && Array.isArray(rows)) count = rows.length;

    // For pending listings, check if they were approved before (for separation in UI)
    if (wantStatus === "pending" && Array.isArray(rows) && rows.length > 0) {
      try {
        const listingIds = rows.map((r: ListingRow) => r.id).filter(Boolean);
        const approvedBeforeIds = new Set<string>();

        if (listingIds.length > 0) {
          // Check audit table for previous approvals
          // This is the ONLY source of truth - if a listing was approved, there should be a record
          try {
            const { data: auditData } = await supa
              .from("listing_moderation_audit")
              .select("listing_id")
              .in("listing_id", listingIds)
              .eq("action", "approve");

            (auditData || []).forEach((a: AuditRow) => {
              if (a.listing_id) approvedBeforeIds.add(a.listing_id);
            });
          } catch (e) {
            // If audit table doesn't exist or query fails, log warning but continue
            // All listings will be treated as new (safe default)
            console.warn("Failed to check audit table:", e);
          }
        }

        // Add was_approved_before flag to each listing
        // ONLY based on audit table - if there's an approval record, it's updated
        // If no record exists, it's a new listing (safe default)
        rows = rows.map((r: ListingRow) => ({
          ...r,
          was_approved_before: approvedBeforeIds.has(r.id),
        }));
      } catch (e) {
        // If audit table check fails, assume all are new listings (safe default)
        console.warn("Failed to check approval history:", e);
        rows = rows.map((r: ListingRow) => ({
          ...r,
          was_approved_before: false,
        }));
      }
    } else if (Array.isArray(rows)) {
      // For non-pending listings, set was_approved_before to false
      rows = rows.map((r: ListingRow) => ({
        ...r,
        was_approved_before: false,
      }));
    }

    return res.json({ ok: true, count, rows: rows || [] });
  } catch (e: unknown) {
    console.error(e);
    res.status(500).json({ ok: false, error: "Server error" });
  }
};
