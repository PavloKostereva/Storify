import type { RequestHandler } from "express";

export const handleGeocode: RequestHandler = async (req, res) => {
  try {
    const address =
      (req.query.address as string) ||
      (req.body && (req.body.address as string));
    if (!address)
      return res.status(400).json({ ok: false, error: "Missing address" });

    const token = process.env.MAPBOX_SECRET || process.env.VITE_MAPBOX_TOKEN;

    // Support suggestions/autocomplete when requested via suggest=1
    const suggest = String(req.query.suggest || "0");
    if (suggest === "1" || suggest === "true") {
      const countries =
        (typeof req.query.countries === "string"
          ? req.query.countries
          : undefined) ||
        "us,ca,gb,de,fr,es,it,nl,se,no,fi,dk,be,lu,ie,pl,cz,at,ch,pt,ro,hu,gr";
      const types =
        (typeof req.query.types === "string" ? req.query.types : undefined) ||
        "place,locality,region,address";
      const limit = Number(String(req.query.limit ?? "5"));

      // Try Mapbox first when token is available
      if (token) {
        try {
          // Include country in types for better country-level search
          const allTypes = `${types},country`;
          const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?autocomplete=true&limit=${limit}&types=${encodeURIComponent(allTypes)}&country=${encodeURIComponent(String(countries))}&access_token=${token}`;
          const resp = await fetch(url);
          if (resp.ok) {
            const data = await resp.json();
            console.log(
              `🗺️ Mapbox suggestions for "${address}":`,
              data.features?.map(
                (f: {
                  place_name?: string;
                  place_type?: string[];
                  bbox?: number[];
                }) => ({
                  name: f.place_name,
                  type: f.place_type,
                  bbox: f.bbox,
                }),
              ),
            );
            return res.json({ ok: true, features: data.features || [] });
          }
        } catch {}
      }

      // Fallback to OpenStreetMap Nominatim
      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=${limit}`;
        const resp = await fetch(url, {
          headers: {
            Accept: "application/json",
            "User-Agent": "appboxbox/1.0",
          },
        });
        if (!resp.ok) return res.json({ ok: true, features: [] });
        const data = await resp.json();
        interface OsmFeature {
          type?: string;
          addresstype?: string;
          display_name?: string;
          lat?: number;
          lon?: number;
          place_id?: number;
          osm_id?: number;
          boundingbox?: string[];
        }
        const features = (Array.isArray(data) ? data : []).map(
          (d: OsmFeature) => {
            const osmType = d.type || "";
            const addressType = d.addresstype || "";
            let place_type = ["place"];

            if (osmType.includes("country") || addressType === "country") {
              place_type = ["country"];
            } else if (
              osmType.includes("state") ||
              osmType.includes("region") ||
              addressType === "state"
            ) {
              place_type = ["region"];
            } else if (osmType.includes("city") || addressType === "city") {
              place_type = ["place"];
            }

            const bbox = d.boundingbox
              ? [
                  Number(d.boundingbox[2]), // west
                  Number(d.boundingbox[0]), // south
                  Number(d.boundingbox[3]), // east
                  Number(d.boundingbox[1]), // north
                ]
              : undefined;

            return {
              id: d.place_id || d.osm_id || d.display_name,
              place_name: d.display_name,
              center: [Number(d.lon), Number(d.lat)],
              text: (d.display_name || "").split(",")[0] || d.type || "",
              place_type,
              bbox,
            };
          },
        );
        console.log(
          `🗺️ OSM suggestions for "${address}":`,
          features.map(
            (f: {
              place_name?: string;
              place_type?: string[];
              bbox?: number[];
            }) => ({
              name: f.place_name,
              type: f.place_type,
              bbox: f.bbox,
            }),
          ),
        );
        return res.json({ ok: true, features });
      } catch {
        return res.json({ ok: true, features: [] });
      }
    }

    // Direct geocoding
    if (token) {
      try {
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?limit=1&access_token=${token}`;
        const resp = await fetch(url);
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.features && data.features.length > 0) {
            const center = data.features[0].center;
            const place_type = data.features[0].place_type || [];
            const bbox = data.features[0].bbox;
            if (center && center.length >= 2) {
              const [lng, lat] = center;
              console.log(`🌍 Mapbox geocoded "${address}":`, {
                lat,
                lng,
                place_type,
                bbox,
              });
              return res.json({
                ok: true,
                result: {
                  latitude: lat,
                  longitude: lng,
                  place_type,
                  bbox,
                },
              });
            }
          }
        }
      } catch {}
    }

    // Fallback to Nominatim direct geocode
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`;
      const resp = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "appboxbox/1.0",
        },
      });
      if (!resp.ok) return res.json({ ok: true, result: null });
      const data = await resp.json();
      if (!Array.isArray(data) || data.length === 0)
        return res.json({ ok: true, result: null });
      const first = data[0];
      const lat = Number(first.lat);
      const lng = Number(first.lon);

      // Map OSM type to place_type array
      const osmType = first.type || "";
      const place_type = [];
      if (osmType.includes("country") || first.addresstype === "country") {
        place_type.push("country");
      } else if (
        osmType.includes("state") ||
        osmType.includes("region") ||
        first.addresstype === "state"
      ) {
        place_type.push("region");
      } else if (osmType.includes("city") || first.addresstype === "city") {
        place_type.push("place");
      } else {
        place_type.push("place");
      }

      // Get bbox if available
      const bbox = first.boundingbox
        ? [
            Number(first.boundingbox[2]), // west
            Number(first.boundingbox[0]), // south
            Number(first.boundingbox[3]), // east
            Number(first.boundingbox[1]), // north
          ]
        : undefined;

      if (!Number.isFinite(lat) || !Number.isFinite(lng))
        return res.json({ ok: true, result: null });
      console.log(`🌍 OSM geocoded "${address}":`, {
        lat,
        lng,
        place_type,
        bbox,
      });
      return res.json({
        ok: true,
        result: {
          latitude: lat,
          longitude: lng,
          place_type,
          bbox,
        },
      });
    } catch {
      return res.json({ ok: true, result: null });
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "Server geocoding error" });
  }
};
