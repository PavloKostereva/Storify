import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

export const testListingsQuery: RequestHandler = async (req, res) => {
  try {
    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({ error: "Service not configured" });
    }

    const testIds = ["imp_661af24e", "imp_bedee9bc"];

    const { data: listings, error: listingsError } = await supabaseService
      .from("listings")
      .select("id, title, created_at")
      .in("id", testIds);

    // Also try to get total count
    const { count: totalCount, error: countError } = await supabaseService
      .from("listings")
      .select("*", { count: "exact", head: true });

    console.log(
      "🔥 Total listings count:",
      totalCount,
      "error:",
      countError?.message,
    );

    res.json({
      testIds,
      foundListings: listings || [],
      foundCount: listings?.length || 0,
      totalCount: totalCount || 0,
      error: listingsError?.message || null,
    });
  } catch (error) {
    console.error("Error in testListingsQuery:", error);
    res
      .status(500)
      .json({ error: "Internal server error", details: error.message });
  }
};
