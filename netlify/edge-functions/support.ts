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

  const title = "Support – BoxBox";
  const description =
    "Get help with BoxBox storage marketplace. Contact our support team at support@boxbox.com. We're here to help with bookings, listings, and any questions.";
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
    "@type": "ContactPage",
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
  <p>If you need assistance with your storage listings, bookings, payments, or have any questions about using BoxBox, our support team is here to help.</p>
  <p><strong>Email:</strong> <a href="mailto:support@boxbox.com">support@boxbox.com</a></p>
  <p><strong>Response Time:</strong> We typically respond within 24 hours during business days.</p>
  <div style="margin-top: 24px;">
    <a class="btn" href="mailto:support@boxbox.com">Contact Support</a>
    <a class="btn" href="/" style="margin-left: 12px;">Back to Home</a>
  </div>
</main>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control":
        "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
