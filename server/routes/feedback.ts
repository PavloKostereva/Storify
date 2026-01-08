import type { RequestHandler } from "express";
import fs from "fs";
import path from "path";

export const handleFeedback: RequestHandler = async (req, res) => {
  try {
    const { userEmail, rating, improvements, features, userId } = req.body as {
      userEmail: string;
      rating: number | null;
      improvements: string | null;
      features: string | null;
      userId?: string;
    };

    const email = String(userEmail || "").trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Invalid or missing email" });
    }

    if (rating !== null && rating !== undefined) {
      const ratingNum = Number(rating);
      if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 10) {
        return res.status(400).json({
          error: "Rating must be between 1 and 10",
        });
      }
    }

    if (!improvements && !features && !rating) {
      return res.status(400).json({
        error:
          "At least one field (rating, improvements, or features) must be provided",
      });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (SUPA_URL && SERVICE_KEY) {
      try {
        const { createClient } = await import("@supabase/supabase-js");
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });

        const { error: insertError } = await supa.from("feedback").insert({
          user_email: email.toLowerCase(),
          user_id: userId || null,
          rating:
            rating !== null && rating !== undefined ? Number(rating) : null,
          improvements: improvements || null,
          features: features || null,
          created_at: new Date().toISOString(),
        });

        if (!insertError) {
          return res.json({ ok: true, provider: "supabase" });
        }

        // If insert failed, log error and fall through to file storage
        console.error(
          "❌ Supabase insert failed, using file storage:",
          insertError?.message,
          insertError?.code,
        );
      } catch (supaError) {
        console.log("Supabase not available, using file storage:", supaError);
      }
    }

    try {
      const record = {
        at: new Date().toISOString(),
        email: email.toLowerCase(),
        userId: userId || null,
        rating: rating !== null && rating !== undefined ? Number(rating) : null,
        improvements: improvements || null,
        features: features || null,
        ip:
          (req.headers["x-forwarded-for"] as string) ||
          req.socket.remoteAddress ||
          null,
      };
      const dir = path.join(process.cwd(), "server");
      const file = path.join(dir, "feedback.jsonl");
      fs.appendFileSync(file, JSON.stringify(record) + "\n", {
        encoding: "utf8",
      });
      return res.json({ ok: true, provider: "file" });
    } catch (writeErr) {
      console.error("Failed to write feedback to file:", writeErr);
      return res.status(502).json({ error: "Failed to save feedback" });
    }
  } catch (e: unknown) {
    console.error("Feedback submission error:", e);
    const errorMessage = e instanceof Error ? e.message : "Unhandled error";
    return res.status(500).json({ error: errorMessage });
  }
};
