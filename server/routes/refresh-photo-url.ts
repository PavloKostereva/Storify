import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleRefreshPhotoUrl: RequestHandler = async (req, res) => {
  try {
    const { file } = req.query;

    if (!file || typeof file !== "string") {
      return res.status(400).json({ error: "Missing file parameter" });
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

    // Generate a new signed URL for the file with longer expiry
    const { data, error } = await supa.storage
      .from("listing-photos-private")
      .createSignedUrl(file, 24 * 60 * 60); // 24 hours expiry

    if (error) {
      console.error("Error creating signed URL:", error);
      return res.status(500).json({
        error: "Failed to create signed URL",
        details: error.message,
      });
    }

    return res.json({
      ok: true,
      url: data.signedUrl,
    });
  } catch (e: unknown) {
    console.error("Refresh photo URL server error:", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ ok: false, error: errorMessage });
  }
};
