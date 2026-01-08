import type { RequestHandler } from "express";

export const handleUploadFacilityPhoto: RequestHandler = async (req, res) => {
  try {
    const { facility_id, unit_id, caption, is_primary, filename, mime, data } =
      req.body || {};

    if (!facility_id || !filename || !data || !mime) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    if (
      !process.env.SUPABASE_SERVICE_ROLE &&
      !process.env.SUPABASE_SERVICE_KEY
    ) {
      return res
        .status(500)
        .json({ error: "Missing SUPABASE_SERVICE_ROLE on server" });
    }

    // Basic validation
    if (!mime.startsWith("image/")) {
      return res.status(400).json({ error: "Invalid mime type" });
    }

    // Decode base64
    let raw = data as string;
    const idx = raw.indexOf("base64,");
    if (idx >= 0) raw = raw.slice(idx + 7);
    const buf = Buffer.from(raw, "base64");
    const MAX_BYTES = 6 * 1024 * 1024; // 6MB
    if (buf.length > MAX_BYTES) {
      return res.status(400).json({ error: "File too large" });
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

    const bucket = "listing-photos-private";
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `facility_photos/${facility_id}/${Date.now()}_${safeName}`;

    // Upload to storage
    const { data: uploadData, error: uploadError } = await supa.storage
      .from(bucket)
      .upload(path, buf, {
        contentType: mime,
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return res.status(500).json({ error: "Failed to upload to storage" });
    }

    // Get signed URL for preview (24 hours for private photos)
    const { data: signedUrlData } = await supa.storage
      .from(bucket)
      .createSignedUrl(path, 24 * 60 * 60); // 24 hours

    // Get user ID from auth header
    const authHeader = req.headers.authorization;
    let uploadedBy = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const token = authHeader.substring(7);
        const userClient = createClient(
          SUPA_URL,
          process.env.VITE_SUPABASE_ANON_KEY!,
          {
            global: {
              headers: { Authorization: authHeader },
            },
          },
        );
        const {
          data: { user },
        } = await userClient.auth.getUser(token);
        uploadedBy = user?.id;
      } catch (e) {
        console.warn("Failed to get user from token:", e);
      }
    }

    // Insert into facility_photos table
    const { data: photoData, error: insertError } = await supa
      .from("facility_photos")
      .insert({
        facility_id: facility_id,
        unit_id: unit_id || null,
        photo_url: uploadData.path,
        caption: caption || null,
        is_primary: Boolean(is_primary),
        uploaded_by: uploadedBy || "00000000-0000-0000-0000-000000000000", // Fallback UUID
      })
      .select()
      .single();

    if (insertError) {
      console.error("Database insert error:", insertError);
      console.error("Insert data:", {
        facility_id,
        unit_id: unit_id || null,
        photo_url: uploadData.path,
        caption: caption || null,
        is_primary: Boolean(is_primary),
        uploaded_by: uploadedBy || "00000000-0000-0000-0000-000000000000",
      });
      return res.status(500).json({
        error: "Failed to save photo metadata",
        details: insertError.message,
        code: insertError.code,
      });
    }

    return res.json({
      ok: true,
      photo: {
        id: photoData.id,
        url: signedUrlData?.signedUrl || "",
        path: uploadData.path,
        caption: photoData.caption,
        is_primary: photoData.is_primary,
      },
    });
  } catch (e: unknown) {
    console.error("Upload facility photo error:", e);
    return res.status(500).json({ error: "Server error" });
  }
};

export const handleGetFacilityPhotos: RequestHandler = async (req, res) => {
  try {
    const { facility_id } = req.params;

    if (!facility_id) {
      return res.status(400).json({ error: "facility_id required" });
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

    // Get photos from facility_photos table
    const { data: photos, error } = await supa
      .from("facility_photos")
      .select("*")
      .eq("facility_id", facility_id)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Database query error:", error);
      return res.status(500).json({ error: "Failed to fetch photos" });
    }

    // Generate signed URLs for each photo
    const photosWithUrls = await Promise.all(
      (photos || []).map(async (photo) => {
        const { data: signedUrlData } = await supa.storage
          .from("listing-photos-private")
          .createSignedUrl(photo.photo_url, 24 * 60 * 60); // 24 hours

        return {
          id: photo.id,
          url: signedUrlData?.signedUrl || "",
          path: photo.photo_url,
          caption: photo.caption,
          is_primary: photo.is_primary,
          created_at: photo.created_at,
        };
      }),
    );

    return res.json({ ok: true, photos: photosWithUrls });
  } catch (e: unknown) {
    console.error("Get facility photos error:", e);
    return res.status(500).json({ error: "Server error" });
  }
};

export const handleDeleteFacilityPhoto: RequestHandler = async (req, res) => {
  try {
    const { photo_id } = req.params;

    if (!photo_id) {
      return res.status(400).json({ error: "photo_id required" });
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

    // Get photo info first
    const { data: photo, error: fetchError } = await supa
      .from("facility_photos")
      .select("photo_url")
      .eq("id", photo_id)
      .single();

    if (fetchError || !photo) {
      return res.status(404).json({ error: "Photo not found" });
    }

    // Delete from storage
    const { error: storageError } = await supa.storage
      .from("listing-photos-private")
      .remove([photo.photo_url]);

    if (storageError) {
      console.warn("Failed to delete from storage:", storageError);
    }

    // Delete from database
    const { error: deleteError } = await supa
      .from("facility_photos")
      .delete()
      .eq("id", photo_id);

    if (deleteError) {
      console.error("Database delete error:", deleteError);
      return res.status(500).json({ error: "Failed to delete photo" });
    }

    return res.json({ ok: true });
  } catch (e: unknown) {
    console.error("Delete facility photo error:", e);
    return res.status(500).json({ error: "Server error" });
  }
};
