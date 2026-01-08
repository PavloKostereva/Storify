import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

function xmlEscape(s: string) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const handleSitemap: RequestHandler = async (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get("host")}`;
    const urls: { loc: string; lastmod?: string; priority?: number }[] = [];

    // Static pages
    urls.push(
      { loc: `${origin}/`, priority: 1.0 },
      { loc: `${origin}/browse`, priority: 0.5 },
      { loc: `${origin}/how-it-works`, priority: 0.8 },
      { loc: `${origin}/transport`, priority: 0.7 },
      { loc: `${origin}/support`, priority: 0.7 },
      { loc: `${origin}/comparison`, priority: 0.7 },
      { loc: `${origin}/profile`, priority: 0.6 },
      { loc: `${origin}/user`, priority: 0.6 },
      { loc: `${origin}/terms`, priority: 0.5 },
    );

    // Dynamic listings from Supabase if configured
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ANON = process.env.VITE_SUPABASE_ANON_KEY;

    if (SUPA_URL && (SERVICE_KEY || ANON)) {
      const supa = createClient(SUPA_URL, (SERVICE_KEY || ANON) as string, {
        auth: { persistSession: false },
      });
      // Fetch latest 5000 listing IDs to keep sitemap small and fast
      const { data, error } = await supa
        .from("listings")
        .select("id,title,updated_at,created_at")
        .order("updated_at", { ascending: false })
        .limit(5000);
      if (!error && Array.isArray(data)) {
        interface ListingRow {
          id: string | number;
          title?: string | null;
          updated_at?: string | null;
          created_at?: string | null;
        }
        for (const r of data as ListingRow[]) {
          const id = String(r.id);
          // Build a readable slug using title; fall back to id
          const title = String(r.title || "listing");
          const slug = title
            .toLowerCase()
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)+/g, "")
            .slice(0, 80);
          const loc = `${origin}/l/${slug}-${encodeURIComponent(id)}`;
          const lastmod = (r.updated_at ||
            r.created_at ||
            new Date().toISOString()) as string;
          urls.push({ loc, lastmod });
        }
      }
    }

    const items = urls
      .map((u) => {
        const last = u.lastmod
          ? `<lastmod>${xmlEscape(new Date(u.lastmod).toISOString())}</lastmod>`
          : "";
        const pr =
          u.priority != null
            ? `<priority>${u.priority.toFixed(1)}</priority>`
            : "";
        return `<url><loc>${xmlEscape(u.loc)}</loc>${last}${pr}</url>`;
      })
      .join("");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</urlset>`;

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600");
    res.status(200).send(xml);
  } catch (e) {
    console.error("sitemap error", e);
    res.status(500).send("<error />");
  }
};
