export function slugify(input: string) {
  return String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 80);
}

export function listingPath(title: string, id: string) {
  const slug = slugify(title);
  return `/l/${slug}-${id}`;
}

export function extractIdFromSlug(slugOrId: string): string {
  if (!slugOrId) return slugOrId;
  const s = String(slugOrId);
  // Prefer full UUID anywhere in the string
  const uuid = s.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
  if (uuid) return uuid[0];
  // Support IDs that include underscores (e.g. imp_527329de)
  const tailUnderscore = s.match(/-([a-z0-9_]{3,})$/i);
  if (tailUnderscore) return tailUnderscore[1];
  // Generic fallback: substring after the last hyphen, if any
  const idx = s.lastIndexOf("-");
  if (idx >= 0 && idx < s.length - 1) return s.slice(idx + 1);
  return s;
}
