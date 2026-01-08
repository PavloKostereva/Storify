import type { RequestHandler } from "express";

export const handleFindBooking: RequestHandler = async (req, res) => {
  try {
    const bookingId = req.query.bookingId as string;
    if (!bookingId) {
      return res.status(400).json({ error: "Missing bookingId parameter" });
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

    // Find booking by ID
    const { data: booking, error: bookingError } = await supa
      .from("checkout_bookings")
      .select("*")
      .eq("id", bookingId)
      .single();

    if (bookingError) {
      return res
        .status(404)
        .json({ error: "Booking not found", details: bookingError.message });
    }

    // Get listing details
    const { data: listing, error: listingError } = await supa
      .from("listings")
      .select("*")
      .eq("id", booking.listing_id)
      .single();

    return res.json({
      success: true,
      booking,
      listing: listing || null,
      listingError: listingError?.message || null,
    });
  } catch (e: unknown) {
    console.error("Find booking error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
