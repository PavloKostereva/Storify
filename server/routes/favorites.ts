import { RequestHandler } from "express";
import { getSupabase, getSupabaseService } from "../lib/supabase";

export const debugFavorites: RequestHandler = async (req, res) => {
  try {
    const debugInfo = {
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      hasSupabaseUrl: !!(
        process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
      ),
      hasSupabaseAnon: !!(
        process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
      ),
      hasSupabaseService: !!(
        process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY
      ),
      environmentVariables: {
        SUPABASE_URL: !!process.env.SUPABASE_URL,
        VITE_SUPABASE_URL: !!process.env.VITE_SUPABASE_URL,
        SUPABASE_ANON_KEY: !!process.env.SUPABASE_ANON_KEY,
        VITE_SUPABASE_ANON_KEY: !!process.env.VITE_SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE: !!process.env.SUPABASE_SERVICE_ROLE,
        SUPABASE_SERVICE_KEY: !!process.env.SUPABASE_SERVICE_KEY,
      },
      actualValues: {
        SUPABASE_URL: process.env.SUPABASE_URL
          ? process.env.SUPABASE_URL.substring(0, 30) + "..."
          : "undefined",
        VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL
          ? process.env.VITE_SUPABASE_URL.substring(0, 30) + "..."
          : "undefined",
        SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY
          ? process.env.SUPABASE_ANON_KEY.substring(0, 20) + "..."
          : "undefined",
        VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY
          ? process.env.VITE_SUPABASE_ANON_KEY.substring(0, 20) + "..."
          : "undefined",
      },
      headers: {
        authorization: req.headers.authorization ? "present" : "missing",
        contentType: req.headers["content-type"],
        userAgent: req.headers["user-agent"],
        origin: req.headers.origin,
      },
      body: req.body,
      method: req.method,
      url: req.url,
    };

    console.log("🔍 Debug info:", debugInfo);
    res.json(debugInfo);
  } catch (error) {
    console.error("❌ Debug error:", error);
    res.status(500).json({
      error: "Debug failed",
      details: error instanceof Error ? error.message : String(error),
    });
  }
};

export const testAuth: RequestHandler = async (req, res) => {
  try {
    console.log("🔍 testAuth called", {
      hasAuthHeader: !!req.headers.authorization,
      authHeaderPrefix: req.headers.authorization?.substring(0, 10),
    });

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

    console.log("🔍 Auth test result:", {
      hasUser: !!user,
      hasError: !!authError,
      errorMessage: authError?.message,
      errorCode: authError?.code,
      errorStatus: authError?.status,
    });

    if (authError) {
      console.error("❌ Auth test failed:", authError);
      return res.status(401).json({
        error: "Invalid token",
        details: authError.message,
        code: authError.code,
        status: authError.status,
      });
    }

    if (!user?.id) {
      console.error("❌ No user ID in test");
      return res.status(401).json({ error: "Invalid token - no user ID" });
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (error) {
    console.error("❌ Auth test error:", error);
    res.status(500).json({
      error: "Auth test failed",
      details: error instanceof Error ? error.message : String(error),
    });
  }
};

export const getFavorites: RequestHandler = async (req, res) => {
  try {
    const supabase = getSupabase();
    if (!supabase) {
      return res.status(500).json({ error: "Database not configured" });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      console.error("❌ favorites: No auth header or invalid format", {
        hasHeader: !!authHeader,
        headerPrefix: authHeader?.substring(0, 20),
      });
      return res
        .status(401)
        .json({ error: "Missing or invalid authorization header" });
    }

    const token = authHeader.substring(7);
    if (!token) {
      console.error("❌ favorites: Token is empty");
      return res.status(401).json({ error: "No auth token provided" });
    }
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError) {
      console.error("❌ favorites: Token verification failed", {
        error: authError.message,
        code: authError.code,
        status: authError.status,
      });
      return res.status(401).json({
        error: "Invalid token",
        details: authError.message,
      });
    }

    if (!user?.id) {
      console.error("❌ favorites: No user ID returned from token");
      return res.status(401).json({ error: "Invalid token - no user ID" });
    }

    // Get favorites for this user using service role client
    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({ error: "Service not configured" });
    }

    // Get favorites for this user
    const { data: userFavorites, error: favoritesError } = await supabaseService
      .from("customer_favorites")
      .select("listing_id, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (favoritesError) {
      console.error("Error fetching user favorites:", favoritesError);
      return res.status(500).json({ error: "Failed to fetch favorites" });
    }

    // Get only the listings that are in favorites (more efficient)
    const favoriteIds = userFavorites?.map((f) => f.listing_id) || [];

    const { data: allListings, error: listingsError } = await supabaseService
      .from("listings")
      .select(
        "id, title, subtitle, address, priceperday, sqm, photos, image, created_at, rating, reviews, badge, features, latitude, longitude, category, owner_email",
      )
      .in("id", favoriteIds);

    if (listingsError) {
      console.error("Error fetching listings:", listingsError);
      return res.status(500).json({ error: "Failed to fetch listings" });
    }

    // Manually join the data
    const transformedFavorites = (userFavorites || [])
      .map((fav) => {
        const listing = allListings?.find((l) => l.id === fav.listing_id);
        if (!listing) {
          return null;
        }
        return {
          id: listing.id,
          title: listing.title,
          subtitle: listing.subtitle,
          address: listing.address,
          pricePerDay: listing.priceperday,
          sqm: listing.sqm,
          photos: listing.photos,
          image: listing.image,
          rating: listing.rating || 4.8,
          reviews: listing.reviews || 0,
          badge: listing.badge,
          features: listing.features,
          latitude: listing.latitude,
          longitude: listing.longitude,
          category: listing.category,
          ownerEmail: listing.owner_email,
          created_at: listing.created_at,
          favorited_at: fav.created_at,
        };
      })
      .filter(Boolean);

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

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError) {
      return res
        .status(401)
        .json({ error: "Invalid token", details: authError.message });
    }

    if (!user?.id || !user?.email) {
      return res
        .status(401)
        .json({ error: "Invalid token - missing user data" });
    }

    const { listingId } = req.body;
    if (!listingId) {
      return res.status(400).json({ error: "listingId is required" });
    }

    const { data: listing, error: listingError } = await supabase
      .from("listings")
      .select("id, title")
      .eq("id", listingId)
      .single();

    if (listingError || !listing) {
      return res.status(404).json({ error: "Listing not found" });
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({ error: "Service not configured" });
    }

    const { data: insertedData, error } = await supabaseService
      .from("customer_favorites")
      .upsert(
        {
          user_id: user.id,
          customer_email: user.email,
          listing_id: listingId,
        },
        {
          onConflict: "user_id,listing_id",
        },
      )
      .select();

    if (error) {
      return res.status(500).json({
        error: "Failed to add to favorites",
        details: error.message,
      });
    }

    res.json({ success: true, data: insertedData });
  } catch (error) {
    console.error("Error in addToFavorites:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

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

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({ error: "Service not configured" });
    }

    const { error } = await supabaseService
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

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({ error: "Service not configured" });
    }

    const { data, error } = await supabaseService
      .from("customer_favorites")
      .select("id")
      .eq("user_id", user.id)
      .eq("listing_id", listingId)
      .single();

    if (error && error.code !== "PGRST116") {
      console.error("Error checking favorite status:", error);
      return res.status(500).json({ error: "Failed to check favorite status" });
    }

    res.json({ isFavorite: !!data });
  } catch (error) {
    console.error("Error in isFavorite:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
