import React, { ImgHTMLAttributes, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

const cache = new Map<string, { url: string; ts: number }>();

// Function to clear cache for all images
// eslint-disable-next-line react-refresh/only-export-components
export function clearImageCache() {
  cache.clear();
}

function isAbsolute(src?: string | null) {
  if (!src) return false;
  const result = /^(https?:|data:|blob:)/i.test(src);
  return result;
}

// Check if a signed URL is expired by parsing the token
function isSignedUrlExpired(signedUrl: string): boolean {
  try {
    const url = new URL(signedUrl);
    const token = url.searchParams.get("token");
    if (!token) return true; // No token means invalid

    // Decode JWT token (base64url)
    const parts = token.split(".");
    if (parts.length !== 3) return true;

    // Decode payload (second part)
    const payload = parts[1];
    const decoded = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    );

    // Check expiration (exp is in seconds, Date.now() is in milliseconds)
    const exp = decoded.exp;
    if (!exp) return true;

    const now = Math.floor(Date.now() / 1000);
    // Consider expired if less than 5 minutes remaining (buffer)
    return exp < now + 300;
  } catch {
    // If we can't parse, assume it might be expired
    return true;
  }
}

async function getSignedUrl(
  path: string,
  forceRefresh = false,
  queryClient?: ReturnType<typeof useQueryClient>,
): Promise<string | null> {
  try {
    if (!path || path.trim() === "") {
      return null;
    }
    const now = Date.now();
    const cached = cache.get(path);

    // Check if cached URL is still valid and not expired
    if (cached && !forceRefresh) {
      // Check if cached URL is expired (with 1 hour buffer before actual expiry)
      if (!isSignedUrlExpired(cached.url)) {
        // Check if cache is still fresh (20 hours for 24h expiry URLs)
        if (now - cached.ts < 20 * 60 * 60 * 1000) {
          return cached.url;
        }
      } else {
        // URL is expired, clear cache
        cache.delete(path);
      }
    }

    // Request signed URL with 24 hour expiry for private photos
    const url = `/api/listing-photo?path=${encodeURIComponent(path)}&expires=${24 * 60 * 60}`;

    interface SecureImageResponse {
      url?: string;
      data?: {
        signedUrl?: string;
      };
    }

    let js: SecureImageResponse | null = null;

    // Use React Query if queryClient is available
    if (queryClient) {
      try {
        js = await queryClient.fetchQuery<SecureImageResponse>({
          queryKey: ["listing-photo", path, forceRefresh],
          queryFn: async () => {
            try {
              const resp = await fetch(url);
              if (!resp.ok) {
                throw new Error(`Failed to get signed URL: ${resp.status}`);
              }
              return await resp.json();
            } catch (fetchError) {
              // Check if it's a connection error (server not running)
              const errorMessage =
                fetchError instanceof Error
                  ? fetchError.message
                  : String(fetchError);
              if (
                errorMessage.includes("ERR_CONNECTION_REFUSED") ||
                errorMessage.includes("Failed to fetch") ||
                errorMessage.includes("NetworkError")
              ) {
                // Silently return null for connection errors (expected when server isn't running)
                throw new Error("CONNECTION_ERROR");
              }
              throw fetchError;
            }
          },
          staleTime: forceRefresh ? 0 : 20 * 60 * 60 * 1000, // 20 hours
          retry: 1,
        });
      } catch (error) {
        // Only log non-connection errors
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        if (errorMessage !== "CONNECTION_ERROR") {
          console.warn(
            "Failed to get signed URL for path:",
            path,
            "Error:",
            error,
          );
        }
        return null;
      }
    } else {
      // Fallback to direct fetch if queryClient not available
      try {
        const resp = await fetch(url);
        if (!resp.ok) {
          console.warn(
            "Failed to get signed URL for path:",
            path,
            "Status:",
            resp.status,
          );
          return null;
        }
        js = (await resp
          .json()
          .catch(() => null)) as SecureImageResponse | null;
      } catch (fetchError) {
        // Check if it's a connection error (server not running)
        const errorMessage =
          fetchError instanceof Error ? fetchError.message : String(fetchError);
        if (
          errorMessage.includes("ERR_CONNECTION_REFUSED") ||
          errorMessage.includes("Failed to fetch") ||
          errorMessage.includes("NetworkError")
        ) {
          // Silently return null for connection errors
          return null;
        }
        console.warn(
          "Failed to get signed URL for path:",
          path,
          "Error:",
          fetchError,
        );
        return null;
      }
    }

    const resultUrl = js && (js.url || (js.data && js.data.signedUrl));
    if (resultUrl) {
      cache.set(path, { url: resultUrl, ts: now });
    }
    return resultUrl || null;
  } catch (error) {
    console.error("Error getting signed URL:", error);
    return null;
  }
}

