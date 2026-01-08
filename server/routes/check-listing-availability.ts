import type { RequestHandler } from "express";

// Helper function to calculate booking end date
function calculateEndDate(startDate: Date, durationDays: number): Date {
  const end = new Date(startDate);
  end.setDate(end.getDate() + Math.max(1, durationDays));
  return end;
}

// Helper function to check if two date ranges overlap
function datesOverlap(
  start1: Date,
  end1: Date,
  start2: Date,
  end2: Date,
): boolean {
  return start1 < end2 && start2 < end1;
}

// Helper function to check if a booking is active
function isBookingActive(
  cycle: string | null,
  duration: string | null,
): boolean {
  if (!cycle || !duration) return false;
  try {
    const start = new Date(cycle);
    if (isNaN(start.getTime())) return false;
    const days = Number(duration) || 0;
    if (days <= 0) return false;
    const end = calculateEndDate(start, days);
    const now = new Date();
    return end > now;
  } catch {
    return false;
  }
}

export const handleCheckListingAvailability: RequestHandler = async (
  req,
  res,
) => {
  try {
    const listingId = req.query.listingId as string;
    const startDateParam = req.query.start_date as string;
    const durationParam = req.query.duration as string;

    if (!listingId) {
      return res.status(400).json({
        available: false,
        error: "Missing listingId parameter",
      });
    }

    if (!startDateParam || !durationParam) {
      return res.status(400).json({
        available: false,
        error: "Missing start_date or duration parameter",
      });
    }

    const startDate = new Date(startDateParam);
    if (isNaN(startDate.getTime())) {
      return res.status(400).json({
        available: false,
        error: "Invalid start_date format",
      });
    }

    const duration = Number(durationParam);
    if (!Number.isFinite(duration) || duration <= 0) {
      return res.status(400).json({
        available: false,
        error: "Invalid duration",
      });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({
        available: false,
        error: "Supabase not configured",
      });
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Get all bookings for this listing
    const { data: existingBookings, error: bookingsError } = await supa
      .from("checkout_bookings")
      .select("cycle, duration, listing_id")
      .eq("listing_id", listingId);

    if (bookingsError) {
      console.error("Error fetching bookings:", bookingsError);
      return res.status(500).json({
        available: false,
        error: "Failed to check availability",
      });
    }

    if (!existingBookings || existingBookings.length === 0) {
      return res.json({ available: true });
    }

    const bookingEndDate = calculateEndDate(startDate, duration);

    // Check for overlapping active bookings
    for (const booking of existingBookings) {
      if (!isBookingActive(booking.cycle, booking.duration)) {
        continue; // Skip inactive bookings
      }

      try {
        const existingStart = new Date(booking.cycle!);
        const existingDuration = Number(booking.duration) || 0;
        if (existingDuration <= 0) continue;

        const existingEnd = calculateEndDate(existingStart, existingDuration);

        // Check if dates overlap
        if (
          datesOverlap(startDate, bookingEndDate, existingStart, existingEnd)
        ) {
          return res.json({
            available: false,
            conflict: {
              start: existingStart.toISOString(),
              end: existingEnd.toISOString(),
            },
          });
        }
      } catch (e) {
        console.warn("Error checking booking conflict:", e);
        // Continue checking other bookings
      }
    }

    return res.json({ available: true });
  } catch (e: unknown) {
    console.error("Check availability error:", e);
    return res.status(500).json({
      available: false,
      error: e instanceof Error ? e.message : String(e),
    });
  }
};
