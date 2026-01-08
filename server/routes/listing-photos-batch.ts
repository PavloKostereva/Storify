import { createClient } from "@supabase/supabase-js";
import { Router } from "express";
import "dotenv/config";

const router = Router();

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Supabase URL or Service Key is not defined.");
}

const supa = createClient(SUPABASE_URL as string, SERVICE_KEY as string, {
  auth: { persistSession: false },
});

router.post("/", async (req, res) => {
  try {
    const { paths } = req.body;

    if (!Array.isArray(paths)) {
      return res.status(400).json({ error: "Paths must be an array" });
    }

    const bucket = "listing-photos-private";
    const results = {};

    // Process all paths in parallel
    const promises = paths.map(async (path) => {
      try {
        // Check if file exists
        const { data: fileData, error: downloadError } = await supa.storage
          .from(bucket)
          .download(path);

        if (downloadError || !fileData) {
          return { path, url: "/placeholder.svg", placeholder: true };
        }

        // Create signed URL with longer expiry (24 hours) for private photos
        const { data: signedData, error } = await supa.storage
          .from(bucket)
          .createSignedUrl(path, 24 * 60 * 60); // 24 hours expiry

        if (error) {
          return { path, url: "/placeholder.svg", placeholder: true };
        }

        return { path, url: signedData.signedUrl, placeholder: false };
      } catch {
        return { path, url: "/placeholder.svg", placeholder: true };
      }
    });

    const responses = await Promise.all(promises);

    // Convert to object for easy lookup
    responses.forEach(({ path, url, placeholder }) => {
      results[path] = { url, placeholder };
    });

    res.json({ ok: true, results });
  } catch (e: unknown) {
    console.error("Batch listing photos error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: errorMessage });
  }
});

export default router;
