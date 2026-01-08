import type { RequestHandler } from "express";
import fs from "fs";
import path from "path";

export const handleReportListing: RequestHandler = async (req, res) => {
  console.log("📝 handleReportListing called", {
    method: req.method,
    url: req.url,
    body: req.body,
  });
  try {
    const { listingId, reason, details, userEmail, userId } = req.body as {
      listingId: string;
      reason: string;
      details?: string;
      userEmail?: string;
      userId?: string;
    };

    if (!listingId || !reason) {
      return res.status(400).json({
        error: "Listing ID and reason are required",
      });
    }

    const email = userEmail ? String(userEmail).trim() : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    // Try to save to Supabase if configured
    if (SUPA_URL && SERVICE_KEY) {
      try {
        const { createClient } = await import("@supabase/supabase-js");
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });

        // Insert report into Supabase (service role bypasses RLS)
        const { error: insertError } = await supa
          .from("listing_reports")
          .insert({
            listing_id: listingId,
            reason: reason,
            details: details || null,
            user_email: email ? email.toLowerCase() : null,
            user_id: userId || null,
            created_at: new Date().toISOString(),
          });

        if (!insertError) {
          console.log(
            "✅ Listing report saved to Supabase:",
            listingId,
            `(reason: ${reason})`,
          );
          return res.json({ ok: true, provider: "supabase" });
        }

        // If table doesn't exist, fall through to file storage
        if (
          insertError.code === "PGRST116" ||
          insertError.message?.includes("does not exist")
        ) {
          console.log(
            "⚠️ Listing reports table does not exist, using file storage",
          );
        } else {
          // If insert failed for other reasons, log error and fall through to file storage
          console.error(
            "❌ Supabase insert failed, using file storage:",
            insertError?.message,
            insertError?.code,
          );
        }
      } catch (supaError) {
        console.log("Supabase not available, using file storage:", supaError);
      }
    }

    // Fallback: store locally in JSONL file
    try {
      const record = {
        at: new Date().toISOString(),
        listingId,
        reason,
        details: details || null,
        email: email ? email.toLowerCase() : null,
        userId: userId || null,
        ip:
          (req.headers["x-forwarded-for"] as string) ||
          req.socket.remoteAddress ||
          null,
      };
      const dir = path.join(process.cwd(), "server");

      // Ensure directory exists
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const file = path.join(dir, "listing-reports.jsonl");
      fs.appendFileSync(file, JSON.stringify(record) + "\n", {
        encoding: "utf8",
      });
      console.log("✅ Listing report saved to file:", listingId, reason);
      return res.json({ ok: true, provider: "file" });
    } catch (writeErr) {
      console.error("❌ Failed to write report to file:", writeErr);
      const errorMessage =
        writeErr instanceof Error ? writeErr.message : "Failed to save report";
      return res.status(502).json({ error: errorMessage });
    }
  } catch (e: unknown) {
    console.error("Listing report submission error:", e);
    const errorMessage = e instanceof Error ? e.message : "Unhandled error";
    return res.status(500).json({ error: errorMessage });
  }
};
