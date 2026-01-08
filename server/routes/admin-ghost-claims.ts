import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

// Get all pending ghost listing claims
export const handleGetGhostClaims: RequestHandler = async (req, res) => {
  try {
    console.log("🔍 GET /api/admin/ghost-claims - Request received");

    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!ADMIN_TOKEN) {
      console.error("❌ ADMIN_TOKEN not configured");
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });
    }

    // Protect endpoint: require admin token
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
    if (!authOk) {
      console.log("❌ Unauthorized access attempt");
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    console.log("✅ Authorized, fetching ghost claims...");

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res
        .status(500)
        .json({ ok: false, error: "Service not configured" });
    }

    // Get all pending ghost listing claims with their ghost listing data
    const { data: claims, error } = await supabaseService
      .from("ghost_listing_claims")
      .select(
        `
        *,
        ghost_listings (
          id,
          claim_token,
          title,
          description,
          original_price,
          size,
          location,
          original_image_url,
          seller_email,
          source_platform,
          created_at
        )
      `,
      )
      .eq("status", "pending_approval")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching ghost claims:", error);
      return res
        .status(500)
        .json({ ok: false, error: "Failed to fetch ghost claims" });
    }

    console.log("✅ Successfully fetched ghost claims:", {
      totalClaims: claims?.length || 0,
    });

    // Ensure Content-Type is set explicitly
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    return res.json({
      ok: true,
      claims: claims || [],
      total: claims?.length || 0,
    });
  } catch (error: unknown) {
    console.error("❌ Error in handleGetGhostClaims:", error);
    let errorMessage = "Internal server error";
    let errorStack: string | undefined = undefined;
    if (error instanceof Error) {
      errorMessage = error.message;
      errorStack = error.stack;
    }
    return res.status(500).json({
      ok: false,
      error: errorMessage,
      details: errorStack,
    });
  }
};

// Helper function to parse price text to price per day (currently unused)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function parsePriceToPricePerDay(_priceText: string): number {
  if (!_priceText) return 0;

  // Remove currency symbols and whitespace
  const cleaned = _priceText.replace(/[£$€,\s]/g, "").toLowerCase();

  // Try to extract number
  const match = cleaned.match(/(\d+\.?\d*)/);
  if (!match) return 0;

  const amount = parseFloat(match[1]);
  if (isNaN(amount) || amount <= 0) return 0;

  // Determine period
  if (
    cleaned.includes("pw") ||
    cleaned.includes("perweek") ||
    cleaned.includes("/week")
  ) {
    // Per week: divide by 7 to get per day
    return Math.round((amount / 7) * 100) / 100;
  } else if (
    cleaned.includes("pm") ||
    cleaned.includes("permonth") ||
    cleaned.includes("/month") ||
    cleaned.includes("pcm")
  ) {
    // Per month: divide by 30 to get per day
    return Math.round((amount / 30) * 100) / 100;
  } else if (
    cleaned.includes("pd") ||
    cleaned.includes("perday") ||
    cleaned.includes("/day")
  ) {
    // Already per day
    return amount;
  } else {
    // Default: assume per week if contains "w", otherwise per month
    if (cleaned.includes("w")) {
      return Math.round((amount / 7) * 100) / 100;
    } else {
      return Math.round((amount / 30) * 100) / 100;
    }
  }
}

