import type { RequestHandler } from "express";

export const handleUploadListingPhotos: RequestHandler = async (req, res) => {
  try {
    const { listing_id, photos } = req.body || {};

    console.log("Upload listing photos request:", { listing_id, photos });

    if (!listing_id || !photos || !Array.isArray(photos)) {
      return res
        .status(400)
        .json({ error: "Missing listing_id or photos array" });
    }

    if (
      !process.env.SUPABASE_SERVICE_ROLE &&
      !process.env.SUPABASE_SERVICE_KEY
    ) {
      return res
        .status(500)
        .json({ error: "Missing SUPABASE_SERVICE_ROLE on server" });
    }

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

    // Ensure photos is an array before stringifying
    let photosToSave = photos;
    if (typeof photos === "string") {
      // If it's already a string, try to parse it first
      try {
        photosToSave = JSON.parse(photos);
      } catch {
        // If parsing fails, treat it as invalid
        return res.status(400).json({ error: "Invalid photos format" });
      }
    }

    // Only stringify if it's an array
    const photosValue = Array.isArray(photosToSave)
      ? JSON.stringify(photosToSave)
      : photosToSave;

    const { data, error } = await supa
      .from("listings")
      .update({
        photos: photosValue,
      })
      .eq("id", listing_id)
      .select()
      .single();

    if (error) {
      console.error("Database update error:", error);
      return res.status(500).json({
        error: "Failed to save photos",
        details: error.message,
        code: error.code,
      });
    }

    return res.json({
      ok: true,
      photos: photos,
      listing: data,
    });
  } catch (e) {
    console.error("Upload listing photos error:", e);
    return res.status(500).json({ error: "Server error" });
  }
};
