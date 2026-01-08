import type { RequestHandler } from "express";

export const handleListAllBookings: RequestHandler = async (req, res) => {
  try {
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

    // Get all bookings
    const { data: bookings, error: bookingsError } = await supa
      .from("checkout_bookings")
      .select("id, email, listing_id, created_at, confirmation_number")
      .order("created_at", { ascending: false })
      .limit(20);

    if (bookingsError) {
      return res.status(500).json({ error: bookingsError.message });
    }

    // Get listing details for each booking
    const bookingsWithListings = await Promise.all(
      (bookings || []).map(async (booking) => {
        const { data: listing } = await supa
          .from("listings")
          .select("title, owner_email")
          .eq("id", booking.listing_id)
          .single();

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
    console.error("List all bookings error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
