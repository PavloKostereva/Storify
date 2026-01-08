import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

// Upload a photo for a listing
export const handleUploadListingPhoto: RequestHandler = async (req, res) => {
  try {
    const { listing_id, photo_url, caption, is_primary } = req.body || {};

    console.log("Upload listing photo request:", {
      listing_id,
      photo_url,
      caption,
      is_primary,
    });

    if (!listing_id || !photo_url) {
      return res.status(400).json({ error: "Missing listing_id or photo_url" });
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

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // First, check if the table exists by trying to select from it
    try {
      const { error: tableCheckError } = await supa
        .from("listing_photos")
        .select("id")
        .limit(1);

      if (tableCheckError) {
        console.error("Table check error:", tableCheckError);
        return res.status(500).json({
          error: "listing_photos table does not exist or is not accessible",
          details: tableCheckError.message,
        });
      }
    } catch (e) {
      console.error("Table check exception:", e);
      return res.status(500).json({
        error: "Failed to check listing_photos table",
        details: e instanceof Error ? e.message : String(e),
      });
    }

    // If this is set as primary, first unset any existing primary photos
    if (is_primary) {
      await supa
        .from("listing_photos")
        .update({ is_primary: false })
        .eq("listing_id", listing_id);
    }

    // Insert the new photo
    console.log("Attempting to insert into listing_photos:", {
      listing_id,
      photo_url,
      caption: caption || null,
      is_primary: is_primary || false,
      uploaded_by: null,
    });

    const { data, error } = await supa
      .from("listing_photos")
      .insert({
        listing_id,
        photo_url,
        caption: caption || null,
        is_primary: is_primary || false,
        uploaded_by: null, // Set to null instead of fallback UUID
      })
      .select()
      .single();

    console.log("Insert result:", { data, error });

    if (error) {
      console.error("Database insert error:", error);
      return res.status(500).json({
        error: "Failed to save photo",
        details: error.message,
        code: error.code,
      });
    }

    return res.json({
      ok: true,
      photo: data,
    });
  } catch (e: unknown) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.error("Upload listing photo server error:", error);
    return res.status(500).json({ ok: false, error: error.message });
  }
};

// Get all photos for a listing
export const handleGetListingPhotos: RequestHandler = async (req, res) => {
  try {
    const { listing_id } = req.params;

    console.log("Get listing photos request:", { listing_id });

    if (!listing_id) {
      return res.status(400).json({ error: "Missing listing_id" });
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

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const { data, error } = await supa
      .from("listing_photos")
      .select("*")
      .eq("listing_id", listing_id)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Database select error:", error);
      return res.status(500).json({
        error: "Failed to fetch photos",
        details: error.message,
        code: error.code,
      });
    }

    // Generate signed URLs for photos in storage
    interface ListingPhoto {
      id?: string;
      listing_id?: string;
      photo_url?: string;
      url?: string;
      caption?: string | null;
      is_primary?: boolean;
      created_at?: string;
      [key: string]: unknown;
    }

    const photosWithUrls = await Promise.all(
      (data || []).map(async (photo: ListingPhoto) => {
        // If photo_url is a storage path (starts with listing-photos-private/ or similar)
        // Generate a signed URL, otherwise use the URL as-is
        if (photo.photo_url && !photo.photo_url.startsWith("http")) {
          try {
            const { data: signedUrlData } = await supa.storage
              .from("listing-photos-private")
              .createSignedUrl(photo.photo_url, 24 * 60 * 60); // 24 hours

            return {
              ...photo,
              url: signedUrlData?.signedUrl || photo.photo_url,
              photo_url: signedUrlData?.signedUrl || photo.photo_url,
            };
          } catch (e) {
            console.warn("Failed to generate signed URL for photo:", e);
            return {
              ...photo,
              url: photo.photo_url,
            };
          }
        }
        return {
          ...photo,
          url: photo.photo_url || photo.url,
        };
      }),
    );

    return res.json({
      ok: true,
      photos: photosWithUrls || [],
    });
  } catch (e: unknown) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.error("Get listing photos server error:", error);
    return res.status(500).json({ ok: false, error: error.message });
  }
};

// Delete a photo
export const handleDeleteListingPhoto: RequestHandler = async (req, res) => {
  try {
    const { photo_id } = req.params;

    console.log("Delete listing photo request:", { photo_id });

    if (!photo_id) {
      return res.status(400).json({ error: "Missing photo_id" });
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

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // First get the photo to extract the storage path
    const { data: photo, error: fetchError } = await supa
      .from("listing_photos")
      .select("photo_url")
      .eq("id", photo_id)
      .single();

    if (fetchError) {
      console.error("Photo fetch error:", fetchError);
      return res.status(500).json({
        error: "Failed to fetch photo",
        details: fetchError.message,
      });
    }

    // Delete from database
    const { error: deleteError } = await supa
      .from("listing_photos")
      .delete()
      .eq("id", photo_id);

    if (deleteError) {
      console.error("Database delete error:", deleteError);
      return res.status(500).json({
        error: "Failed to delete photo from database",
        details: deleteError.message,
      });
    }

    // Try to delete from storage (optional, as the photo might be used elsewhere)
    try {
      if (photo?.photo_url) {
        try {
          const url = new URL(photo.photo_url);
          const path = url.pathname.split("/").pop();
          if (path) {
            await supa.storage.from("listing-photos-private").remove([path]);
          }
        } catch {
          // If URL parsing fails, try to extract path directly
          const path = photo.photo_url.split("/").pop();
          if (path) {
            await supa.storage.from("listing-photos-private").remove([path]);
          }
        }
      }
    } catch (storageError) {
      console.warn("Failed to delete from storage:", storageError);
      // Don't fail the request if storage deletion fails
    }

    return res.json({
      ok: true,
      message: "Photo deleted successfully",
    });
  } catch (e: unknown) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.error("Delete listing photo server error:", error);
    return res.status(500).json({ ok: false, error: error.message });
  }
};

// Set primary photo
export const handleSetPrimaryPhoto: RequestHandler = async (req, res) => {
  try {
    const { photo_id } = req.params;

    console.log("Set primary photo request:", { photo_id });

    if (!photo_id) {
      return res.status(400).json({ error: "Missing photo_id" });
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

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // First get the photo to get the listing_id
    const { data: photo, error: fetchError } = await supa
      .from("listing_photos")
      .select("listing_id")
      .eq("id", photo_id)
      .single();

    if (fetchError) {
      console.error("Photo fetch error:", fetchError);
      return res.status(500).json({
        error: "Failed to fetch photo",
        details: fetchError.message,
      });
    }

    // Unset all primary photos for this listing
    if (photo?.listing_id) {
      await supa
        .from("listing_photos")
        .update({ is_primary: false })
        .eq("listing_id", photo.listing_id);
    }

    // Set this photo as primary
    const { error: updateError } = await supa
      .from("listing_photos")
      .update({ is_primary: true })
      .eq("id", photo_id);

    if (updateError) {
      console.error("Database update error:", updateError);
      return res.status(500).json({
        error: "Failed to set primary photo",
        details: updateError.message,
      });
    }

    return res.json({
      ok: true,
      message: "Primary photo set successfully",
    });
  } catch (e: unknown) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.error("Set primary photo server error:", error);
    return res.status(500).json({ ok: false, error: error.message });
  }
};
