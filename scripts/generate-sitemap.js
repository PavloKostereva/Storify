import { SitemapStream, streamToPromise } from "sitemap";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const config = {
  siteUrl: "https://appboxbox.com",
  sitemapSize: 7000,
  changefreq: "daily",
  priority: 0.7,
  exclude: ["/404", "/500", "/auth/v1/callback", "/admin", "/confirmation"],
};

async function generateSitemap() {
  const staticRoutes = [
    {
      url: "/",
      changefreq: "daily",
      priority: 1.0,
    },
    {
      url: "/browse",
      changefreq: "weekly",
      priority: 0.5,
    },
    {
      url: "/profile",
      changefreq: "weekly",
      priority: 0.6,
    },
    {
      url: "/user",
      changefreq: "weekly",
      priority: 0.6,
    },
    {
      url: "/comparison",
      changefreq: "weekly",
      priority: 0.7,
    },
    {
      url: "/terms",
      changefreq: "monthly",
      priority: 0.5,
    },
    {
      url: "/support",
      changefreq: "weekly",
      priority: 0.7,
    },
    {
      url: "/how-it-works",
      changefreq: "monthly",
      priority: 0.8,
    },
    {
      url: "/transport",
      changefreq: "weekly",
      priority: 0.7,
    },
  ];

  // Filter out excluded routes
  const routes = staticRoutes.filter(
    (route) => !config.exclude.includes(route.url),
  );

  // Create sitemap stream
  const sitemapStream = new SitemapStream({
    hostname: config.siteUrl,
  });

  // Add all routes
  routes.forEach((route) => {
    sitemapStream.write({
      url: route.url,
      changefreq: route.changefreq || config.changefreq,
      priority: route.priority || config.priority,
      lastmod: new Date().toISOString(),
    });
  });

  sitemapStream.end();

  // Convert stream to promise and get XML
  const sitemapBuffer = await streamToPromise(sitemapStream);
  const sitemapXML = sitemapBuffer.toString();

  const fs = await import("fs/promises");

  const publicSitemapPath = join(__dirname, "..", "public", "sitemap.xml");
  await fs.writeFile(publicSitemapPath, sitemapXML);
  console.log(`✅ Sitemap generated at ${publicSitemapPath}`);

  const distSitemapPath = join(__dirname, "..", "dist", "spa", "sitemap.xml");
  try {
    await fs.mkdir(join(__dirname, "..", "dist", "spa"), { recursive: true });
    await fs.writeFile(distSitemapPath, sitemapXML);
    console.log(`✅ Sitemap generated at ${distSitemapPath}`);
  } catch {
    console.log(
      `⚠️  Could not write to dist/spa (build may not have completed yet)`,
    );
  }

  // Generate robots.txt
  const robotsContent = `User-agent: *
Allow: /

Sitemap: ${config.siteUrl}/sitemap.xml
`;

  const publicRobotsPath = join(__dirname, "..", "public", "robots.txt");
  await fs.writeFile(publicRobotsPath, robotsContent);
  console.log(`✅ Robots.txt generated at ${publicRobotsPath}`);

  const distRobotsPath = join(__dirname, "..", "dist", "spa", "robots.txt");
  try {
    await fs.writeFile(distRobotsPath, robotsContent);
    console.log(`✅ Robots.txt generated at ${distRobotsPath}`);
  } catch {
    console.log(`⚠️  Could not write robots.txt to dist/spa`);
  }
}

generateSitemap().catch((error) => {
  console.error("❌ Error generating sitemap:", error);
  process.exit(1);
});