// Approve a ghost listing claim (create listing from claim)
export const handleApproveGhostClaim: RequestHandler = async (req, res) => {
  try {
    console.log(
      "🔍 POST /api/admin/ghost-claims/:id/approve - Request received",
    );

    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!ADMIN_TOKEN) {
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });
    }

    // Protect endpoint: require admin token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    const claimId = req.params.id;
    if (!claimId) {
      return res.status(400).json({
        ok: false,
        error: "Claim ID is required",
      });
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res
        .status(500)
        .json({ ok: false, error: "Service not configured" });
    }

    // Find the listing ID from the claim
    // Since listing is created immediately when claim is submitted,
    // we'll find it by matching claim.created_at with listing.created_at
    // and owner_email
    const { data: claim, error: claimError } = await supabaseService
      .from("ghost_listing_claims")
      .select("*")
      .eq("id", claimId)
      .eq("status", "pending_approval")
      .single();

    if (claimError || !claim) {
      console.error("Error fetching claim:", claimError);
      return res.status(404).json({
        ok: false,
        error: "Claim not found or already processed",
      });
    }

    const ownerEmail = claim.customer_email || null;
    if (!ownerEmail) {
      return res.status(400).json({
        ok: false,
        error: "Cannot find listing: no customer email in claim",
      });
    }

    // Find the listing created from this claim
    // Match by owner_email, status="pending", and created_at close to claim.created_at
    // Look within 5 minutes of claim creation to handle timing differences
    const claimCreatedAt = new Date(claim.created_at);
    const fiveMinutesBefore = new Date(
      claimCreatedAt.getTime() - 5 * 60 * 1000,
    );
    const fiveMinutesAfter = new Date(claimCreatedAt.getTime() + 5 * 60 * 1000);

    const { data: listings, error: listingsError } = await supabaseService
      .from("listings")
      .select("id, title, status, owner_email, created_at")
      .eq("owner_email", ownerEmail.toLowerCase())
      .eq("status", "pending")
      .gte("created_at", fiveMinutesBefore.toISOString())
      .lte("created_at", fiveMinutesAfter.toISOString())
      .order("created_at", { ascending: false })
      .limit(5); // Get listings created around the same time

    if (listingsError) {
      console.error("Error fetching listings:", listingsError);
      return res.status(500).json({
        ok: false,
        error: "Failed to find listing",
        details: listingsError.message,
      });
    }

    // Find the listing closest to claim creation time
    // Usually it's the first one (most recent)
    let listing = listings && listings.length > 0 ? listings[0] : null;

    // If no listing found within 5 minutes, try broader search (24 hours)
    if (!listing) {
      const oneDayAgo = new Date();
      oneDayAgo.setHours(oneDayAgo.getHours() - 24);

      const { data: broaderListings, error: broaderError } =
        await supabaseService
          .from("listings")
          .select("id, title, status, owner_email, created_at")
          .eq("owner_email", ownerEmail.toLowerCase())
          .eq("status", "pending")
          .gte("created_at", oneDayAgo.toISOString())
          .order("created_at", { ascending: false })
          .limit(1); // Get most recent pending listing for this email

      if (!broaderError && broaderListings && broaderListings.length > 0) {
        listing = broaderListings[0];
      }
    }

    if (!listing) {
      return res.status(404).json({
        ok: false,
        error:
          "Listing not found. It may have already been approved or rejected.",
      });
    }

    // Update listing status to approved
    const { error: updateError } = await supabaseService
      .from("listings")
      .update({ status: "approved" })
      .eq("id", listing.id)
      .eq("status", "pending") // Only update if still pending
      .select()
      .single();

    if (updateError) {
      console.error("Error updating listing status:", updateError);
      return res.status(500).json({
        ok: false,
        error: "Failed to approve listing",
        details: updateError.message,
      });
    }

    // Update claim status to approved
    const { error: claimUpdateError } = await supabaseService
      .from("ghost_listing_claims")
      .update({ status: "approved" })
      .eq("id", claimId);

    if (claimUpdateError) {
      console.error("Error updating claim status:", claimUpdateError);
      // Don't fail the request, listing was approved successfully
    }

    console.log("✅ Successfully approved ghost claim listing:", {
      claimId,
      listingId: listing.id,
      status: "approved",
    });

    return res.json({
      ok: true,
      message: "Listing approved successfully",
      listingId: listing.id,
      claimId: claimId,
    });
  } catch (error: unknown) {
    console.error("❌ Error in handleApproveGhostClaim:", error);
    let errorMessage = "Internal server error";
    let errorStack: string | undefined = undefined;
    if (error instanceof Error) {
      errorMessage = error.message;
      errorStack = error.stack;
    }
    return res.status(500).json({
      ok: false,
      error: errorMessage,
      details: errorStack,
    });
  }
};

// Reject a ghost listing claim
export const handleRejectGhostClaim: RequestHandler = async (
  req,
  res,
  _next,
) => {
  try {
    console.log(
      "🔍 POST /api/admin/ghost-claims/:id/reject - Request received",
    );

    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!ADMIN_TOKEN) {
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });
    }

    // Protect endpoint: require admin token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    const claimId = req.params.id;
    if (!claimId) {
      return res.status(400).json({
        ok: false,
        error: "Claim ID is required",
      });
    }

    const { note } = req.body as { note?: string };

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res
        .status(500)
        .json({ ok: false, error: "Service not configured" });
    }

    // Update claim status to rejected
    const { error: updateError } = await supabaseService
      .from("ghost_listing_claims")
      .update({ status: "rejected" })
      .eq("id", claimId)
      .eq("status", "pending_approval"); // Only reject if still pending

    if (updateError) {
      console.error("Error updating claim status:", updateError);
      return res.status(500).json({
        ok: false,
        error: "Failed to reject claim",
        details: updateError.message,
      });
    }

    // Optionally, you can store the rejection note in a separate table or field
    // For now, we'll just update the status

    console.log("✅ Successfully rejected ghost claim:", {
      claimId,
      note: note || "No note provided",
    });

    return res.json({
      ok: true,
      message: "Claim rejected",
      claimId: claimId,
    });
  } catch (error: unknown) {
    console.error("❌ Error in handleRejectGhostClaim:", error);
    let errorMessage = "Internal server error";
    let errorStack: string | undefined = undefined;
    if (error instanceof Error) {
      errorMessage = error.message;
      errorStack = error.stack;
    }
    return res.status(500).json({
      ok: false,
      error: errorMessage,
      details: errorStack,
    });
  }
};
