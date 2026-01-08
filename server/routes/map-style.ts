import type { RequestHandler } from "express";

export const handleMapStyle: RequestHandler = async (_req, res) => {
  try {
    // Reliable raster style using CARTO basemap (light) as a fallback
    const style = {
      version: 8,
      name: "Carto Light Raster",
      sources: {
        carto: {
          type: "raster",
          tiles: ["https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png"],
          tileSize: 256,
        },
      },
      layers: [
        {
          id: "carto-tiles",
          type: "raster",
          source: "carto",
        },
      ],
    };
    res.json(style);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to generate fallback style" });
  }
};
