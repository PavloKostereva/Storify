import type { RequestHandler } from "express";

export const handleFindBookingByTitle: RequestHandler = async (req, res) => {
  try {
    const title = req.query.title as string;
    if (!title) {
      return res.status(400).json({ error: "Missing title parameter" });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({ error: "Supabase not configured" });
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Search for booking by title (case insensitive)
    const { data: bookings, error: bookingsError } = await supa
      .from("checkout_bookings")
      .select("*")
      .ilike("title", `%${title}%`)
      .order("created_at", { ascending: false });

    if (bookingsError) {
      return res.status(500).json({ error: bookingsError.message });
    }

    // Get listing details for each booking
    const bookingsWithListings = await Promise.all(
      (bookings || []).map(async (booking) => {
        let listing = null;
        if (booking.listing_id) {
          const { data: listingData } = await supa
            .from("listings")
            .select("title, owner_email")
            .eq("id", booking.listing_id)
            .single();
          listing = listingData;
        }

        return {
          ...booking,
          listing_title: listing?.title || "Unknown",
          owner_email: listing?.owner_email || null,
        };
      }),
    );

    return res.json({
      success: true,
      bookings: bookingsWithListings,
      count: bookingsWithListings.length,
    });
  } catch (e: unknown) {
    console.error("Find booking by title error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
