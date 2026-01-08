import type { Context } from "https://edge.netlify.com";

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export default async function handler(req: Request, _ctx: Context) {
  const url = new URL(req.url);

  // For normal browsers, serve the SPA so the client router renders the full page
  const ua = (req.headers.get("user-agent") || "").toLowerCase();
  const accept = req.headers.get("accept") || "";
  const secMode = (req.headers.get("sec-fetch-mode") || "").toLowerCase();
  const isBot =
    /bot|crawl|spider|slurp|facebookexternalhit|twitterbot|slackbot|whatsapp|discord|linkedinbot|pinterest|embedly|quora link preview|vkshare|telegrambot|mediapartners-google|googlebot|bingbot|yandex|baiduspider/.test(
      ua,
    );
  const wantsHtml = accept.includes("text/html");
  const isNavigation = secMode === "navigate" || req.method === "GET";

  if (wantsHtml && isNavigation && !isBot) {
    const indexUrl = new URL("/index.html", url.origin).toString();
    const spa = await fetch(indexUrl, {
      headers: { Accept: "text/html" },
    }).catch(() => null as Response | null);
    if (spa && spa.ok) {
      const body = await spa.text();
      return new Response(body, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "public, max-age=0, s-maxage=60",
        },
      });
    }
  }

  // For bots/crawlers, serve a pre-rendered HTML with proper SEO meta tags
  const title = "How It Works – BoxBox";
  const description =
    "Learn how BoxBox works. Rent or list storage space easily. Browse self-storages, attics, garages, and basements. Free to list, secure payments, smart locks included.";
  const canonical = url.toString();
  const ogImage = `${url.origin}/boxbox_logo.png`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <link rel="icon" type="image/png" href="${url.origin}/boxbox_logo.png" />
  <link rel="shortcut icon" type="image/png" href="${url.origin}/boxbox_logo.png" />
  <link rel="apple-touch-icon" href="${url.origin}/boxbox_logo.png" />
  <link rel="canonical" href="${canonical}" />
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index, follow" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonical}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
    description: description,
    url: canonical,
    inLanguage: "en",
    isPartOf: {
      "@type": "WebSite",
      name: "BoxBox",
      url: url.origin,
    },
  })}</script>
  <style>
    body{font-family:ui-sans-serif,system-ui,Segoe UI,Roboto,Helvetica,Arial,'Apple Color Emoji','Segoe UI Emoji';margin:0;background:#0b0b0e;color:#e6e6e6}
    .container{max-width:1000px;margin:0 auto;padding:24px}
    .title{font-weight:700;font-size:32px;margin:24px 0 16px}
    .description{font-size:18px;line-height:1.6;color:#9aa3a9;margin-bottom:32px}
    header{padding:16px;border-bottom:1px solid #1e2230}
    a{color:#c1b2ff;text-decoration:none}
    a:hover{text-decoration:underline}
    .btn{display:inline-block;background:#7c5cff;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;margin-top:16px}
  </style>
</head>
<body>
<header class="container">
  <nav>
    <a href="/">BoxBox</a> | 
    <a href="/browse">Browse Listings</a> | 
    <a href="/how-it-works">How It Works</a> | 
    <a href="/support">Support</a> | 
    <a href="/terms">Terms</a>
  </nav>
</header>
<main class="container">
  <h1 class="title">${escapeHtml(title)}</h1>
  <p class="description">${escapeHtml(description)}</p>
  <div style="margin-top: 24px;">
    <h2 style="font-size: 24px; margin-top: 32px;">For Renters</h2>
    <p>Browse available storage spaces in your area. Filter by location, size, and price. Book instantly and pay securely through our platform.</p>
    <h2 style="font-size: 24px; margin-top: 32px;">For Listers</h2>
    <p>List your unused space for free. Whether it's a garage, basement, attic, or storage unit, you can start earning money by renting it out. We handle secure payments and provide smart lock integration.</p>
    <h2 style="font-size: 24px; margin-top: 32px;">Features</h2>
    <ul style="line-height: 1.8;">
      <li>Free to list your storage space</li>
      <li>Secure payment processing</li>
      <li>Smart lock integration included</li>
      <li>Easy booking and management</li>
      <li>24/7 customer support</li>
    </ul>
  </div>
  <div style="margin-top: 32px;">
    <a class="btn" href="/browse">Browse Storage Listings</a>
    <a class="btn" href="/user" style="margin-left: 12px;">Add Your Listing</a>
  </div>
</main>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Edge caching: revalidate hourly, allow stale for a day
      "cache-control":
        "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
