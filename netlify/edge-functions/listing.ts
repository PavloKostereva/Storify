import type { Context } from "https://edge.netlify.com";

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function extractId(pathname: string) {
  const slug = pathname.split("/").filter(Boolean).slice(-1)[0] || "";
  const uuid = slug.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
  if (uuid) return uuid[0];
  const tail = slug.match(/-([a-z0-9_]{3,})$/i);
  return tail ? tail[1] : slug;
}

export default async function handler(req: Request, _ctx: Context) {
  const url = new URL(req.url);
  const id = extractId(url.pathname);
  if (!id) return new Response("Not found", { status: 404 });

  // For normal browsers, serve the SPA so the client router renders the full page at /l/:slug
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

  const api = new URL(
    `/api/listings/${encodeURIComponent(id)}`,
    url.origin,
  ).toString();
  const r = await fetch(api, { headers: { Accept: "application/json" } });
  if (!r.ok) return new Response("Not found", { status: 404 });
  const js = await r.json().catch(() => null);
  if (!js || !js.ok || !js.listing)
    return new Response("Not found", { status: 404 });
  interface ListingData {
    title?: string;
    subtitle?: string;
    image?: string;
    pricePerDay?: number;
    address?: string;
    latitude?: number;
    longitude?: number;
    category?: string;
    type?: string;
    sqm?: number;
    features?: string;
    rating?: number;
  }
  const l = js.listing as ListingData;

  const title = l.title || "Listing";
  const desc = l.subtitle || l.features || "Storage listing details";
  const img = l.image || "/placeholder.svg";
  const canonical = url.toString();
  const price = (l.pricePerDay || 0) * 30;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} – BoxBox</title>
  <link rel="icon" type="image/png" href="${url.origin}/boxbox_logo.png" />
  <link rel="shortcut icon" type="image/png" href="${url.origin}/boxbox_logo.png" />
  <link rel="apple-touch-icon" href="${url.origin}/boxbox_logo.png" />
  <link rel="canonical" href="${canonical}" />
  <meta name="description" content="${escapeHtml(desc)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(desc)}" />
  <meta property="og:image" content="${escapeHtml(img)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonical}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${escapeHtml(img)}" />
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: l.title,
    description: desc,
    image: [img],
    offers: {
      "@type": "Offer",
      priceCurrency: "EUR",
      price: price,
      availability: "https://schema.org/InStock",
    },
  })}</script>
  <style>
    body{font-family:ui-sans-serif,system-ui,Segoe UI,Roboto,Helvetica,Arial,'Apple Color Emoji','Segoe UI Emoji';margin:0;background:#0b0b0e;color:#e6e6e6}
    .container{max-width:1000px;margin:0 auto;padding:24px}
    .card{display:grid;grid-template-columns:1.5fr 1fr;gap:24px}
    img{border-radius:8px;width:100%;height:auto;object-fit:cover}
    .title{font-weight:700;font-size:28px;margin:16px 0 8px}
    .muted{color:#9aa1a9}
    .aside{border:1px solid #1e2230;border-radius:8px;padding:16px}
    .price{font-size:24px;font-weight:700}
    .btn{display:inline-block;background:#7c5cff;color:white;padding:10px 14px;border-radius:8px;text-decoration:none;margin-top:8px}
    .chip{display:inline-block;border:1px solid #1e2230;border-radius:999px;padding:4px 10px;margin-right:6px;font-size:12px}
    header{padding:16px}
    a{color:#c1b2ff}
  </style>
</head>
<body>
<header class="container">
  <a href="/">BoxBox</a>
</header>
<main class="container">
  <div class="card">
    <div>
      <img src="${escapeHtml(img)}" alt=""/>
      <h1 class="title">${escapeHtml(title)}</h1>
      <p class="muted">${escapeHtml(desc)}</p>
      <div class="muted">
        ${l.sqm ? `<span class="chip">${l.sqm} m²</span>` : ""}
        ${l.rating ? `<span class="chip">${Number(l.rating).toFixed(1)} ★</span>` : ""}
        ${l.address ? `<span class="chip">${escapeHtml(l.address)}</span>` : ""}
      </div>
    </div>
    <aside class="aside">
      <div class="price">€${Number(price).toLocaleString()}</div>
      <div class="muted">per month</div>
      <a class="btn" href="/l/${encodeURIComponent(url.pathname.split("/").pop() || "")}">Open in app</a>
    </aside>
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
