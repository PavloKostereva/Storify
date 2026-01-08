import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleAdminReports: RequestHandler = async (req, res) => {
  try {
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;
    const headerToken =
      (req.headers["x-admin-token"] as string) ||
      req.headers.authorization?.replace("Bearer ", "");
    if (!headerToken || headerToken !== ADMIN_TOKEN) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured",
      });
    }

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Fetch all reports (filter by reviewed status if provided)
    const reviewedFilter = req.query.reviewed;
    let query = supa.from("listing_reports").select("*");

    if (reviewedFilter === "true") {
      query = query.eq("reviewed", true);
    } else if (reviewedFilter === "false") {
      // For false, we want null or false
      query = query.or("reviewed.is.null,reviewed.eq.false");
    }

    const result = await query.order("created_at", { ascending: false });
    const { data: reports, error: reportsError } = result;

    if (reportsError) {
      // If table doesn't exist, return empty array
      if (
        reportsError.code === "PGRST116" ||
        reportsError.message?.includes("does not exist")
      ) {
        console.log(
          "Listing reports table does not exist yet, returning empty array",
        );
        return res.json({
          ok: true,
          reports: [],
          count: 0,
        });
      }
      console.error("Error fetching reports:", reportsError);
      return res.status(500).json({
        ok: false,
        error: "Failed to fetch reports",
        details: reportsError.message,
      });
    }

    // Fetch listing details for each report
    const listingIds = [...new Set(reports?.map((r) => r.listing_id) || [])];
    let listingsMap: Record<string, { title?: string; address?: string }> = {};

    if (listingIds.length > 0) {
      const { data: listings, error: listingsError } = await supa
        .from("listings")
        .select("id, title, address")
        .in("id", listingIds);

      if (!listingsError && listings) {
        listingsMap = listings.reduce(
          (acc, listing) => {
            acc[listing.id] = {
              title: listing.title || undefined,
              address: listing.address || undefined,
            };
            return acc;
          },
          {} as Record<string, { title?: string; address?: string }>,
        );
      }
    }

    // Combine reports with listing details
    const reportsWithDetails = (reports || []).map((report) => ({
      ...report,
      listing_title: listingsMap[report.listing_id]?.title,
      listing_address: listingsMap[report.listing_id]?.address,
    }));

    return res.json({
      ok: true,
      reports: reportsWithDetails,
      count: reportsWithDetails.length,
    });
  } catch (e: unknown) {
    console.error("Admin reports error:", e);
    const errorMessage = e instanceof Error ? e.message : "Unhandled error";
    return res.status(500).json({
      ok: false,
      error: errorMessage,
    });
  }
};
