import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleListingsClaim: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    if (!SUPA_URL || !SERVICE_KEY)
      return res
        .status(500)
        .json({ ok: false, error: "Supabase not configured" });

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Resolve user from Authorization: Bearer <token>
    const authHeader = String(req.headers["authorization"] || "");
    if (!authHeader.toLowerCase().startsWith("bearer "))
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    const token = (authHeader.split(" ")[1] || "").trim();
    if (!token)
      return res.status(401).json({ ok: false, error: "Unauthorized" });

    const ures = await supa.auth.getUser(token);
    const user = ures?.data?.user || null;
    if (!user)
      return res.status(401).json({ ok: false, error: "Unauthorized" });

    const userId: string = String(user.id || "");
    const email: string | null = user.email
      ? String(user.email).toLowerCase()
      : null;
    if (!email) return res.json({ ok: true, updated: 0 });

    // Try to set owner_id for listings that match this email and lack owner_id
    // IMPORTANT: Only claim listings where owner_email matches AND owner_id is null
    // This prevents claiming listings that already have a different owner
    // Fallbacks if owner_id/owner_email columns are missing
    let updated = 0;

    // First, attempt full update with owner_id & owner_email
    // Only update listings where:
    // 1. owner_id is null (not already claimed by someone else)
    // 2. owner_email matches the user's email (user previously created these listings)
    try {
      const upd = await supa
        .from("listings")
        .update({ owner_id: userId, owner_email: email })
        .is("owner_id", null)
        .eq("owner_email", email)
        .select("id");
      if (!upd.error) updated = (upd.data || []).length || 0;
      else {
        const msg = String(upd.error?.message || "");
        if (/owner_id/.test(msg)) throw upd.error;
      }
    } catch {
      // If owner_id column missing, try updating only owner_email (noop but confirms column exists)
      // Still only update where owner_email matches (safety check)
      try {
        const upd2 = await supa
          .from("listings")
          .update({ owner_email: email })
          .eq("owner_email", email)
          .is("owner_id", null) // Still check owner_id is null even if column exists
          .select("id");
        if (!upd2.error)
          updated = Math.max(updated, (upd2.data || []).length || 0);
      } catch {
        // Ignore errors in fallback
      }
    }

    return res.json({ ok: true, updated });
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ ok: false, error: errorMessage });
  }
};
