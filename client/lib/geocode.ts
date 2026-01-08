import { MAPBOX_TOKEN } from "./mapbox";

const CACHE_KEY = "geocode_cache_v2"; // Updated to v2 to clear old cache

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  place_type?: string[];
  bbox?: number[];
}

/**
 * Determines appropriate zoom level based on place type
 * @param place_type Array of place types from geocoding API
 * @returns Appropriate zoom level (lower = more zoomed out)
 */
export function getZoomLevelForPlaceType(place_type?: string[]): number {
  if (!place_type || place_type.length === 0) return 12;

  const type = place_type[0];

  // Country: show entire country (zoomed to fit whole country comfortably)
  if (type === "country") return 6;

  // Region/State: show region
  if (type === "region") return 7;

  // District/postcode: show district
  if (type === "district" || type === "postcode") return 9;

  // Place/locality/city: show city
  if (type === "place" || type === "locality") return 11;

  // Neighborhood/poi: closer zoom
  if (type === "neighborhood" || type === "poi") return 13;

  // Address: street level
  if (type === "address") return 14;

  // Default: city level
  return 12;
}

function readCache(): Record<string, GeocodeResult> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, GeocodeResult>) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

interface WindowWithFetch extends Window {
  __native_fetch__?: typeof fetch;
  __orig_fetch__?: typeof fetch;
}

const safeFetch = async (
  url: string,
  opts?: RequestInit,
): Promise<Response | null> => {
  try {
    // Prefer an unpatched fetch if present
    const windowWithFetch = window as unknown as WindowWithFetch;
    const f: typeof fetch =
      windowWithFetch.__native_fetch__ ||
      windowWithFetch.__orig_fetch__ ||
      fetch;
    const res = await f(url, opts).catch(() => null);
    if (res) return res;
  } catch {
    // Fall through to XHR fallback
  }
  // Fallback to XHR to avoid third-party fetch instrumentation issues
  try {
    return await new Promise<Response | null>((resolve) => {
      try {
        const xhr = new XMLHttpRequest();
        xhr.open(opts?.method || "GET", url, true);
        if (opts && opts.headers) {
          try {
            Object.entries(opts.headers).forEach(([k, v]) => {
              const headerValue = Array.isArray(v) ? v.join(", ") : String(v);
              xhr.setRequestHeader(k, headerValue);
            });
          } catch {
            // Ignore header errors
          }
        }
        xhr.onreadystatechange = () => {
          if (xhr.readyState === 4) {
            const headers = new Headers();
            try {
              const raw = xhr.getAllResponseHeaders();
              raw
                .trim()
                .split(/\r?\n/)
                .forEach((line) => {
                  const idx = line.indexOf(":");
                  if (idx > 0)
                    headers.append(
                      line.slice(0, idx).trim(),
                      line.slice(idx + 1).trim(),
                    );
                });
            } catch {
              // Ignore header parsing errors
            }
            const response = new Response(xhr.responseText, {
              status: xhr.status,
              statusText: xhr.statusText,
              headers,
            });
            resolve(response);
          }
        };
        xhr.onerror = () => resolve(null);
        const body = opts?.body;
        if (
          body instanceof FormData ||
          body instanceof Blob ||
          typeof body === "string" ||
          body instanceof ArrayBuffer ||
          body instanceof URLSearchParams
        ) {
          xhr.send(body);
        } else if (body) {
          xhr.send(String(body));
        } else {
          xhr.send(null);
        }
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
};

export async function geocodeAddress(
  address: string,
): Promise<GeocodeResult | undefined> {
  if (!address) return undefined;
  const key = address.trim().toLowerCase();

  // check cache
  const cache = readCache();
  if (cache[key]) return cache[key];

  // try server-side proxy first
  const resp = await safeFetch(
    `/api/geocode?address=${encodeURIComponent(address)}`,
  );
  try {
    if (resp && resp.ok) {
      const data = await resp.json();
      if (data && data.ok && data.result) {
        const { latitude, longitude, place_type, bbox } = data.result;
        // Log geocoding result (commented out to avoid console warnings)
        // console.log(`🌍 Geocoded "${address}":`, {
        //   latitude,
        //   longitude,
        //   place_type,
        //   bbox,
        // });
        const result: GeocodeResult = { latitude, longitude, place_type, bbox };
        cache[key] = result;
        writeCache(cache);
        return result;
      }
    }
  } catch {}

  // client-side API fallback (requires public token)
  const token = MAPBOX_TOKEN;
  if (!token) return undefined;
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?limit=1&access_token=${token}`;
  const resp2 = await safeFetch(url);
  try {
    if (!resp2 || !resp2.ok) return undefined;
    const data = await resp2.json();
    if (!data || !data.features || data.features.length === 0) return undefined;
    const center = data.features[0].center;
    const place_type = data.features[0].place_type || [];
    const bbox = data.features[0].bbox;
    if (!center || center.length < 2) return undefined;
    const [lng, lat] = center;
    // Log geocoding result (commented out to avoid console warnings)
    // console.log(`🌍 Geocoded (Mapbox) "${address}":`, {
    //   lat,
    //   lng,
    //   place_type,
    //   bbox,
    // });
    const result: GeocodeResult = {
      latitude: lat,
      longitude: lng,
      place_type,
      bbox,
    };
    cache[key] = result;
    writeCache(cache);
    return result;
  } catch {
    return undefined;
  }
}
