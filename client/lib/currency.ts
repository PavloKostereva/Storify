import { EUROPE_COUNTRY_CODES } from "./constants";

interface ImportMetaEnv {
  VITE_DEFAULT_CURRENCY?: string;
}

interface ImportMeta {
  env?: ImportMetaEnv;
}

export function detectCurrency(): string {
  try {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("currency");
      if (stored) return stored;
      const envDefault = (import.meta as unknown as ImportMeta)?.env
        ?.VITE_DEFAULT_CURRENCY;
      if (envDefault && typeof envDefault === "string") {
        return envDefault.toUpperCase();
      }
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
        const region = tz.split("/")[0];
        if (/^Europe$/i.test(region)) return "EUR";
      } catch {}
      const nav = navigator?.language || navigator?.languages?.[0] || "en-US";
      const parts = String(nav).split("-");
      if (parts.length > 1) {
        const regionCode = parts[1].toUpperCase();
        if (EUROPE_COUNTRY_CODES.has(regionCode)) return "EUR";
      }
    }
  } catch {
    // Ignore errors
  }
  return "EUR";
}

export const formatCurrency = (n: number, currency?: string) => {
  const cur = currency || detectCurrency();
  return n.toLocaleString(undefined, { style: "currency", currency: cur });
};
export function detectCurrencyFromCoordinates(
  latitude?: number,
  longitude?: number,
): string {
  if (latitude === undefined || longitude === undefined) {
    return detectCurrency();
  }

  const isInEurope =
    longitude >= -10 && longitude <= 40 && latitude >= 35 && latitude <= 70;

  return isInEurope ? "EUR" : "USD";
}
