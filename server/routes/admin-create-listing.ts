import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

export const handleAdminCreateListing: RequestHandler = async (req, res) => {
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

    const b = req.body || {};
    const id = String(b.id || crypto.randomUUID());
    const price = Number(b.priceperday ?? b.pricePerDay);
    if (!b.title || !price || !Number.isFinite(price))
      return res
        .status(400)
        .json({ ok: false, error: "Missing title or price/day" });

    interface ListingRow {
      id: string;
      title: string;
      subtitle: string;
      priceperday: number;
      image: string;
      rating: number;
      reviews: number;
      badge: string | null;
      sqm: number | null;
      features: string | null;
      description: string | null;
      latitude: number | null;
      longitude: number | null;
      address: string | null;
      type: string;
      status: string;
      created_at: string;
    }
    const row: ListingRow = {
      id,
      title: b.title,
      subtitle: b.subtitle ?? "",
      priceperday: price,
      image: b.image ?? "",
      rating: Number(b.rating ?? 4.8),
      reviews: Number(b.reviews ?? 0),
      badge: b.badge ?? null,
      sqm: b.sqm != null && b.sqm !== "" ? Math.round(Number(b.sqm)) : null,
      features: b.features ?? null,
      description: b.description ?? null,
      latitude: b.latitude ?? null,
      longitude: b.longitude ?? null,
      address: b.address ?? null,
      type: "self-storage",
      status: "approved",
      created_at: new Date().toISOString(),
    };

    // If address present and coords missing, attempt server-side geocoding
    try {
      const addr = String(row.address || "").trim();
      if (
        addr &&
        (!Number.isFinite(row.latitude) || !Number.isFinite(row.longitude))
      ) {
        const token =
          process.env.MAPBOX_SECRET || process.env.VITE_MAPBOX_TOKEN;
        let done = false;
        if (token) {
          try {
            const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(addr)}.json?limit=1&access_token=${token}`;
            const resp = await fetch(url);
            if (resp.ok) {
              const data = await resp.json();
              if (
                data &&
                data.features &&
                data.features[0] &&
                data.features[0].center &&
                data.features[0].center.length >= 2
              ) {
                const [lng, lat] = data.features[0].center;
                if (Number.isFinite(lat) && Number.isFinite(lng)) {
                  row.latitude = Number(lat);
                  row.longitude = Number(lng);
                  done = true;
                }
              }
            }
          } catch {}
        }
        if (!done) {
          try {
            const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(addr)}&format=json&limit=1`;
            const resp = await fetch(url, {
              headers: {
                Accept: "application/json",
                "User-Agent": "appboxbox/1.0",
              },
            });
            if (resp.ok) {
              const data = await resp.json();
              if (Array.isArray(data) && data[0]) {
                const lat = Number(data[0].lat);
                const lng = Number(data[0].lon);
                if (Number.isFinite(lat) && Number.isFinite(lng)) {
                  row.latitude = lat;
                  row.longitude = lng;
                }
              }
            }
          } catch {}
        }
      }
    } catch {}

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // If id is auto-generated, try to dedupe by natural key (title+address+sqm)
    if (!b.id && row.title && row.address && row.sqm != null) {
      try {
        const { data: existing } = await supa
          .from("listings")
          .select("id")
          .eq("title", row.title)
          .eq("address", row.address)
          .eq("sqm", row.sqm)
          .limit(1)
          .maybeSingle();
        if (existing && existing.id) {
          row.id = existing.id;
        }
      } catch {}
    }

    const { error } = await supa
      .from("listings")
      .upsert(row, { onConflict: "id" });
    if (error) return res.status(502).json({ ok: false, error: error.message });

    return res.json({ ok: true, id });
  } catch (e: unknown) {
    console.error(e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
