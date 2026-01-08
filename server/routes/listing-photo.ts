import type { RequestHandler } from "express";

export const handleListingPhoto: RequestHandler = async (req, res) => {
  try {
    const path =
      (req.query.path as string) ||
      (req.body &&
      typeof req.body === "object" &&
      req.body !== null &&
      "path" in req.body
        ? (req.body as { path?: string }).path
        : undefined);
    if (
      !path ||
      path === "undefined" ||
      path === "null" ||
      path.trim() === ""
    ) {
      return res
        .status(400)
        .json({ error: "Missing or invalid path parameter" });
    }
    // Use longer expiry for private photos (24 hours) since they're stored in state
    const expires =
      Number(req.query.expires || req.body?.expires) || 24 * 60 * 60; // default 24h

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    if (!SUPA_URL || !SERVICE_KEY)
      return res.status(500).json({ error: "Supabase not configured" });

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const bucket = "listing-photos-private";

    try {
      const { data: fileData, error: downloadError } = await supa.storage
        .from(bucket)
        .download(path);

      if (downloadError || !fileData) {
        console.warn(
          `Listing photo not found or download error: ${path}`,
          downloadError?.message || "File not found",
        );
        return res.json({
          ok: true,
          url: "/placeholder.svg",
          placeholder: true,
        });
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      console.warn(`Listing photo download exception: ${path}`, errorMessage);
      return res.json({
        ok: true,
        url: "/placeholder.svg",
        placeholder: true,
      });
    }

    const { data: signedData, error } = await supa.storage
      .from(bucket)
      .createSignedUrl(path, expires);
    if (error) {
      console.error(
        `Failed to create signed URL for: ${path}`,
        error.message || error,
      );
      return res.json({
        ok: true,
        url: "/placeholder.svg",
        placeholder: true,
      });
    }

    if (!signedData || !signedData.signedUrl) {
      console.error(`Signed URL data is missing for: ${path}`);
      return res.json({
        ok: true,
        url: "/placeholder.svg",
        placeholder: true,
      });
    }

    return res.json({ ok: true, url: signedData.signedUrl });
  } catch (e: unknown) {
    console.error("Listing photo signed URL error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
