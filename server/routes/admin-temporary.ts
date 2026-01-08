import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleAdminTemporary: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;
    if (!SUPA_URL)
      return res
        .status(500)
        .json({ ok: false, error: "Supabase URL not configured on server" });
    if (!ADMIN_TOKEN)
      return res
        .status(500)
        .json({ ok: false, error: "Admin token not configured on server" });

    // protect endpoint: require x-admin-token header or Bearer token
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

    const { serviceRole, action } = req.body || {};
    if (!serviceRole || typeof serviceRole !== "string")
      return res
        .status(400)
        .json({ ok: false, error: "Missing serviceRole in body" });

    // Use the provided service role key for this one-off action (do NOT store it)
    const supa = createClient(SUPA_URL, serviceRole, {
      auth: { persistSession: false },
    });

    if (action === "migrate") {
      const seed = [
        {
          id: "l1",
          title: "Climate‑Controlled Storage Unit",
          subtitle: "Ideal for sensitive items",
          priceperday: 59,
          image:
            "https://images.unsplash.com/photo-1580089056076-8a56f98cc5ac?q=80&w=1600&auto=format&fit=crop",
          rating: 4.9,
          reviews: 321,
          badge: "Popular",
          sqm: 12,
          features: "Climate controlled",
          latitude: 37.7749,
          longitude: -122.4194,
          address: "San Francisco, CA",
          type: "self-storage",
          created_at: new Date().toISOString(),
        },
        {
          id: "l2",
          title: "Indoor Self‑Storage Unit",
          subtitle: "Easy access, 24/7 CCTV",
          priceperday: 39,
          image:
            "https://images.unsplash.com/photo-1582582621959-48d6f8f1d9c7?q=80&w=1600&auto=format&fit=crop",
          rating: 4.8,
          reviews: 188,
          sqm: 12,
          features: "Lockers",
          latitude: 37.8044,
          longitude: -122.2711,
          address: "Oakland, CA",
          type: "self-storage",
          created_at: new Date().toISOString(),
        },
        {
          id: "l3",
          title: "Compact Storage Locker",
          subtitle: "Perfect for boxes & gear",
          priceperday: 29,
          image:
            "https://images.unsplash.com/photo-1519710164239-da123dc03ef4?q=80&w=1600&auto=format&fit=crop",
          rating: 4.7,
          reviews: 240,
          sqm: 8,
          features: "Climate",
          latitude: 37.76,
          longitude: -122.435,
          address: "Mission District, SF",
          type: "private",
          created_at: new Date().toISOString(),
        },
      ];
      const { error } = await supa
        .from("listings")
        .upsert(seed, { onConflict: "id" });
      if (error)
        return res.status(502).json({
          ok: false,
          error: "Migration failed",
          detail: error.message,
        });

      return res.json({ ok: true, migrated: seed.length });
    }

    // support other actions in future
    return res.status(400).json({ ok: false, error: "Unknown action" });
  } catch (e: unknown) {
    console.error(e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
