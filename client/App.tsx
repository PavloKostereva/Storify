import "./global.css";
import "./lib/i18n";

import { Toaster } from "@/components/ui/toaster";
import I18nProvider from "@/components/I18nProvider";
import { createRoot } from "react-dom/client";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { lazy, Suspense } from "react";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Browse from "./pages/Browse";

// Lazy-load pages that are not immediately needed
const User = lazy(() => import("./pages/User"));
const Confirmation = lazy(() => import("./pages/Confirmation"));
const Terms = lazy(() => import("./pages/Terms"));
const Transport = lazy(() => import("./pages/Transport"));
const Admin = lazy(() => import("./pages/Admin"));
const Profile = lazy(() => import("./pages/Profile"));
const Support = lazy(() => import("./pages/Support"));
const HowItWorks = lazy(() => import("./pages/HowItWorks"));
const Feedback = lazy(() => import("./pages/Feedback"));
const ListingDetail = lazy(() => import("./pages/ListingDetail"));
const Comparison = lazy(() => import("./pages/Comparison"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const Claim = lazy(() => import("./pages/Claim"));
const ClaimInvalid = lazy(() => import("./pages/ClaimInvalid"));
const ClaimExpired = lazy(() => import("./pages/ClaimExpired"));
const ClaimAlreadyClaimed = lazy(() => import("./pages/ClaimAlreadyClaimed"));
const ClaimSuccess = lazy(() => import("./pages/ClaimSuccess"));
// ListingsProvider removed - now using Zustand store (no provider needed)
import { FavoritesProvider } from "@/context/FavoritesContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { useEffect } from "react";

interface WindowWithNativeFetch extends Window {
  __native_fetch__?: typeof fetch;
}

interface WindowWithStripe extends Window {
  Stripe?: unknown;
  __app_root?: {
    render: (element: React.ReactElement) => void;
    unmount?: () => void;
  };
}

interface ConsoleWithOrigError extends Console {
  __orig_error__?: (...args: unknown[]) => void;
}

interface ImportMetaWithHot {
  hot?: {
    dispose: (callback: () => void) => void;
  };
}

interface ErrorEventTarget {
  tagName?: string;
  [key: string]: unknown;
}

const queryClient = new QueryClient();

import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { AuthProvider } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import ErrorBoundary from "@/components/ErrorBoundary";
import ScrollToTop from "@/components/ScrollToTop";
import CookieConsent from "@/components/CookieConsent";
import {
  PageLoadingFallback,
  GenericPageSkeleton,
  ProfilePageSkeleton,
  AdminPageSkeleton,
  ListingDetailSkeleton,
} from "@/components/ui/PageLoadingFallback";

// Wrapper component to pass location to ErrorBoundary
export function ErrorBoundaryWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}

// Conditional Header - hide on admin routes
export function ConditionalHeader() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin");

  if (isAdminRoute) {
    return null;
  }

  return <Header />;
}

// Conditional Footer - hide on admin routes
export function ConditionalFooter() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin");

  if (isAdminRoute) {
    return null;
  }

  return <Footer />;
}

