import type { RequestHandler } from "express";

export const handleUploadListingPhoto: RequestHandler = async (req, res) => {
  try {
    const { filename, mime, data } = req.body || {};
    if (!filename || !data || !mime)
      return res.status(400).json({ error: "Missing file payload" });
    if (!process.env.SUPABASE_SERVICE_ROLE && !process.env.SUPABASE_SERVICE_KEY)
      return res
        .status(500)
        .json({ error: "Missing SUPABASE_SERVICE_ROLE on server" });

    // Basic validation
    if (!mime.startsWith("image/"))
      return res.status(400).json({ error: "Invalid mime type" });

    // Decode base64
    let raw = data as string;
    // strip data URL prefix if present
    const idx = raw.indexOf("base64,");
    if (idx >= 0) raw = raw.slice(idx + 7);
    const buf = Buffer.from(raw, "base64");
    const MAX_BYTES = 6 * 1024 * 1024; // 6MB
    if (buf.length > MAX_BYTES)
      return res.status(400).json({ error: "File too large" });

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
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${Date.now()}_${safeName}`;

    // Ensure bucket exists (private) then upload
    async function ensureBucketExists() {
      interface StorageBucket {
        name: string;
        [key: string]: unknown;
      }
      interface SupabaseStorage {
        getBucket?: (name: string) => Promise<{ data: StorageBucket | null }>;
        listBuckets?: () => Promise<{ data: StorageBucket[] | null }>;
        createBucket?: (
          name: string,
          options: { public: boolean; fileSizeLimit: string },
        ) => Promise<{ error: { message?: string } | null }>;
      }
      const storage = supa.storage as unknown as SupabaseStorage;
      try {
        if (storage.getBucket) {
          const { data: info } = await storage.getBucket(bucket);
          if (info) return true;
        }
      } catch {}
      try {
        if (!storage?.listBuckets) return false;
        const { data: allBuckets } = await storage.listBuckets();
        if (
          Array.isArray(allBuckets) &&
          allBuckets.some((b: StorageBucket) => b.name === bucket)
        )
          return true;
      } catch {}
      try {
        if (storage.createBucket) {
          const { error: createErr } = await storage.createBucket(bucket, {
            public: false,
            fileSizeLimit: `${6 * 1024 * 1024}`,
          });
          if (createErr) {
            console.warn("Could not create storage bucket", createErr);
          }
        }
      } catch (e) {
        console.warn("Create bucket threw", e);
      }
      return true;
    }

    await ensureBucketExists();

    // Upload buffer
    let uploadResult = await supa.storage.from(bucket).upload(path, buf, {
      contentType: mime,
      upsert: false,
    });
    if (
      uploadResult.error &&
      /not found|does not exist/i.test(
        String(uploadResult.error?.message || ""),
      )
    ) {
      // Retry once after ensuring bucket
      await ensureBucketExists();
      uploadResult = await supa.storage.from(bucket).upload(path, buf, {
        contentType: mime,
        upsert: false,
      });
    }
    if (uploadResult.error) {
      console.error("Supabase upload error", uploadResult.error);
      const msg = String(uploadResult.error?.message || "Upload failed");
      return res.status(500).json({ error: msg });
    }

    // Create signed URL for preview (24 hours for private photos)
    const expiresSeconds = 24 * 60 * 60;
    const { data: signedData, error: signedErr } = await supa.storage
      .from(bucket)
      .createSignedUrl(path, expiresSeconds);
    if (signedErr) {
      console.error("Signed url error", signedErr);
      return res
        .status(500)
        .json({ error: "Uploaded but failed to create signed URL" });
    }

    return res.json({ ok: true, path, url: signedData.signedUrl });
  } catch (e: unknown) {
    console.error("Upload listing photo error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
