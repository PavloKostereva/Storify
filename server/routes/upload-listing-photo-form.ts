import type { RequestHandler } from "express";
import multer from "multer";

interface SupabaseStorage {
  getBucket?: (bucket: string) => Promise<{
    data: { name: string } | null;
    error: { message: string } | null;
  }>;
  listBuckets?: () => Promise<{
    data: Array<{ name: string }> | null;
    error: { message: string } | null;
  }>;
  createBucket?: (
    bucket: string,
    options: { public: boolean; fileSizeLimit: string },
  ) => Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
}

interface SupabaseClientWithStorage {
  storage: SupabaseStorage & {
    from: (bucket: string) => {
      upload: (
        path: string,
        buffer: Buffer,
        options: { contentType: string; upsert: boolean },
      ) => Promise<{
        data: { path: string } | null;
        error: { message: string } | null;
      }>;
      createSignedUrl: (
        path: string,
        expiresSeconds: number,
      ) => Promise<{
        data: { signedUrl: string } | null;
        error: { message: string } | null;
      }>;
    };
  };
}

interface StorageBucket {
  name: string;
}

// Configure multer for memory storage
const upload = multer({ storage: multer.memoryStorage() });

export const handleUploadListingPhotoForm: RequestHandler = async (
  req,
  res,
) => {
  try {
    // Use multer to parse the form data
    upload.single("file")(req, res, async (err) => {
      if (err) {
        console.error("Multer error:", err);
        return res.status(400).json({ error: "File upload error" });
      }

      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: "No file provided" });
      }

      // Basic validation
      if (!file.mimetype.startsWith("image/")) {
        return res.status(400).json({ error: "Invalid file type" });
      }

      const MAX_BYTES = 6 * 1024 * 1024; // 6MB
      if (file.size > MAX_BYTES) {
        return res.status(400).json({ error: "File too large" });
      }

      if (
        !process.env.SUPABASE_SERVICE_ROLE &&
        !process.env.SUPABASE_SERVICE_KEY
      ) {
        return res
          .status(500)
          .json({ error: "Missing SUPABASE_SERVICE_ROLE on server" });
      }

      const SUPA_URL =
        process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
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
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${Date.now()}_${safeName}`;

      // Ensure bucket exists
      async function ensureBucketExists() {
        try {
          const storageClient = supa as unknown as SupabaseClientWithStorage;
          if (storageClient.storage.getBucket) {
            const { data: info } =
              await storageClient.storage.getBucket(bucket);
            if (info) return true;
          }
        } catch {}
        try {
          const storageClient = supa as unknown as SupabaseClientWithStorage;
          const storage = storageClient.storage;
          if (!storage?.listBuckets) return false;
          const { data: allBuckets } = await storage.listBuckets();
          if (
            Array.isArray(allBuckets) &&
            allBuckets.some((b: StorageBucket) => b.name === bucket)
          ) {
            return true;
          }
        } catch {}
        try {
          const storageClient = supa as unknown as SupabaseClientWithStorage;
          if (storageClient.storage.createBucket) {
            const { error: createErr } =
              await storageClient.storage.createBucket(bucket, {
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

      // Upload file buffer
      let uploadResult = await supa.storage
        .from(bucket)
        .upload(path, file.buffer, {
          contentType: file.mimetype,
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
        uploadResult = await supa.storage
          .from(bucket)
          .upload(path, file.buffer, {
            contentType: file.mimetype,
            upsert: false,
          });
      }

      if (uploadResult.error) {
        console.error("Supabase upload error", uploadResult.error);
        const msg = String(uploadResult.error?.message || "Upload failed");
        return res.status(500).json({ error: msg });
      }

      // Create signed URL for preview (1 hour)
      // Use 24 hour expiry for private photos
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
    });
  } catch (e: unknown) {
    console.error("Upload listing photo form error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
