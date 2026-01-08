import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleAdminDeleteListing: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;
    if (!SUPA_URL || !SERVICE_KEY)
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured on server",
        missing: [
          !SUPA_URL ? "SUPABASE_URL (or VITE_SUPABASE_URL)" : null,
          !SERVICE_KEY
            ? "SUPABASE_SERVICE_ROLE (or SUPABASE_SERVICE_KEY)"
            : null,
        ]
          .filter(Boolean)
          .join(", "),
      });
    if (!ADMIN_TOKEN)
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });

    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk)
      return res.status(401).json({ ok: false, error: "Unauthorized" });

    const id = String(req.params.id || "");
    if (!id) return res.status(400).json({ ok: false, error: "Missing id" });

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const hard = String(req.query.hard || "").toLowerCase();
    const doHard = hard === "1" || hard === "true" || hard === "yes";

    if (doHard) {
      const { error } = await supa.from("listings").delete().eq("id", id);
      if (error)
        return res.status(502).json({ ok: false, error: error.message });
      return res.json({ ok: true, mode: "hard" });
    }

    const upd = await supa
      .from("listings")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    interface SupabaseResponse {
      error?: { message: string };
    }
    const uerr = (upd as SupabaseResponse).error || null;
    if (uerr) {
      const msg = String(uerr.message || "");
      if (/deleted_at/.test(msg)) {
        // Column not present yet – fallback to hard delete
        const del = await supa.from("listings").delete().eq("id", id);
        const delErr = (del as SupabaseResponse).error;
        if (delErr)
          return res.status(502).json({ ok: false, error: delErr.message });
        return res.json({ ok: true, mode: "hard-fallback" });
      }
      return res.status(502).json({ ok: false, error: uerr.message });
    }

    return res.json({ ok: true, mode: "soft" });
  } catch (e: unknown) {
    console.error(e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
