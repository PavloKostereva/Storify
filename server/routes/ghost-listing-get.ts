import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";
import { GhostListingResponse } from "@shared/api";

export const handleGetGhostListing: RequestHandler = async (req, res) => {
  try {
    const { token } = req.params;

    if (!token) {
      return res.status(400).json({
        error: true,
        message: "Token is required",
        code: "MISSING_TOKEN",
      });
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({
        error: true,
        message: "Service not configured",
        code: "SERVICE_ERROR",
      });
    }

    // Query ghost_listings table by claim_token
    const { data: ghostListing, error } = await supabaseService
      .from("ghost_listings")
      .select("*")
      .eq("claim_token", token)
      .maybeSingle();

    if (error) {
      console.error("Error fetching ghost listing:", error);
      return res.status(500).json({
        error: true,
        message: "Failed to fetch listing",
        code: "DATABASE_ERROR",
      });
    }

    if (!ghostListing) {
      return res.status(404).json({
        error: true,
        message: "Listing not found or invalid token",
        code: "NOT_FOUND",
      });
    }

    // Check if token is expired
    const expiresAt = ghostListing.expires_at
      ? new Date(ghostListing.expires_at)
      : null;
    const now = new Date();

    if (expiresAt && now > expiresAt) {
      return res.status(410).json({
        error: true,
        message: "This claim link has expired",
        code: "EXPIRED",
        expiresAt: expiresAt.toISOString(),
      });
    }

    // Check if already claimed
    if (ghostListing.status === "claimed") {
      return res.status(409).json({
        error: true,
        message: "This listing has already been claimed",
        code: "ALREADY_CLAIMED",
      });
    }

    // Map database fields to API response
    const response: GhostListingResponse = {
      id: ghostListing.id,
      title: ghostListing.title || "",
      description: ghostListing.description || "",
      originalPrice: ghostListing.original_price || "",
      size: ghostListing.size || undefined,
      location: ghostListing.location || "",
      originalImageUrl: ghostListing.original_image_url || undefined,
      sellerEmail: ghostListing.seller_email || undefined,
      sourcePlatform: ghostListing.source_platform || undefined,
      status: ghostListing.status || "pending_claim",
      expiresAt: expiresAt
        ? expiresAt.toISOString()
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // Default 7 days if not set
    };

    res.json(response);
  } catch (error: unknown) {
    console.error("Error in handleGetGhostListing:", error);
    res.status(500).json({
      error: true,
      message: "Internal server error",
      code: "INTERNAL_ERROR",
      details: error instanceof Error ? error.message : String(error),
    });
  }
};
