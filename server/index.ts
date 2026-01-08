import "dotenv/config";
import express from "express";
import cors from "cors";
import { handleDemo } from "./routes/demo";
import { handleNotify } from "./routes/notify";
import { handleEnsureProfile } from "./routes/ensure-profile";
import { handleValidateReferralCode } from "./routes/validate-referral-code";
import { handleMagicLinkSend } from "./routes/magic-link-send";
import { handleMagicLinkVerify } from "./routes/magic-link-verify";
import { handleFeedback } from "./routes/feedback";
import { handleReportListing } from "./routes/report-listing";
import { handleRetryFailedEmails } from "./routes/retry-failed-emails";

export function createServer() {
  const app = express();

  // Middleware
  app.use(
    cors({
      origin: "*",
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "x-admin-token"],
      credentials: false,
    }),
  );

  // Custom JSON parser (fix for express.json() not working)
  // Skip body parsing for multipart/form-data (let multer handle it)
  app.use((req, res, next) => {
    const contentType = req.headers["content-type"] || "";

    // Skip multipart/form-data - multer will handle it
    if (contentType.includes("multipart/form-data")) {
      return next();
    }

    if (contentType.includes("application/json")) {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });
      req.on("end", () => {
        try {
          req.body = JSON.parse(body);
        } catch {
          req.body = {};
        }
        next();
      });
      // Don't call next() here - wait for 'end' event
    } else {
      next();
    }
  });

  // Skip urlencoded for multipart/form-data
  app.use((req, res, next) => {
    const contentType = req.headers["content-type"] || "";
    if (contentType.includes("multipart/form-data")) {
      return next();
    }
    express.urlencoded({ extended: true, limit: "12mb" })(req, res, next);
  });

  // Set security headers to prevent CORB errors
  app.use((req, res, next) => {
    // Set CORS headers for all responses
    if (!res.headersSent) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, x-admin-token",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
    }

    // Override res.json to always set proper Content-Type
    const originalJson = res.json.bind(res);
    res.json = function (body: unknown) {
      if (!res.headersSent) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      return originalJson(body);
    };

    // Override res.send to set proper Content-Type if not already set
    const originalSend = res.send.bind(res);
    res.send = function (body: unknown) {
      if (!res.headersSent && !res.getHeader("Content-Type")) {
        // Try to detect content type
        if (typeof body === "string") {
          try {
            JSON.parse(body);
            res.setHeader("Content-Type", "application/json; charset=utf-8");
          } catch {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
          }
        } else if (Buffer.isBuffer(body)) {
          res.setHeader("Content-Type", "application/octet-stream");
        } else {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
        }
      }
      return originalSend(body);
    };

    next();
  });

  // Handle OPTIONS preflight requests for all routes
  app.use((req, res, next) => {
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, x-admin-token",
      );
      res.setHeader("Access-Control-Max-Age", "86400"); // 24 hours
      res.status(200).end();
    } else {
      next();
    }
  });

  // Log all requests (after JSON parsing)
  app.use((req, res, next) => {
    next();
  });

  // Content Security Policy middleware
  app.use((req, res, next) => {
    // Set CSP headers for development
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; " +
        "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://api.mapbox.com https://js.stripe.com https://js.fullstory.com; " +
        "worker-src 'self' blob:; " +
        "style-src 'self' 'unsafe-inline' https://api.mapbox.com https://fonts.googleapis.com; " +
        "style-src-elem 'self' 'unsafe-inline' https://api.mapbox.com https://fonts.googleapis.com; " +
        "img-src 'self' data: blob: https: http:; " +
        "font-src 'self' https://api.mapbox.com https://fonts.gstatic.com; " +
        "connect-src 'self' https://api.mapbox.com https://events.mapbox.com https://api.stripe.com https://api.fullstory.com https://*.supabase.co wss://*.supabase.co; " +
        "frame-src 'self' https://js.stripe.com; " +
        "object-src 'none'; " +
        "base-uri 'self'; " +
        "form-action 'self';",
    );
    next();
  });

  // Example API routes
  app.get("/api/ping", (_req, res) => {
    const ping = process.env.PING_MESSAGE ?? "ping";
    res.json({ message: ping });
  });

  // Test route to verify report-listing handler is loaded
  app.get("/api/test-report-handler", (_req, res) => {
    res.json({
      ok: true,
      handlerExists: typeof handleReportListing === "function",
      message: "Report listing handler is loaded",
    });
  });

  // Runtime env diagnostics (no secrets leaked)
  app.get("/api/env-check", (req, res, next) => {
    const { handleEnvCheck } = require("./routes/env-check");
    return handleEnvCheck(req, res, next);
  });

  app.get("/api/demo", handleDemo);
  app.post("/api/notify", handleNotify);
  app.post("/api/feedback", handleFeedback);
  app.post("/api/report-listing", handleReportListing);

  // Magic link endpoints (custom implementation for multiple uses)
  app.post("/api/magic-link/send", handleMagicLinkSend);
  app.get("/auth/callback", handleMagicLinkVerify);

  app.get("/api/check-webhook-logs", (req, res, next) => {
    const { handleCheckWebhookLogs } = require("./routes/check-webhook-logs");
    return handleCheckWebhookLogs(req, res, next);
  });
  app.get("/api/check-recent-webhooks", (req, res, next) => {
    const {
      handleCheckRecentWebhooks,
    } = require("./routes/check-recent-webhooks");
    return handleCheckRecentWebhooks(req, res, next);
  });
  app.post("/api/simulate-booking", (req, res, next) => {
    const { handleSimulateBooking } = require("./routes/simulate-booking");
    return handleSimulateBooking(req, res, next);
  });
  app.post("/api/manual-webhook-trigger", (req, res, next) => {
    const {
      handleManualWebhookTrigger,
    } = require("./routes/manual-webhook-trigger");
    return handleManualWebhookTrigger(req, res, next);
  });
  app.post("/api/import-listings", (req, res, next) => {
    // lazy load to avoid TS import issues if package missing
    const { handleImport } = require("./routes/import-listings");
    return handleImport(req, res, next);
  });

  // Also support GET with url query to avoid body stream issues from some proxies
  app.get("/api/import-listings", (req, res, next) => {
    // Attach expected body shape and delegate
    req.body = { url: req.query.url };
    const { handleImport } = require("./routes/import-listings");
    return handleImport(req, res, next);
  });

  // Geocode proxy (server-side optional)
  app.get("/api/geocode", (req, res, next) => {
    const { handleGeocode } = require("./routes/geocode");
    return handleGeocode(req, res, next);
  });

  // Public listings endpoint (fallback seed data)
  app.get("/api/public-listings", (req, res, next) => {
    const { handlePublicListings } = require("./routes/public-listings");
    return handlePublicListings(req, res, next);
  });

  // Allow clients to create/upsert a listing via server (will use service role if configured)
  app.post("/api/listings", (req, res, next) => {
    const { handleCreateListing } = require("./routes/create-listing");
    return handleCreateListing(req, res, next);
  });

  // Associate existing listings with the logged-in user (by email)
  app.post("/api/listings/claim", (req, res, next) => {
    const { handleListingsClaim } = require("./routes/listings-claim");
    return handleListingsClaim(req, res, next);
  });

  // Public: fetch single listing detail by id
  app.get("/api/listings/:id", (req, res, next) => {
    const { handleListingDetail } = require("./routes/listing-detail");
    return handleListingDetail(req, res, next);
  });
  app.get("/api/listing", (req, res, next) => {
    const { handleListingDetail } = require("./routes/listing-detail");
    return handleListingDetail(req, res, next);
  });

  // Map style fallback (raster tiles from OpenStreetMap)
  app.get("/api/map-style", (req, res, next) => {
    const { handleMapStyle } = require("./routes/map-style");
    return handleMapStyle(req, res, next);
  });

  // SEO endpoints
  app.get("/sitemap.xml", (req, res, next) => {
    const { handleSitemap } = require("./routes/sitemap");
    return handleSitemap(req, res, next);
  });
  app.get("/robots.txt", (req, res, next) => {
    const { handleRobots } = require("./routes/robots");
    return handleRobots(req, res, next);
  });

  // Map resource proxy to avoid cross-origin/blocked fetches from the browser
  app.get("/api/map-proxy", (req, res, next) => {
    const { handleMapProxy } = require("./routes/map-proxy");
    return handleMapProxy(req, res, next);
  });

  // Validate Mapbox token/server connectivity
  app.get("/api/validate-mapbox", (req, res, next) => {
    const { handleValidateMapbox } = require("./routes/validate-mapbox");
    return handleValidateMapbox(req, res, next);
  });

  // Create Stripe Checkout Session
  app.post("/api/create-checkout-session", (req, res, next) => {
    const {
      handleCreateCheckoutSession,
    } = require("./routes/create-checkout-session");
    return handleCreateCheckoutSession(req, res, next);
  });

  // Check listing availability for booking dates
  app.get("/api/check-listing-availability", (req, res, next) => {
    const {
      handleCheckListingAvailability,
    } = require("./routes/check-listing-availability");
    return handleCheckListingAvailability(req, res, next);
  });

  // Migrate old bookings that have cycle as period name instead of date
  app.post("/api/migrate-old-bookings", (req, res, next) => {
    const {
      handleMigrateOldBookings,
    } = require("./routes/migrate-old-bookings");
    return handleMigrateOldBookings(req, res, next);
  });

  // Save IBAN for payout verification
  app.post("/api/save-iban", (req, res, next) => {
    const { handleSaveIban } = require("./routes/save-iban");
    return handleSaveIban(req, res, next);
  });

  // Booking details lookup by Stripe session id
  app.get("/api/booking", (req, res, next) => {
    const { handleBookingDetails } = require("./routes/booking");
    return handleBookingDetails(req, res, next);
  });

  // Claim a booking (associate email with session id) when webhooks are unavailable
  app.post("/api/booking/claim", (req, res, next) => {
    const { handleBookingClaim } = require("./routes/booking-claim");
    return handleBookingClaim(req, res, next);
  });

  // Create participants for conversation
  app.post("/api/create/participants", (req, res, next) => {
    const {
      handleCreateParticipants,
    } = require("./routes/create-participants");
    return handleCreateParticipants(req, res, next);
  });

  // Mark messages as read
  app.post("/api/mark-messages-read", (req, res, next) => {
    const { handleMarkMessagesRead } = require("./routes/mark-messages-read");
    return handleMarkMessagesRead(req, res, next);
  });

  // Find booking by ID
  app.get("/api/find/booking", (req, res, next) => {
    const { handleFindBooking } = require("./routes/find-booking");
    return handleFindBooking(req, res, next);
  });

  // Find booking by title
  app.get("/api/find/booking-by-title", (req, res, next) => {
    const {
      handleFindBookingByTitle,
    } = require("./routes/find-booking-by-title");
    return handleFindBookingByTitle(req, res, next);
  });

  // List all bookings
  app.get("/api/list/all-bookings", (req, res, next) => {
    const { handleListAllBookings } = require("./routes/list-all-bookings");
    return handleListAllBookings(req, res, next);
  });

  // Update conversation title
  app.post("/api/update/conversation-title", (req, res, next) => {
    const {
      handleUpdateConversationTitle,
    } = require("./routes/update-conversation-title");
    return handleUpdateConversationTitle(req, res, next);
  });

  // Create missing conversations for all bookings
  app.post("/api/create/missing-conversations", (req, res, next) => {
    const {
      handleCreateMissingConversations,
    } = require("./routes/create-missing-conversations");
    return handleCreateMissingConversations(req, res, next);
  });

  // Ensure chat exists between buyer and owner
  app.post("/api/ensure/chat-exists", (req, res, next) => {
    const { handleEnsureChatExists } = require("./routes/ensure-chat-exists");
    return handleEnsureChatExists(req, res, next);
  });

  // Create conversation for booking
  app.post("/api/create/booking-conversation", (req, res, next) => {
    const {
      handleCreateBookingConversation,
    } = require("./routes/create-booking-conversation");
    return handleCreateBookingConversation(req, res, next);
  });

  // Get all conversations
  app.get("/api/conversations", (req, res, next) => {
    const { handleGetConversations } = require("./routes/get-conversations");
    return handleGetConversations(req, res, next);
  });

  // Send message
  app.post("/api/send-message", (req, res, next) => {
    const { handleSendMessage } = require("./routes/send-message");
    return handleSendMessage(req, res, next);
  });

  app.post("/api/support/conversation", (req, res, next) => {
    const {
      handleCreateSupportConversation,
    } = require("./routes/create-support-conversation");
    return handleCreateSupportConversation(req, res, next);
  });

  app.get("/api/support/conversations", (req, res, next) => {
    const {
      handleGetSupportConversations,
    } = require("./routes/get-support-conversations");
    return handleGetSupportConversations(req, res, next);
  });

  app.get("/api/support/messages/:conversationId", (req, res, next) => {
    const {
      handleGetSupportMessages,
    } = require("./routes/get-support-messages");
    return handleGetSupportMessages(req, res, next);
  });

  // Stripe webhook endpoint: use express.raw for raw body so signature verification works.
  // Note: this route registers before the generic json parser for safety in deployments that
  // apply middleware in order. We explicitly call express.raw here.
  app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json" }),
    (req, res, next) => {
      const { handleStripeWebhook } = require("./routes/stripe-webhook");
      return handleStripeWebhook(req, res, next);
    },
  );

  // Admin: inspect listings via service role key
  app.get("/api/admin/listings", (req, res, next) => {
    const { handleAdminListings } = require("./routes/admin-listings");
    return handleAdminListings(req, res, next);
  });
  // Admin: update listing
  app.patch("/api/admin/listings/:id", (req, res, next) => {
    const {
      handleAdminUpdateListing,
    } = require("./routes/admin-update-listing");
    return handleAdminUpdateListing(req, res, next);
  });
  // Admin: approve-all admin-created listings
  app.post("/api/admin/approve-all", (req, res, next) => {
    const { handleAdminApproveAll } = require("./routes/admin-approve-all");
    return handleAdminApproveAll(req, res, next);
  });
  // Admin: delete listing
  app.delete("/api/admin/listings/:id", (req, res, next) => {
    const {
      handleAdminDeleteListing,
    } = require("./routes/admin-delete-listing");
    return handleAdminDeleteListing(req, res, next);
  });
  // Admin: create listing
  app.post("/api/admin/listings", (req, res, next) => {
    const {
      handleAdminCreateListing,
    } = require("./routes/admin-create-listing");
    return handleAdminCreateListing(req, res, next);
  });

  // Admin: get IBAN submissions
  app.get("/api/admin/iban-submissions", (req, res, next) => {
    const {
      handleAdminIbanSubmissions,
    } = require("./routes/admin-iban-submissions");
    return handleAdminIbanSubmissions(req, res, next);
  });

  app.get("/api/admin/feedback-stats", (req, res, next) => {
    const {
      handleAdminFeedbackStats,
    } = require("./routes/admin-feedback-stats");
    return handleAdminFeedbackStats(req, res, next);
  });

  // Admin: get listing reports
  app.get("/api/admin/reports", (req, res, next) => {
    const { handleAdminReports } = require("./routes/admin-reports");
    return handleAdminReports(req, res, next);
  });

  // Admin: update report status
  app.patch("/api/admin/reports/:id", (req, res, next) => {
    const { handleAdminUpdateReport } = require("./routes/admin-update-report");
    return handleAdminUpdateReport(req, res, next);
  });

  // Admin: get ghost listings with emails
  app.get("/api/admin/ghost-listings", (req, res, next) => {
    console.log("🚀 Route /api/admin/ghost-listings matched!");
    try {
      const {
        handleGetGhostListings,
      } = require("./routes/admin-ghost-listings");
      console.log("✅ Handler loaded successfully");
      return handleGetGhostListings(req, res, next);
    } catch (err: unknown) {
      console.error("❌ Error loading admin-ghost-listings handler:", err);
      const errorStack = err instanceof Error ? err.stack : undefined;
      console.error("Error stack:", errorStack);
      return res.status(500).json({
        ok: false,
        error: "Failed to load handler",
        details: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Admin: send emails to ghost listing sellers
  app.post("/api/admin/ghost-listings/send-emails", (req, res, next) => {
    const {
      handleSendGhostListingEmails,
    } = require("./routes/admin-ghost-listings");
    return handleSendGhostListingEmails(req, res, next);
  });

  // NOTE: Ghost listing claims endpoints removed
  // Ghost claims now create listings directly in the listings table with status="pending"
  // Admin panel uses standard /api/admin/listings endpoints for approval/rejection

  // Removed endpoints:
  // - GET /api/admin/ghost-claims (no longer needed - use /api/admin/listings?status=pending)
  // - POST /api/admin/ghost-claims/:id/approve (use PATCH /api/admin/listings/:id with status=approved)
  // - POST /api/admin/ghost-claims/:id/reject (use PATCH /api/admin/listings/:id with status=rejected)

  // Admin: get conversation for listing
  app.get("/api/admin/conversation/:listingId", (req, res, next) => {
    const { handleAdminConversation } = require("./routes/admin-conversation");
    return handleAdminConversation(req, res, next);
  });

  // Claim existing user-created listings by email once authenticated
  app.post("/api/listings/claim", (req, res, next) => {
    const { handleListingsClaim } = require("./routes/listings-claim");
    return handleListingsClaim(req, res, next);
  });

  // Upload listing photo (server-side, stores in private bucket and returns signed URL)
  app.post("/api/upload-listing-photo", (req, res, next) => {
    const {
      handleUploadListingPhoto,
    } = require("./routes/upload-listing-photo");
    return handleUploadListingPhoto(req, res, next);
  });

  // Upload single photo for a listing (FormData version)
  app.post("/api/upload-listing-photo-form", (req, res, next) => {
    const {
      handleUploadListingPhotoForm,
    } = require("./routes/upload-listing-photo-form");
    return handleUploadListingPhotoForm(req, res, next);
  });

  // Upload multiple photos for a listing
  app.post("/api/upload-listing-photos", (req, res, next) => {
    const {
      handleUploadListingPhotos,
    } = require("./routes/upload-listing-photos");
    return handleUploadListingPhotos(req, res, next);
  });

  // Refresh expired photo URLs
  app.get("/api/refresh-photo-url", (req, res, next) => {
    const { handleRefreshPhotoUrl } = require("./routes/refresh-photo-url");
    return handleRefreshPhotoUrl(req, res, next);
  });

  // Listing photos API routes
  app.post("/api/listing-photos/upload", (req, res, next) => {
    const { handleUploadListingPhoto } = require("./routes/listing-photos");
    return handleUploadListingPhoto(req, res, next);
  });

  app.get("/api/listing-photos/:listing_id", (req, res, next) => {
    const { handleGetListingPhotos } = require("./routes/listing-photos");
    return handleGetListingPhotos(req, res, next);
  });

  app.delete("/api/listing-photos/:photo_id", (req, res, next) => {
    const { handleDeleteListingPhoto } = require("./routes/listing-photos");
    return handleDeleteListingPhoto(req, res, next);
  });

  app.patch("/api/listing-photos/:photo_id/set-primary", (req, res, next) => {
    const { handleSetPrimaryPhoto } = require("./routes/listing-photos");
    return handleSetPrimaryPhoto(req, res, next);
  });

  // Facility photos endpoints
  app.post("/api/facility-photos/upload", (req, res, next) => {
    const { handleUploadFacilityPhoto } = require("./routes/facility-photos");
    return handleUploadFacilityPhoto(req, res, next);
  });

  app.get("/api/facility-photos/:facility_id", (req, res, next) => {
    const { handleGetFacilityPhotos } = require("./routes/facility-photos");
    return handleGetFacilityPhotos(req, res, next);
  });

  app.delete("/api/facility-photos/:photo_id", (req, res, next) => {
    const { handleDeleteFacilityPhoto } = require("./routes/facility-photos");
    return handleDeleteFacilityPhoto(req, res, next);
  });

  // Create signed URL for a private listing photo (server-side)
  app.get("/api/listing-photo", (req, res, next) => {
    const { handleListingPhoto } = require("./routes/listing-photo");
    return handleListingPhoto(req, res, next);
  });

  // Batch create signed URLs for multiple listing photos
  app.post("/api/listing-photos-batch", async (req, res) => {
    try {
      const { paths } = req.body;

      if (!Array.isArray(paths)) {
        return res.status(400).json({ error: "Paths must be an array" });
      }

      const SUPABASE_URL =
        process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SERVICE_KEY =
        process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

      if (!SUPABASE_URL || !SERVICE_KEY) {
        return res.status(500).json({ error: "Supabase not configured" });
      }

      const { createClient } = await import("@supabase/supabase-js");
      const supa = createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: { persistSession: false },
      });

      const bucket = "listing-photos-private";
      const results = {};

      // Process all paths in parallel
      const promises = paths.map(async (path) => {
        try {
          // Check if file exists
          const { data: fileData, error: downloadError } = await supa.storage
            .from(bucket)
            .download(path);

          if (downloadError || !fileData) {
            return { path, url: "/placeholder.svg", placeholder: true };
          }

          const { data: signedData, error } = await supa.storage
            .from(bucket)
            .createSignedUrl(path, 3600);

          if (error) {
            return { path, url: "/placeholder.svg", placeholder: true };
          }

          return { path, url: signedData.signedUrl, placeholder: false };
        } catch {
          return { path, url: "/placeholder.svg", placeholder: true };
        }
      });

      const responses = await Promise.all(promises);

      responses.forEach(({ path, url, placeholder }) => {
        results[path] = { url, placeholder };
      });

      res.json({ ok: true, results });
    } catch (e: unknown) {
      console.error("Batch listing photos error", e);
      const errorMessage = e instanceof Error ? e.message : String(e);
      res.status(500).json({ error: errorMessage });
    }
  });

  app.post("/api/admin/run", (req, res, next) => {
    const { handleAdminTemporary } = require("./routes/admin-temporary");
    return handleAdminTemporary(req, res, next);
  });

  app.get("/api/favorites", (req, res, next) => {
    const { getFavorites } = require("./routes/favorites");
    return getFavorites(req, res, next);
  });

  app.get("/api/favorites/debug", (req, res, next) => {
    const { debugFavorites } = require("./routes/favorites");
    return debugFavorites(req, res, next);
  });

  app.get("/api/favorites/test", (req, res) => {
    console.log("🧪 Test GET endpoint hit!");
    res.json({
      message: "Test GET endpoint working",
      timestamp: new Date().toISOString(),
      serverTime: new Date().toISOString(),
    });
  });

  app.post("/api/favorites/test", (req, res) => {
    console.log("🧪 Test POST endpoint hit!", {
      body: req.body,
      bodyType: typeof req.body,
      headers: req.headers,
    });

    // Try to parse JSON manually
    let parsedBody = req.body;
    console.log("🔍 Checking body for manual parsing:", {
      hasBody: !!req.body,
      bodyType: typeof req.body,
      bodyKeys: req.body ? Object.keys(req.body) : "no body",
      isBuffer: req.body && req.body.type === "Buffer",
    });

    if (
      req.body &&
      typeof req.body === "object" &&
      req.body.type === "Buffer"
    ) {
      try {
        const jsonString = Buffer.from(req.body.data).toString("utf8");
        parsedBody = JSON.parse(jsonString);
        console.log("🔧 Manually parsed JSON:", parsedBody);
      } catch (e) {
        console.error("❌ Failed to parse JSON manually:", e);
      }
    } else {
      console.log("❌ Body is not a Buffer, skipping manual parsing");
    }

    res.json({
      message: "Test POST endpoint working",
      receivedBody: req.body,
      parsedBody: parsedBody,
      timestamp: new Date().toISOString(),
    });
  });

  // Raw body parsing test
  app.post("/api/favorites/test-raw", (req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
    });
    req.on("end", () => {
      console.log("🧪 Raw body test:", {
        rawBody: body,
        bodyLength: body.length,
      });

      let parsedBody = null;
      try {
        parsedBody = JSON.parse(body);
        console.log("🔧 Raw parsed JSON:", parsedBody);
      } catch (e) {
        console.error("❌ Failed to parse raw JSON:", e);
      }

      res.json({
        message: "Raw body test working",
        rawBody: body,
        parsedBody: parsedBody,
        timestamp: new Date().toISOString(),
      });
    });
  });

  app.get("/api/favorites/test-auth", (req, res, next) => {
    const { testAuth } = require("./routes/favorites");
    return testAuth(req, res, next);
  });

  app.post("/api/favorites", (req, res, next) => {
    const { addToFavorites } = require("./routes/favorites");
    return addToFavorites(req, res, next);
  });

  app.delete("/api/favorites/:listingId", (req, res, next) => {
    const { removeFromFavorites } = require("./routes/favorites");
    return removeFromFavorites(req, res, next);
  });

  app.get("/api/favorites/:listingId/status", (req, res, next) => {
    const { isFavorite } = require("./routes/favorites");
    return isFavorite(req, res, next);
  });

  app.get("/api/check-listing-exists/:listingId", (req, res, next) => {
    const { checkListingExists } = require("./routes/check-listing-exists");
    return checkListingExists(req, res, next);
  });

  // Ghost listing endpoints
  app.get("/api/ghost-listings/:token", (req, res, next) => {
    const { handleGetGhostListing } = require("./routes/ghost-listing-get");
    return handleGetGhostListing(req, res, next);
  });

  app.post("/api/ghost-listings/:token/claim", (req, res, next) => {
    const { handleClaimGhostListing } = require("./routes/ghost-listing-claim");
    return handleClaimGhostListing(req, res, next);
  });

  // Create ghost listing from scraped data (for scraper integration)
  app.post("/api/ghost-listings/create", (req, res, next) => {
    const {
      handleCreateGhostListing,
    } = require("./routes/ghost-listing-create");
    return handleCreateGhostListing(req, res, next);
  });

  app.get("/api/test-listings-query", (req, res, next) => {
    const { testListingsQuery } = require("./routes/test-listings-query");
    return testListingsQuery(req, res, next);
  });

  // Ensure profile exists for authenticated user
  app.post("/api/ensure-profile", handleEnsureProfile);
  app.post("/api/validate-referral-code", handleValidateReferralCode);

  // Failed emails retry endpoint (admin only - check token in handler if needed)
  app.get("/api/admin/retry-failed-emails", (req, res, next) => {
    const token =
      req.headers["x-admin-token"] ||
      req.headers.authorization?.replace("Bearer ", "");
    if (!token || token !== process.env.ADMIN_TOKEN) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    handleRetryFailedEmails(req, res, next);
  });
  app.post("/api/admin/retry-failed-emails", (req, res, next) => {
    const token =
      req.headers["x-admin-token"] ||
      req.headers.authorization?.replace("Bearer ", "");
    if (!token || token !== process.env.ADMIN_TOKEN) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    handleRetryFailedEmails(req, res, next);
  });

  // Phone verification routes
  app.get("/api/verify-phone/test", (_req, res) => {
    res.json({ success: true, message: "Phone verification routes working" });
  });

  app.post("/api/verify-phone/initiate", async (req, res) => {
    try {
      const { handleVerifyPhoneInitiate } = await import(
        "./routes/verify-phone-initiate.js"
      );
      return handleVerifyPhoneInitiate(req, res, () => {});
    } catch (err: unknown) {
      console.error("[verify-phone/initiate] Import error:", err);
      return res
        .status(500)
        .json({ error: "Failed to load handler", details: String(err) });
    }
  });

  app.post("/api/verify-phone/verify", async (req, res) => {
    try {
      const { handleVerifyPhoneVerify } = await import(
        "./routes/verify-phone-verify.js"
      );
      return handleVerifyPhoneVerify(req, res, () => {});
    } catch (err: unknown) {
      console.error("[verify-phone/verify] Import error:", err);
      return res
        .status(500)
        .json({ error: "Failed to load handler", details: String(err) });
    }
  });

  app.get("/api/verify-phone/twiml", async (req, res) => {
    try {
      const { handleVerifyPhoneTwiml } = await import(
        "./routes/verify-phone-twiml.js"
      );
      return handleVerifyPhoneTwiml(req, res, () => {});
    } catch (err: unknown) {
      console.error("[verify-phone/twiml] Import error:", err);
      return res.status(500).send("Failed to load handler");
    }
  });

  app.post("/api/verify-phone/twiml-callback", async (req, res) => {
    try {
      const { handleVerifyPhoneTwimlCallback } = await import(
        "./routes/verify-phone-twiml-callback.js"
      );
      return handleVerifyPhoneTwimlCallback(req, res, () => {});
    } catch (err: unknown) {
      console.error("[verify-phone/twiml-callback] Import error:", err);
      return res.status(500).send("Failed to load handler");
    }
  });

  // Serve PDF files with correct content type
  app.get("/privacy-policy.pdf", (req, res) => {
    const path = require("path");
    const repoRoot = path.resolve(__dirname, "..");
    const pdfPath = path.join(repoRoot, "public", "privacy-policy.pdf");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline; filename=privacy-policy.pdf");
    res.sendFile(pdfPath);
  });

  return app;
}