export function App() {
  // Capture referral code from URL on app load
  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const refCode = urlParams.get("ref");
      if (refCode) {
        // Store in localStorage to persist across page reloads
        localStorage.setItem("referral_code", refCode.toUpperCase());
      }
    } catch (e) {
      console.error("Failed to capture referral code:", e);
    }
  }, []);

  useEffect(() => {
    try {
      const windowWithNative = window as WindowWithNativeFetch;
      if (!windowWithNative.__native_fetch__) {
        windowWithNative.__native_fetch__ = window.fetch.bind(window);
      }
      const nativeFetch = windowWithNative.__native_fetch__ as typeof fetch;
      window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        try {
          const response = await nativeFetch(input, init);

          if (
            !response.ok &&
            (response.status === 404 || response.status === 400)
          ) {
            const raw =
              typeof input === "string" ? input : (input as Request).url;
            const url = new URL(raw, window.location.origin);
            if (
              (url.hostname === "api.mapbox.com" &&
                (url.pathname.includes("/v4/") ||
                  url.pathname.includes("mapbox-incidents") ||
                  url.pathname.includes("mapbox-traffic") ||
                  url.pathname.includes(".vector.pbf") ||
                  url.pathname.includes("mapbox.mapbox-incidents-v1") ||
                  url.pathname.includes("mapbox.mapbox-traffic-v1"))) ||
              (url.hostname === "www.yourstorebox.com" &&
                url.pathname.includes("/_next/image"))
            ) {
              // Return a successful response to prevent console errors
              return new Response(JSON.stringify({}), {
                status: 200,
                statusText: "OK",
                headers: new Headers({
                  "Content-Type": "application/json",
                }),
              });
            }
          }

          return response;
        } catch (err: unknown) {
          try {
            const raw =
              typeof input === "string" ? input : (input as Request).url;
            const url = new URL(raw, window.location.origin);
            const sameOrigin = url.origin === window.location.origin;
            const isOurApi = sameOrigin && url.pathname.startsWith("/api/");
            const isFullStory = /fullstory\.com/i.test(url.hostname);
            if (isFullStory) {
              // Swallow FullStory failures only
              return new Response(null, {
                status: 520,
                statusText: "fullstory suppressed",
              });
            }
            // For our API and all map/third‑party requests, rethrow so libraries handle errors
            if (isOurApi || !isFullStory) throw err;
          } catch {
            // If parsing URL fails, suppress (likely 3p or data URL)
            return new Response(null, {
              status: 520,
              statusText: "3p fetch suppressed",
            });
          }
          throw err;
        }
      }) as typeof fetch;
    } catch {}

    // Wrap console.error to suppress noisy third-party "Failed to fetch" logs (FullStory/Mapbox)
    const origConsoleError = console.error.bind(console);
    const consoleWithOrig = console as ConsoleWithOrigError;
    try {
      consoleWithOrig.__orig_error__ = origConsoleError;
    } catch {}
    consoleWithOrig.error = (...args: unknown[]) => {
      try {
        const joined = args
          .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
          .join(" ")
          .toLowerCase();
        // Swallow noisy third-party fetch/abort errors from Mapbox/FullStory
        if (
          ((/failed to load resource/.test(joined) ||
            /failed to fetch/.test(joined) ||
            /aborterror/.test(joined)) &&
            (/fullstory\.com/.test(joined) ||
              /mapbox/.test(joined) ||
              /yourstorebox\.com/.test(joined))) ||
          /signal is aborted/.test(joined) ||
          /rastertilesource\.aborttile/i.test(joined) ||
          /sourcecache\._aborttile/i.test(joined) ||
          /tile not found/i.test(joined) ||
          /\.vector\.pbf.*404/i.test(joined) ||
          /mapbox-incidents.*404/i.test(joined) ||
          /mapbox\.mapbox-incidents-v1.*404/i.test(joined) ||
          /mapbox-traffic.*404/i.test(joined) ||
          /mapbox\.mapbox-traffic-v1.*404/i.test(joined) ||
          /api\.mapbox\.com.*404/i.test(joined) ||
          /server responded with a status of 404/i.test(joined) ||
          /server responded with a status of 400/i.test(joined) ||
          /unimplemented type.*3/i.test(joined) ||
          /vector tile.*error/i.test(joined) ||
          /yourstorebox\.com.*400/i.test(joined) ||
          /_next\/image.*400/i.test(joined) ||
          /ERR_CONNECTION_REFUSED/i.test(joined) ||
          /Failed to load resource: net::ERR_CONNECTION_REFUSED/i.test(
            joined,
          ) ||
          /Failed to fetch/i.test(joined) ||
          /NetworkError/i.test(joined) ||
          /Failed to get signed URL: 520/i.test(joined)
        ) {
          return;
        }
      } catch {
        // fallthrough to original
      }
      return origConsoleError(...args);
    };

    const onUnhandled = (e: PromiseRejectionEvent) => {
      try {
        const reason: unknown = e?.reason || e;
        const reasonObj = reason as {
          message?: string;
          stack?: string;
          name?: string;
        } | null;
        const msg = reasonObj?.message || String(reason);
        // ignore FullStory fetch noise and Mapbox glyph/tile failures
        const reasonStr = (msg || "") + " " + (reasonObj?.stack || "");

        // Suppress Mapbox AbortError noise (internal cancellations) and other mapbox fetch failures
        if (
          /fullstory\.com/i.test(reasonStr) ||
          /mapbox/i.test(reasonStr) ||
          /fonts\.mapbox\.com/i.test(reasonStr) ||
          /api\.mapbox\.com/i.test(reasonStr) ||
          /rastertilesource\.aborttile/i.test(reasonStr) ||
          /sourcecache\._aborttile/i.test(reasonStr) ||
          /signal is aborted/i.test(reasonStr) ||
          reasonObj?.name === "AbortError"
        ) {
          if (typeof e.preventDefault === "function") e.preventDefault();
          return;
        }
        console.error("Unhandled promise rejection:", reason);
        // If it's a network/fetch failure, surface a friendly toast
        if (msg && /failed to fetch/i.test(msg)) {
          toast.error(
            "Network request failed: some resources (Mapbox) could not be loaded. Check token or network.",
          );
        }
        // prevent the default logging in some browsers
        if (typeof e.preventDefault === "function") e.preventDefault();
      } catch (err) {
        console.error(err);
      }
    };

    const onError = (ev: ErrorEvent) => {
      try {
        // Ignore FullStory/Mapbox resource errors (prevent default logging)
        if (
          ev &&
          typeof ev.filename === "string" &&
          (ev.filename.includes("fullstory.com") || /mapbox/i.test(ev.filename))
        ) {
          try {
            ev.preventDefault?.();
          } catch {}
          return;
        }

        // Resource loading errors without details (img/script/link) — ignore
        const tgt = (ev.target as unknown as ErrorEventTarget) || null;
        const tag = tgt?.tagName ? String(tgt.tagName).toUpperCase() : "";
        if (tag === "IMG" || tag === "SCRIPT" || tag === "LINK") {
          try {
            ev.preventDefault?.();
          } catch {}
          return;
        }

        // Prefer ErrorEvent.error.message when available
        const errObj =
          (ev.error as { message?: string; name?: string } | null) || null;
        const msg = errObj?.message || ev.message || "";

        // Suppress AbortError messages (including "signal is aborted without reason")
        const isAbortLike =
          /aborterror/i.test(msg) ||
          /signal is aborted/i.test(msg) ||
          (errObj && errObj.name === "AbortError");
        if (isAbortLike) {
          try {
            ev.preventDefault?.();
          } catch {}
          return;
        }

        // If we still don't have meaningful details, skip logging
        if (!msg && !ev.filename) return;

        // Log succinctly
        console.warn(
          "Global error:",
          msg || "(no message)",
          ev.filename || "",
          ev.lineno || "",
          ev.colno || "",
        );

        // Optional toast for first‑party network failures
        if (msg && /failed to fetch/i.test(msg)) {
          toast.error(
            "Network request failed: some resources could not be loaded.",
          );
        }
      } catch (err) {
        console.error(err);
      }
    };

    window.addEventListener("unhandledrejection", onUnhandled, {
      capture: true,
    });
    window.addEventListener("error", onError, { capture: true });

    return () => {
      window.removeEventListener("unhandledrejection", onUnhandled);
      window.removeEventListener("error", onError);
      try {
        // restore original console.error if we replaced it
        if (consoleWithOrig.__orig_error__) {
          consoleWithOrig.error = consoleWithOrig.__orig_error__;
          delete consoleWithOrig.__orig_error__;
        }
      } catch {}
    };
  }, []);

  useEffect(() => {
    // Ensure Stripe.js is loaded for redirectToCheckout
    const windowWithStripe = window as WindowWithStripe;
    if (typeof window !== "undefined" && !windowWithStripe.Stripe) {
      const s = document.createElement("script");
      s.src = "https://js.stripe.com/v3/";
      s.async = true;
      document.head.appendChild(s);
    }
  }, []);

  return (
    <I18nProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <FavoritesProvider>
              <TooltipProvider>
                <Toaster />
                <Sonner />
                <BrowserRouter>
                  <ScrollToTop />
                  <ConditionalHeader />
                  <main className="min-h-[calc(100vh-8rem)]">
                    <Routes>
                      <Route path="/" element={<Index />} />
                      <Route
                        path="/user"
                        element={
                          <Suspense fallback={<PageLoadingFallback />}>
                            <User />
                          </Suspense>
                        }
                      />
                      <Route
                        path="/profile"
                        element={
                          <Suspense fallback={<ProfilePageSkeleton />}>
                            <Profile />
                          </Suspense>
                        }
                      />
                      <Route
                        path="/comparison"
                        element={
                          <Suspense fallback={<PageLoadingFallback />}>
                            <Comparison />
                          </Suspense>
                        }
                      />
                      <Route
                        path="/browse"
                        element={
                          <ErrorBoundaryWrapper>
                            <Browse />
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/confirmation"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <Confirmation />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/transport"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <Transport />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/l/:slugId"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<ListingDetailSkeleton />}>
                              <ListingDetail />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/admin"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<AdminPageSkeleton />}>
                              <Admin />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/terms"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <Terms />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/support"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <Support />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/how-it-works"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <HowItWorks />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/feedback"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <Feedback />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/auth/v1/callback"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <AuthCallback />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/claim/:token"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <Claim />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/claim/invalid"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <ClaimInvalid />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/claim/expired"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <ClaimExpired />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/claim/already-claimed"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <ClaimAlreadyClaimed />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      <Route
                        path="/claim/success/:claimId"
                        element={
                          <ErrorBoundaryWrapper>
                            <Suspense fallback={<PageLoadingFallback />}>
                              <ClaimSuccess />
                            </Suspense>
                          </ErrorBoundaryWrapper>
                        }
                      />
                      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </main>
                  <ConditionalFooter />
                  <AuthModal />
                  <CookieConsent />
                </BrowserRouter>
              </TooltipProvider>
            </FavoritesProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
}

// Prevent multiple createRoot calls (HMR can re-execute module). Store root on window.
const container = document.getElementById("root")!;
const windowWithAppRoot = window as WindowWithStripe;
if (!windowWithAppRoot.__app_root) {
  windowWithAppRoot.__app_root = createRoot(container);
}
windowWithAppRoot.__app_root.render(<App />);

// Handle HMR teardown to avoid duplicate roots in dev
const importMetaWithHot = import.meta as unknown as ImportMetaWithHot;
if (importMetaWithHot.hot) {
  importMetaWithHot.hot.dispose(() => {
    try {
      windowWithAppRoot.__app_root?.unmount?.();
      windowWithAppRoot.__app_root = undefined;
    } catch {
      // ignore
    }
  });
}
