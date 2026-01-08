import type { RequestHandler } from "express";
import * as XLSX from "xlsx";

function findHeader(headers: string[], candidates: string[]) {
  const lower = headers.map((h) => h.toLowerCase());
  for (const c of candidates) {
    const idx = lower.findIndex((h) => h.includes(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseEuroNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/€/g, "").trim();
  // Remove spaces and NBSP
  s = s.replace(/[\s\u00A0]+/g, "");
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    // 1.234,56 → 1234.56
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma && !hasDot) {
    // 123,45 → 123.45
    s = s.replace(",", ".");
  } else {
    // 1,234.56 → 1234.56
    s = s.replace(/,/g, "");
  }
  const m = s.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function fixMojibake(str: unknown): string {
  const s = String(str ?? "");
  if (!s) return s;
  if (/[ÃÂ]/.test(s)) {
    try {
      const fixed = Buffer.from(s, "latin1").toString("utf8");
      if (fixed && fixed !== s) return fixed;
    } catch {}
  }
  return s;
}

export const handleImport: RequestHandler = async (req, res) => {
  try {
    const body = req.body as { url?: string; data?: string } | undefined;
    const dataUri =
      body && typeof body === "object" && body !== null && "data" in body
        ? (body as { data?: string }).data
        : undefined;
    interface ExcelRow {
      [key: string]: unknown;
    }
    let rows: ExcelRow[] | null = null;

    if (dataUri) {
      try {
        let b64 = String(dataUri);
        if (b64.startsWith("data:")) b64 = b64.split(",")[1] || "";
        const buf = Buffer.from(b64, "base64");
        const workbook = XLSX.read(buf, { type: "buffer" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json<ExcelRow>(sheet, {
          defval: "",
          raw: true,
        });
      } catch {
        return res.status(400).json({ error: "Invalid file data" });
      }
    } else {
      const url =
        (body && body.url) ||
        (req.query && (req.query.url as string)) ||
        undefined;
      if (!url) return res.status(400).json({ error: "Missing url" });

      const resp = await fetch(url);
      if (!resp.ok)
        return res.status(502).json({ error: "Failed to fetch file" });

      const arrayBuffer = await resp.arrayBuffer();
      const workbook = XLSX.read(new Uint8Array(arrayBuffer), {
        type: "array",
      });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      interface ExcelRow {
        [key: string]: unknown;
      }
      rows = XLSX.utils.sheet_to_json<ExcelRow>(sheet, {
        defval: "",
        raw: true,
      });
    }

    if (!rows || !rows.length)
      return res.status(400).json({ error: "Empty sheet" });

    const headers = Object.keys(rows[0]);

    const titleIdx = findHeader(headers, ["title", "name", "listing"]);
    const descIdx = findHeader(headers, [
      "desc",
      "description",
      "subtitle",
      "notes",
    ]);
    const priceIdx = findHeader(headers, [
      "price",
      "monthly",
      "€/mo",
      "eur",
      "amount",
      "per month",
      "/mo",
      "mo",
      "day",
      "/day",
      "per day",
      "daily",
    ]);
    const sizeIdx = findHeader(headers, ["sqm", "m2", "size", "area"]);
    const imageIdx = findHeader(headers, ["image", "photo", "img", "url"]);
    const latIdx = findHeader(headers, ["lat", "latitude"]);
    const lngIdx = findHeader(headers, [
      "lng",
      "lon",
      "longevity",
      "longitude",
      "long",
    ]);
    const addressIdx = findHeader(headers, ["address", "addr", "location"]);
    const typeIdx = findHeader(headers, [
      "type",
      "category",
      "listing type",
      "listing_type",
    ]);

    const headerLower = headers.map((h) => h.toLowerCase());
    const priceHeader = priceIdx >= 0 ? headerLower[priceIdx] : "";
    const priceLooksDaily = /(^|\b)(day|\/day|per\s*day|daily)\b/.test(
      priceHeader,
    );

    const out = rows.map((r: ExcelRow) => {
      const get = (i: number) => (i >= 0 ? r[headers[i]] : undefined);
      const title = fixMojibake(get(titleIdx) ?? "Storage Unit");
      const subtitle = fixMojibake(get(descIdx) ?? "Self-storage");

      const rawPrice = get(priceIdx);
      const parsed = parseEuroNumber(rawPrice);
      let monthlyBase = parsed && Number.isFinite(parsed) ? parsed : 0;
      if (priceLooksDaily) monthlyBase = monthlyBase * 30;
      const monthly = Math.round(monthlyBase * 1.15 * 100) / 100; // add 15%

      const rawSqm = get(sizeIdx);
      let sqm: number | undefined = undefined;
      if (typeof rawSqm === "number") sqm = rawSqm;
      else if (rawSqm != null) {
        const m = String(rawSqm)
          .replace(/[,]/g, ".")
          .match(/\d*\.?\d+/);
        sqm = m ? Number(m[0]) : undefined;
      }

      const image = get(imageIdx) ? String(get(imageIdx)) : "";
      const latVal = latIdx >= 0 ? Number(get(latIdx)) : NaN;
      const lngVal = lngIdx >= 0 ? Number(get(lngIdx)) : NaN;
      const lat = Number.isFinite(latVal) ? latVal : undefined;
      const lng = Number.isFinite(lngVal) ? lngVal : undefined;
      const address =
        addressIdx >= 0 ? fixMojibake(get(addressIdx)) : undefined;
      const rawType = typeIdx >= 0 ? String(get(typeIdx)) : undefined;
      const category = rawType
        ? String(rawType).toLowerCase().includes("private")
          ? "private"
          : "self-storage"
        : "self-storage";

      return {
        title,
        subtitle,
        monthly,
        sqm,
        image,
        latitude: lat,
        longitude: lng,
        address: address || undefined,
        category,
      };
    });

    res.json({ ok: true, listings: out });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to parse" });
  }
};
