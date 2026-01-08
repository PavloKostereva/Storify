import type { RequestHandler } from "express";

export const handleAdminIbanSubmissions: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured on server",
      });
    }
    if (!ADMIN_TOKEN) {
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
      });
    }

    // Protect endpoint: require admin token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    // Debug convenience: allow token via query param when headers aren't available
    if (!authOk) {
      const qToken = (req.query.token as string) || "";
      if (qToken && qToken === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Pagination params
    const limit = Math.max(
      1,
      Math.min(
        200,
        Number(typeof req.query.limit === "string" ? req.query.limit : 50),
      ),
    );
    const offset = Math.max(
      0,
      Number(typeof req.query.offset === "string" ? req.query.offset : 0),
    );

    // Fetch profiles with IBAN submissions
    const { data: profiles, error: profilesError } = await supa
      .from("profiles")
      .select("id, email, iban, iban_submitted_at, created_at")
      .not("iban", "is", null)
      .not("iban_submitted_at", "is", null)
      .order("iban_submitted_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (profilesError) {
      console.error("Error fetching IBAN submissions:", profilesError);
      return res.status(500).json({
        ok: false,
        error: "Failed to fetch IBAN submissions",
        detail: profilesError.message,
      });
    }

    // Get total count
    const { count, error: countError } = await supa
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .not("iban", "is", null)
      .not("iban_submitted_at", "is", null);

    if (countError) {
      console.error("Error counting IBAN submissions:", countError);
    }

    return res.json({
      ok: true,
      count: count || 0,
      submissions: profiles || [],
    });
  } catch (e: unknown) {
    console.error("Error in handleAdminIbanSubmissions:", e);
    res.status(500).json({ ok: false, error: "Server error" });
  }
};
