import type { RequestHandler } from "express";

export const handleMigrateOldBookings: RequestHandler = async (req, res) => {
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
    const { data: allBookings, error: fetchError } = await supa
      .from("checkout_bookings")
      .select("*");

    if (fetchError) {
      console.error("Error fetching bookings:", fetchError);
      return res.status(500).json({ error: "Failed to fetch bookings" });
    }

    if (!allBookings || allBookings.length === 0) {
      return res.json({
        ok: true,
        message: "No bookings to migrate",
        updated: 0,
      });
    }

    let updated = 0;
    const updates = [];

    // Find bookings with cycle that looks like a period name instead of a date
    for (const booking of allBookings) {
      const cycle = String(booking.cycle || "").toLowerCase();

      // Check if cycle is not a valid date (e.g., "monthly", "quarterly", "yearly")
      const isDateFormat = /^\d{4}-\d{2}-\d{2}/.test(cycle);

      if (!isDateFormat && cycle) {
        // Use created_at as the start date
        const newCycle = booking.created_at || new Date().toISOString();

        updates.push({
          id: booking.id,
          cycle: newCycle,
        });

        console.log(
          `Migrating booking ${booking.confirmation_number}: cycle "${cycle}" -> "${newCycle}"`,
        );
      }
    }

    // Update bookings in batches
    if (updates.length > 0) {
      for (const update of updates) {
        const { error: updateError } = await supa
          .from("checkout_bookings")
          .update({ cycle: update.cycle })
          .eq("id", update.id);

        if (updateError) {
          console.error(`Error updating booking ${update.id}:`, updateError);
        } else {
          updated++;
        }
      }
    }

    return res.json({
      ok: true,
      message: `Migrated ${updated} bookings`,
      updated,
      total: allBookings.length,
    });
  } catch (e: unknown) {
    console.error("Migrate bookings error:", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
