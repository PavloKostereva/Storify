import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";
import crypto from "crypto";

/**
 * Create a ghost listing from scraped data (Gumtree, eBay, Facebook, etc.)
 *
 * Expected body:
 * {
 *   title: string (required)
 *   description?: string
 *   originalPrice: string (e.g., "£45pw", "£100/month")
 *   size?: string (e.g., "16FT long by 8FT wide")
 *   location: string (required)
 *   originalImageUrl?: string
 *   sellerEmail: string (required) - email of the seller from scraped data
 *   sellerName?: string - name of the seller
 *   sourcePlatform: string (required) - "gumtree", "ebay", "facebook", etc.
 *   expiresInDays?: number - how many days until claim token expires (default: 30)
 * }
 */
export const handleCreateGhostListing: RequestHandler = async (req, res) => {
  try {
    const {
      title,
      description,
      originalPrice,
      size,
      location,
      originalImageUrl,
      sellerEmail,
      sellerName: _sellerName,
      sourcePlatform,
      expiresInDays = 30,
    } = req.body;

    // Validation
    if (!title || typeof title !== "string" || title.trim() === "") {
      return res.status(400).json({
        ok: false,
        error: "Title is required",
      });
    }

    if (!location || typeof location !== "string" || location.trim() === "") {
      return res.status(400).json({
        ok: false,
        error: "Location is required",
      });
    }

    if (
      !sellerEmail ||
      typeof sellerEmail !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sellerEmail)
    ) {
      return res.status(400).json({
        ok: false,
        error: "Valid seller email is required",
      });
    }

    if (!sourcePlatform || typeof sourcePlatform !== "string") {
      return res.status(400).json({
        ok: false,
        error:
          "Source platform is required (e.g., 'gumtree', 'ebay', 'facebook')",
      });
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured",
      });
    }

    // Generate unique claim token
    // Format: random 16-character alphanumeric string
    const claimToken = crypto
      .randomBytes(12)
      .toString("base64url")
      .replace(/[^a-zA-Z0-9]/g, "")
      .substring(0, 16);

    // Calculate expiration date
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (expiresInDays || 30));

    // Check if a ghost listing already exists for this seller email and source
    // This prevents duplicate ghost listings for the same scraped listing
    const { data: existing } = await supabaseService
      .from("ghost_listings")
      .select("id, claim_token, status")
      .eq("seller_email", sellerEmail.toLowerCase().trim())
      .eq("source_platform", sourcePlatform.toLowerCase())
      .eq("title", title.trim())
      .maybeSingle();

    if (existing && existing.status === "pending_claim") {
      // Return existing ghost listing instead of creating duplicate
      return res.json({
        ok: true,
        message: "Ghost listing already exists for this scraped listing",
        ghostListing: {
          id: existing.id,
          claimToken: existing.claim_token,
          claimUrl: `${req.protocol}://${req.get("host")}/claim/${existing.claim_token}`,
        },
      });
    }

    // Insert ghost listing
    const { data: ghostListing, error } = await supabaseService
      .from("ghost_listings")
      .insert({
        claim_token: claimToken,
        title: title.trim(),
        description: description?.trim() || null,
        original_price: originalPrice?.trim() || null,
        size: size?.trim() || null,
        location: location.trim(),
        original_image_url: originalImageUrl?.trim() || null,
        seller_email: sellerEmail.toLowerCase().trim(),
        source_platform: sourcePlatform.toLowerCase(),
        status: "pending_claim",
        expires_at: expiresAt.toISOString(),
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating ghost listing:", error);
      return res.status(500).json({
        ok: false,
        error: "Failed to create ghost listing",
        details: error.message,
      });
    }

    // Generate claim URL
    const claimUrl = `${req.protocol}://${req.get("host")}/claim/${claimToken}`;

    res.json({
      ok: true,
      message: "Ghost listing created successfully",
      ghostListing: {
        id: ghostListing.id,
        claimToken: claimToken,
        claimUrl: claimUrl,
        expiresAt: expiresAt.toISOString(),
      },
    });
  } catch (error: unknown) {
    console.error("Error in handleCreateGhostListing:", error);
    res.status(500).json({
      ok: false,
      error: "Internal server error",
      details: error instanceof Error ? error.message : String(error),
    });
  }
};
