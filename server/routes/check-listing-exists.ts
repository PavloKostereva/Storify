import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

export const checkListingExists: RequestHandler = async (req, res) => {
  try {
    const { listingId } = req.params;

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({ error: "Service not configured" });
    }

    console.log("🔥 Checking if listing exists:", listingId);

    // Check if listing exists
    const { data: listing, error: listingError } = await supabaseService
      .from("listings")
      .select("id, title, created_at")
      .eq("id", listingId)
      .single();

    console.log("🔥 Listing check result:", {
      listing,
      error: listingError?.message,
    });

    if (listingError) {
      return res.json({
        listingId,
        exists: false,
        error: listingError.message,
        code: listingError.code,
      });
    }

    res.json({
      listingId,
      exists: true,
      listing: listing,
    });
  } catch (error) {
    console.error("Error in checkListingExists:", error);
    res
      .status(500)
      .json({ error: "Internal server error", details: error.message });
  }
};
