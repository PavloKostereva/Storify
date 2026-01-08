import type { RequestHandler } from "express";
import { Readable } from "stream";

const ALLOWED_HOSTS = new Set<string>([
  "tile.openstreetmap.org",
  "a.tile.openstreetmap.org",
  "b.tile.openstreetmap.org",
  "c.tile.openstreetmap.org",
  "api.mapbox.com",
  "basemaps.cartocdn.com",
  "maps.geoapify.com",
  "demotiles.maplibre.org",
]);

export const handleMapProxy: RequestHandler = async (req, res) => {
  // Handle OPTIONS preflight request
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }

  try {
    const raw = (req.query.url as string) || "";
    if (!raw) return res.status(400).json({ error: "Missing url" });

    let target: URL;
    try {
      target = new URL(raw);
    } catch {
      return res.status(400).json({ error: "Invalid url" });
    }

    if (!/^https?:$/.test(target.protocol)) {
      return res.status(400).json({ error: "Unsupported protocol" });
    }

    if (!ALLOWED_HOSTS.has(target.hostname)) {
      return res.status(403).json({ error: "Host not allowed" });
    }

    const upstream = await fetch(target.toString(), {
      method: "GET",
      // Some tile servers like cache headers
      headers: {
        "User-Agent": "storage-app/1.0 (+https://builder.io)",
      },
    });

    // Forward status and critical headers needed for binary assets (pbf, png, gzip)
    res.status(upstream.status);

    // Set CORS headers to prevent CORB errors
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const contentType =
      upstream.headers.get("content-type") || "application/octet-stream";
    res.setHeader("Content-Type", contentType);

    const cacheControl =
      upstream.headers.get("cache-control") || "public, max-age=3600";
    res.setHeader("Cache-Control", cacheControl);

    const encoding = upstream.headers.get("content-encoding");
    if (encoding) res.setHeader("Content-Encoding", encoding);

    const etag = upstream.headers.get("etag");
    if (etag) res.setHeader("ETag", etag);

    const lastMod = upstream.headers.get("last-modified");
    if (lastMod) res.setHeader("Last-Modified", lastMod);

    const acceptRanges = upstream.headers.get("accept-ranges");
    if (acceptRanges) res.setHeader("Accept-Ranges", acceptRanges);

    const vary = upstream.headers.get("vary");
    if (vary) res.setHeader("Vary", vary);

    const body = upstream.body;
    if (body) {
      // Convert Web ReadableStream to Node.js Readable stream
      // Use 'as any' to bypass type mismatch between fetch ReadableStream and Node.js ReadableStream
      const nodeStream = Readable.fromWeb(body as any);
      nodeStream.on("error", () => {
        try {
          res.end();
        } catch {}
      });
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (e) {
    console.error("map-proxy error", e);
    res.status(502).json({ error: "Proxy fetch failed" });
  }
};