export default function SecureImage(
  props: ImgHTMLAttributes<HTMLImageElement> & {
    src?: string | null;
    forceReload?: boolean;
  },
) {
  const { src, forceReload = false, ...rest } = props;
  const [resolved, setResolved] = useState<string | undefined>(
    (src as string | undefined) || undefined,
  );
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const queryClient = useQueryClient();

  const effectiveSrc = useMemo(() => src || undefined, [src]);

  // Log the source URL for debugging
  useEffect(() => {
    if (effectiveSrc) {
      // console.log(
      //   "📷 SecureImage loading:",
      //   effectiveSrc,
      //   "isAbsolute:",
      //   isAbsolute(effectiveSrc),
      // );
    }
  }, [effectiveSrc]);

  // Check if the URL is invalid and should be treated as placeholder
  const isInvalidUrl = (_url: string) => {
    // These are actually valid external URLs, not invalid ones
    return false;
  };

  // Force reload when forceReload prop changes
  useEffect(() => {
    if (forceReload) {
      setReloadKey((prev) => prev + 1);
      setError(false);
      setResolved(undefined);
      // Clear cache for this specific image to force fresh URL request
      if (effectiveSrc && !isAbsolute(effectiveSrc)) {
        cache.delete(effectiveSrc);
      }
    }
  }, [forceReload, effectiveSrc]);

  useEffect(() => {
    let active = true;
    setError(false);
    (async () => {
      if (!effectiveSrc) {
        setResolved("/placeholder.svg");
        return;
      }

      // Check if URL is invalid and should be treated as placeholder
      if (isInvalidUrl(effectiveSrc)) {
        setResolved("/placeholder.svg");
        return;
      }

      if (isAbsolute(effectiveSrc)) {
        // For absolute URLs, check if they're expired signed URLs
        if (effectiveSrc.includes("supabase.co/storage/v1/object/sign")) {
          const isExpired = isSignedUrlExpired(effectiveSrc);
          if (isExpired) {
            // Extract path from signed URL and get a new one
            try {
              const urlObj = new URL(effectiveSrc);
              const pathMatch = urlObj.pathname.match(
                /\/listing-photos-private\/(.+)$/,
              );
              if (pathMatch && pathMatch[1]) {
                const path = decodeURIComponent(pathMatch[1]);
                const newUrl = await getSignedUrl(path, true, queryClient);
                if (!active) return;
                setResolved(newUrl || "/placeholder.svg");
                return;
              }
            } catch {
              // Fall through to use original URL
            }
          }
        }
        setResolved(effectiveSrc);
        return;
      }
      if (!effectiveSrc || effectiveSrc.trim() === "") {
        setResolved("/placeholder.svg");
        return;
      }
      const url = await getSignedUrl(effectiveSrc, false, queryClient);
      if (!active) return;
      // console.log(
      //   "🔗 Resolved URL:",
      //   url || "/placeholder.svg",
      //   "for",
      //   effectiveSrc,
      // );
      setResolved(url || "/placeholder.svg");
    })();
    return () => {
      active = false;
    };
  }, [effectiveSrc, reloadKey, forceReload]);

  // Add timestamp to URL to prevent browser caching when forceReload is true
  const finalSrc = useMemo(() => {
    // console.log(
    //   "🖼️ finalSrc: resolved =",
    //   resolved,
    //   "forceReload =",
    //   forceReload,
    // );
    if (!resolved || resolved === "/placeholder.svg") return resolved;

    // Check if URL is invalid and should be treated as placeholder
    if (isInvalidUrl(resolved)) {
      return "/placeholder.svg";
    }

    if (forceReload) {
      const separator = resolved.includes("?") ? "&" : "?";
      const timestamp = Date.now();
      const finalUrl = `${resolved}${separator}t=${timestamp}&r=${reloadKey}`;
      return finalUrl;
    }
    return resolved;
  }, [resolved, forceReload, reloadKey]);

  // Force reload when forceReload is true (immediate effect)
  useEffect(() => {
    if (forceReload && effectiveSrc) {
      setReloadKey((prev) => prev + 1);
      // Clear cache immediately
      if (!isAbsolute(effectiveSrc)) {
        cache.delete(effectiveSrc);
      }
      // Force a complete re-render
      setResolved(undefined);
      setError(false);

      // Force a complete re-render after a short delay
      setTimeout(() => {
        setReloadKey((prev) => prev + 1);
      }, 100);
    }
  }, [forceReload, effectiveSrc]);

  // Force reload when forceReload is true (additional trigger)
  useEffect(() => {
    if (forceReload) {
      setReloadKey((prev) => prev + 1);
      // Clear cache and reset state
      if (effectiveSrc && !isAbsolute(effectiveSrc)) {
        cache.delete(effectiveSrc);
      }
      setResolved(undefined);
      setError(false);

      // Force a complete re-render after a short delay
      setTimeout(() => {
        setReloadKey((prev) => prev + 1);
      }, 200);
    }
  }, [forceReload, effectiveSrc]);

  return (
    <img
      {...rest}
      key={`${resolved}-${reloadKey}-${forceReload}`}
      src={finalSrc || "/placeholder.svg"}
      loading="lazy"
      decoding="async"
      {...(rest.fetchPriority && { fetchpriority: rest.fetchPriority })}
      onError={(_e) => {
        if (!error) {
          setError(true);

          // Check if it's a signed URL that might be expired
          const currentSrc = finalSrc || "";

          if (
            currentSrc &&
            (currentSrc.includes("storeme-prod.s3") ||
              currentSrc.includes("yourstorebox.com") ||
              currentSrc.includes("_next/image"))
          ) {
            // Silently show placeholder for external URLs that fail (CORS, etc.)
            setResolved("/placeholder.svg");
            return;
          }

          // Check if it's a connection error (server not running)
          const isConnectionError =
            (currentSrc.includes("localhost:8080") &&
              currentSrc.includes("/api/")) ||
            currentSrc.includes("/api/listing-photo");

          if (isConnectionError) {
            // Silently show placeholder for connection errors (expected when server isn't running)
            setResolved("/placeholder.svg");
            return;
          }

          // If placeholder itself fails to load, don't log error
          if (currentSrc === "/placeholder.svg") {
            return;
          }

          // For ghost-claims or other storage paths that might not exist, use warn instead of error
          const isStoragePath =
            currentSrc &&
            (currentSrc.includes("ghost-claims/") ||
              currentSrc.includes("listing-photos-private/") ||
              (!isAbsolute(currentSrc) && !currentSrc.startsWith("/")));

          if (isStoragePath) {
            console.warn(
              "⚠️ Image load error for storage path (showing placeholder):",
              currentSrc,
            );
          } else {
            console.error("❌ Image load error for:", currentSrc);
          }

          const isSupabaseSignedUrl = currentSrc.includes(
            "supabase.co/storage/v1/object/sign",
          );

          if (currentSrc && isSupabaseSignedUrl) {
            // It's a Supabase signed URL - check if expired
            const isExpired = isSignedUrlExpired(currentSrc);
            if (isExpired) {
              // URL is expired, try to extract path and get a new one
              try {
                const urlObj = new URL(currentSrc);
                // Support both listing-photos-private and ghost-claims paths
                const pathMatch = urlObj.pathname.match(
                  /\/(listing-photos-private|ghost-claims)\/(.+)$/,
                );
                if (pathMatch && pathMatch[2]) {
                  // Reconstruct full path with folder prefix
                  const fullPath = `${pathMatch[1]}/${decodeURIComponent(pathMatch[2])}`;
                  // Clear cache and get new URL
                  cache.delete(fullPath);
                  setError(false);
                  setResolved(undefined);
                  // Trigger reload by updating reloadKey
                  setTimeout(() => {
                    setReloadKey((prev) => prev + 1);
                  }, 100);
                  return;
                }
              } catch {
                // Can't parse URL, fall through
              }
            }
          } else if (
            currentSrc &&
            !isAbsolute(effectiveSrc || "") &&
            effectiveSrc
          ) {
            // It's a private photo path - try to refresh the signed URL
            cache.delete(effectiveSrc);
            setError(false);
            setResolved(undefined);
            // Trigger reload by updating reloadKey
            setTimeout(() => {
              setReloadKey((prev) => prev + 1);
            }, 100);
            return;
          }

          // If it's an invalid URL, don't try to reload
          if (isInvalidUrl(currentSrc)) {
            setResolved("/placeholder.svg");
            return;
          }

          // Try to reload after a short delay
          setTimeout(() => {
            if (effectiveSrc && !isAbsolute(effectiveSrc)) {
              cache.delete(effectiveSrc);
            }
            setError(false);
            setResolved(undefined);
            setReloadKey((prev) => prev + 1);
          }, 1000);
        }
      }}
      onLoad={() => {
        // Reset error state on successful load
        if (error) {
          setError(false);
        }
      }}
    />
  );
}
