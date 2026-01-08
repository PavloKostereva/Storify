import type { RequestHandler } from "express";

export const handleRobots: RequestHandler = async (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get("host")}`;
    const body = `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=86400");
    res.status(200).send(body);
  } catch {
    res.status(200).send("User-agent: *\nAllow: /\n");
  }
};
