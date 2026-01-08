import { RequestHandler } from "express";
import { getSupabase } from "../lib/supabase";

export const getFavorites: RequestHandler = async (req, res) => {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      return res.status(500).json({ error: "Database not configured" });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ error: "Missing or invalid authorization header" });
    }

    const token = authHeader.substring(7);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);
    if (authError || !user?.id) {
      return res.status(401).json({ error: "Invalid token" });
    }

    const { data: favorites, error } = await supabase
      .from("customer_favorites")
      .select(
        `
        listing_id,
        created_at,
        listings (
          id,
          title,
          address,
          price,
          sqm,
          photos,
          created_at
        )
      `,
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching favorites:", error);
      return res.status(500).json({ error: "Failed to fetch favorites" });
    }

    const transformedFavorites = (favorites || [])
      .map((fav: any) => {
        const listing = Array.isArray(fav.listings)
          ? fav.listings[0]
          : fav.listings;

        if (!listing || !listing.id) {
          return null;
        }

        return {
          id: listing.id,
          title: listing.title,
          address: listing.address,
          price: listing.price,
          sqm: listing.sqm,
          photos: listing.photos,
          created_at: listing.created_at,
          favorited_at: fav.created_at,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    res.json(transformedFavorites);
  } catch (error) {
    console.error("Error in getFavorites:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Add listing to favorites (using user_id)
export const addToFavorites: RequestHandler = async (req, res) => {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      return res.status(500).json({ error: "Database not configured" });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ error: "Missing or invalid authorization header" });
    }

    const token = authHeader.substring(7);

    // Verify the token and get user info
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);
    if (authError || !user?.id || !user?.email) {
      return res.status(401).json({ error: "Invalid token" });
    }

    const { listingId } = req.body;
    if (!listingId) {
      return res.status(400).json({ error: "listingId is required" });
    }

    // Check if listing exists
    const { data: listing, error: listingError } = await supabase
      .from("listings")
      .select("id")
      .eq("id", listingId)
      .single();

    if (listingError || !listing) {
      return res.status(404).json({ error: "Listing not found" });
    }

    // Add to favorites (using upsert to handle duplicates gracefully)
    const { error } = await supabase.from("customer_favorites").upsert(
      {
        user_id: user.id,
        customer_email: user.email,
        listing_id: listingId,
      },
      {
        onConflict: "user_id,listing_id",
      },
    );

    if (error) {
      console.error("Error adding to favorites:", error);
      return res.status(500).json({ error: "Failed to add to favorites" });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Error in addToFavorites:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Remove listing from favorites (using user_id)
export const removeFromFavorites: RequestHandler = async (req, res) => {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      return res.status(500).json({ error: "Database not configured" });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ error: "Missing or invalid authorization header" });
    }

    const token = authHeader.substring(7);

    // Verify the token and get user info
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);
    if (authError || !user?.id) {
      return res.status(401).json({ error: "Invalid token" });
    }

    const { listingId } = req.params;
    if (!listingId) {
      return res.status(400).json({ error: "listingId is required" });
    }

    // Remove from favorites
    const { error } = await supabase
      .from("customer_favorites")
      .delete()
      .eq("user_id", user.id)
      .eq("listing_id", listingId);

    if (error) {
      console.error("Error removing from favorites:", error);
      return res.status(500).json({ error: "Failed to remove from favorites" });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Error in removeFromFavorites:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Check if listing is favorited (using user_id)
export const isFavorite: RequestHandler = async (req, res) => {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      return res.status(500).json({ error: "Database not configured" });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ error: "Missing or invalid authorization header" });
    }

    const token = authHeader.substring(7);

    // Verify the token and get user info
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);
    if (authError || !user?.id) {
      return res.status(401).json({ error: "Invalid token" });
    }

    const { listingId } = req.params;
    if (!listingId) {
      return res.status(400).json({ error: "listingId is required" });
    }

    // Check if listing is in favorites
    const { data, error } = await supabase
      .from("customer_favorites")
      .select("id")
      .eq("user_id", user.id)
      .eq("listing_id", listingId)
      .single();

    if (error && error.code !== "PGRST116") {
      // PGRST116 is "not found" error
      console.error("Error checking favorite status:", error);
      return res.status(500).json({ error: "Failed to check favorite status" });
    }

    res.json({ isFavorite: !!data });
  } catch (error) {
    console.error("Error in isFavorite:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
