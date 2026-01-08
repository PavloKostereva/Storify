import type { RequestHandler } from "express";

export const handleValidateMapbox: RequestHandler = async (_req, res) => {
  try {
    const token = process.env.MAPBOX_SECRET || process.env.VITE_MAPBOX_TOKEN;
    if (!token)
      return res.status(400).json({
        ok: false,
        error:
          "No Mapbox token configured on server (MAPBOX_SECRET or VITE_MAPBOX_TOKEN)",
      });

    const url = `https://api.mapbox.com/styles/v1/mapbox/streets-v11?access_token=${encodeURIComponent(token)}`;
    const resp = await fetch(url);
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      return res.status(502).json({
        ok: false,
        error: `Mapbox validation failed: ${resp.status} ${resp.statusText}`,
        details: text,
      });
    }

    // Also test geocoding availability if secret is present
    const geoUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/Seattle.json?limit=1&access_token=${encodeURIComponent(token)}`;
    const geoResp = await fetch(geoUrl);
    if (!geoResp.ok) {
      const text = await geoResp.text().catch(() => "");
      return res.status(502).json({
        ok: false,
        error: `Mapbox geocoding test failed: ${geoResp.status} ${geoResp.statusText}`,
        details: text,
      });
    }

    return res.json({ ok: true, provider: "mapbox" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "Validation error" });
  }
};
