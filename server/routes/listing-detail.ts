import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleListingDetail: RequestHandler = async (req, res) => {
  try {
    const id = (req.params.id || req.query.id || "").toString();
    if (!id) return res.status(400).json({ ok: false, error: "id required" });

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ANON = process.env.VITE_SUPABASE_ANON_KEY;

    if (!SUPA_URL || (!SERVICE_KEY && !ANON)) {
      return res
        .status(500)
        .json({ ok: false, error: "Supabase not configured" });
    }

    const key = SERVICE_KEY || (ANON as string);
    const supa = createClient(SUPA_URL, key, {
      auth: { persistSession: false },
    });

    interface ListingData {
      id?: string;
      title?: string;
      subtitle?: string;
      priceperday?: number;
      price_per_day?: number;
      pricePerDay?: number;
      image?: string;
      photos?: string | string[];
      rating?: number;
      reviews?: number;
      badge?: string;
      sqm?: number;
      features?: string;
      description?: string;
      latitude?: number;
      longitude?: number;
      address?: string;
      category?: string;
      type?: string;
      owner_email?: string;
      ownerEmail?: string;
      owner_id?: string;
      ownerId?: string;
      status?: string;
      created_at?: string;
      [key: string]: unknown;
    }

    let data: ListingData | null = null;
    let error: { message?: string } | null = null;
    try {
      const q = await supa
        .from("listings")
        .select("*")
        .eq("id", id)
        .is("deleted_at", null)
        .single();
      data = q.data as ListingData | null;
      error = q.error || null;
      if (error && /deleted_at/.test(String(error.message || ""))) {
        const q2 = await supa
          .from("listings")
          .select("*")
          .eq("id", id)
          .single();
        data = q2.data as ListingData | null;
        error = q2.error || null;
      }
    } catch (e) {
      error =
        e instanceof Error ? { message: e.message } : { message: String(e) };
    }
    if (error)
      return res
        .status(404)
        .json({ ok: false, error: String(error?.message || error) });
    if (!data) return res.status(404).json({ ok: false, error: "Not found" });

    const r = data;

    const mapped = {
      id: String(r.id),
      title: r.title ?? "",
      subtitle: r.subtitle ?? "",
      pricePerDay: Number(
        r.priceperday ?? r.price_per_day ?? r.pricePerDay ?? 0,
      ),
      priceperday: Number(
        r.priceperday ?? r.price_per_day ?? r.pricePerDay ?? 0,
      ),
      image: r.image ?? "",
      photos: (() => {
        if (!r.photos) return undefined;
        if (typeof r.photos === "string") {
          try {
            // First parse
            const firstParse = JSON.parse(r.photos);
            // If it's still a string, parse again (double JSON)
            if (typeof firstParse === "string") {
              return JSON.parse(firstParse);
            } else {
              return firstParse;
            }
          } catch (e) {
            console.error("Failed to parse photos JSON:", e);
            return undefined;
          }
        } else {
          return r.photos;
        }
      })(),
      rating: Number(r.rating ?? 4.8),
      reviews: Number(r.reviews ?? 0),
      badge: r.badge ?? undefined,
      sqm: r.sqm ?? undefined,
      features: r.features ?? undefined,
      description: r.description ?? undefined,
      latitude: r.latitude ?? undefined,
      longitude: r.longitude ?? undefined,
      address: r.address ?? undefined,
      category: (r.category ?? r.type ?? "self-storage") as
        | "private"
        | "self-storage",
      type: (r.category ?? r.type ?? "self-storage") as
        | "private"
        | "self-storage",
      ownerEmail: r.owner_email ?? r.ownerEmail ?? undefined,
      owner_email: r.owner_email ?? r.ownerEmail ?? undefined,
      owner_id: r.owner_id ?? r.ownerId ?? undefined,
      ownerId: r.owner_id ?? r.ownerId ?? undefined,
      status: r.status ?? undefined,
      createdAt: r.created_at ?? null,
      created_at: r.created_at ?? null,
    };

    return res.json({ ok: true, listing: mapped });
  } catch (e: unknown) {
    const error = e instanceof Error ? e : new Error(String(e));
    console.error(error);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
