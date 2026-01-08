import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleAdminUpdateListing: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;
    if (!SUPA_URL || !SERVICE_KEY)
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured on server",
        missing: [
          !SUPA_URL ? "SUPABASE_URL (or VITE_SUPABASE_URL)" : null,
          !SERVICE_KEY
            ? "SUPABASE_SERVICE_ROLE (or SUPABASE_SERVICE_KEY)"
            : null,
        ]
          .filter(Boolean)
          .join(", "),
      });
    if (!ADMIN_TOKEN)
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });

    // protect endpoint: require x-admin-token header or Bearer token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk)
      return res.status(401).json({ ok: false, error: "Unauthorized" });

    const id = String(req.params.id || "");
    if (!id) return res.status(400).json({ ok: false, error: "Missing id" });

    console.log(`Admin updating listing ${id} with patch:`, req.body);

    const allowed = [
      "title",
      "subtitle",
      "priceperday",
      "pricePerDay",
      "image",
      "rating",
      "reviews",
      "badge",
      "sqm",
      "features",
      "description",
      "address",
      "latitude",
      "longitude",
      "type",
      "category",
      "status",
    ];
    const patch: Record<string, unknown> = {};
    for (const k of allowed) {
      if (k in req.body && typeof req.body === "object" && req.body !== null) {
        patch[k] = (req.body as Record<string, unknown>)[k];
      }
    }

    // Normalize price field
    if (patch.pricePerDay != null && patch.priceperday == null) {
      patch.priceperday = Number(patch.pricePerDay);
      delete patch.pricePerDay;
    }
    if (patch.priceperday != null)
      patch.priceperday = Number(patch.priceperday);
    if (Object.prototype.hasOwnProperty.call(patch, "sqm")) {
      patch.sqm =
        patch.sqm != null && patch.sqm !== ""
          ? Math.round(Number(patch.sqm))
          : null;
    }

    // Validate status if provided
    const moderationNote =
      (req.body?.moderation_note as string | undefined) ||
      (req.body?.note as string | undefined) ||
      undefined;
    if (patch.status != null) {
      const s = String(patch.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(s))
        return res.status(400).json({ ok: false, error: "Invalid status" });
      patch.status = s;
    }

    // If address provided without explicit lat/lng, attempt server-side geocode
    if (Object.prototype.hasOwnProperty.call(patch, "address")) {
      const addr = String(patch.address || "").trim();
      if (!addr) {
        // Clearing address: also clear coordinates
        patch.latitude = null;
        patch.longitude = null;
      } else if (
        !Object.prototype.hasOwnProperty.call(patch, "latitude") ||
        !Object.prototype.hasOwnProperty.call(patch, "longitude")
      ) {
        try {
          const token =
            process.env.MAPBOX_SECRET || process.env.VITE_MAPBOX_TOKEN;
          let done = false;
          if (token) {
            try {
              const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(addr)}.json?limit=1&access_token=${token}`;
              const resp = await fetch(url);
              if (resp.ok) {
                const data = await resp.json();
                if (
                  data &&
                  data.features &&
                  data.features[0] &&
                  data.features[0].center &&
                  data.features[0].center.length >= 2
                ) {
                  const [lng, lat] = data.features[0].center;
                  if (Number.isFinite(lat) && Number.isFinite(lng)) {
                    patch.latitude = Number(lat);
                    patch.longitude = Number(lng);
                    done = true;
                  }
                }
              }
            } catch {}
          }
          if (!done) {
            try {
              const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(addr)}&format=json&limit=1`;
              const resp = await fetch(url, {
                headers: {
                  Accept: "application/json",
                  "User-Agent": "appboxbox/1.0",
                },
              });
              if (resp.ok) {
                const data = await resp.json();
                if (Array.isArray(data) && data[0]) {
                  const lat = Number(data[0].lat);
                  const lng = Number(data[0].lon);
                  if (Number.isFinite(lat) && Number.isFinite(lng)) {
                    patch.latitude = lat;
                    patch.longitude = lng;
                  }
                }
              }
            } catch {}
          }
        } catch {
          // ignore geocode failure; keep existing lat/lng
        }
      }
    }

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Get existing row to detect status change and email
    const { data: existingData, error: existingError } = await supa
      .from("listings")
      .select("*")
      .eq("id", id)
      .single();

    if (existingError) {
      console.error("Error fetching existing listing:", existingError);
      return res.status(404).json({ ok: false, error: "Listing not found" });
    }

    const prev = existingData || null;

    const { data: updatedData, error: updateError } = await supa
      .from("listings")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();

    if (updateError) {
      console.error("Database update error:", updateError);
      return res.status(502).json({ ok: false, error: updateError.message });
    }

    const data = updatedData;

    try {
      if (
        prev &&
        patch.status &&
        String(prev.status || "") !== String(patch.status)
      ) {
        const act =
          patch.status === "approved"
            ? "approve"
            : patch.status === "rejected"
              ? "reject"
              : "reset";
        await supa.from("listing_moderation_audit").insert({
          listing_id: id,
          action: act,
          reason: moderationNote || null,
          actor: "admin",
        });
        // Send email and inbox message to owner when listing is approved
        try {
          const owner = prev?.owner_email || data?.owner_email || null;
          if (owner && patch.status === "approved") {
            // Send email notification
            console.log(
              "Sending approval email to owner:",
              owner,
              "for listing:",
              id,
            );
            try {
              const { sendEmail } = await import("../utils/email");
              const result = await sendEmail({
                to: owner,
                subject: "Your listings has been approved!",
                message: `Your listing "${data?.title || id}" has been approved! It is now visible to all users.`,
                meta: { listing_id: id, status: "approved" },
              });
              console.log("Approval email sent successfully:", result);
              // If email was saved locally or sent via webhook fallback, that's fine
              if (
                result.provider === "local-fallback" ||
                result.provider === "webhook-fallback"
              ) {
                console.log(
                  "Email handled via fallback mechanism:",
                  result.provider,
                );
              }
            } catch (emailErr) {
              const errorMsg =
                emailErr instanceof Error ? emailErr.message : String(emailErr);
              console.error("Failed to send approval email to owner:", {
                owner,
                listingId: id,
                error: errorMsg,
              });
              // Only try /api/notify if it's not a credits exceeded error (already handled by sendEmail)
              if (!errorMsg.includes("Maximum credits exceeded")) {
                try {
                  const fallbackResponse = await fetch(
                    `${process.env.BASE_URL || "http://localhost:8080"}/api/notify`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        userEmail: owner,
                        subject: "Your listings has been approved!",
                        message: `Your listing "${data?.title || id}" has been approved! It is now visible to all users.`,
                        meta: { listing_id: id, status: "approved" },
                      }),
                    },
                  );
                  if (fallbackResponse.ok) {
                    const fallbackResult = await fallbackResponse.json();
                    console.log(
                      "Fallback notification result:",
                      fallbackResult,
                    );
                  } else {
                    console.error(
                      "Fallback notification also failed:",
                      await fallbackResponse.text(),
                    );
                  }
                } catch (fallbackErr) {
                  console.error("Fallback notification error:", fallbackErr);
                }
              }
            }

            // Send inbox message to user's support conversation
            try {
              const normalizedEmail = String(owner).toLowerCase().trim();
              const supportBookingId = `support-${normalizedEmail}`;

              // Find or create support conversation
              let conversationId: string | null = null;
              const { data: existingConv } = await supa
                .from("conversations")
                .select("id")
                .eq("booking_id", supportBookingId)
                .maybeSingle();

              if (existingConv && existingConv.id) {
                conversationId = existingConv.id;
              } else {
                // Create support conversation if it doesn't exist
                const { data: newConv } = await supa
                  .from("conversations")
                  .insert({
                    booking_id: supportBookingId,
                    subject: `Support conversation for ${normalizedEmail}`,
                  })
                  .select("id")
                  .single();
                if (newConv && newConv.id) {
                  conversationId = newConv.id;
                }
              }

              // Send message to inbox
              if (conversationId) {
                await supa.from("messages").insert({
                  conversation_id: conversationId,
                  sender_email: "admin@boxbox.com",
                  content: "Your listings has been approved!",
                });
              }
            } catch (inboxErr) {
              console.warn("Failed to send inbox message:", inboxErr);
              // Don't fail if inbox message fails
            }
          } else if (owner) {
            // Send email for other status changes (rejected, etc.)
            console.log(
              "Sending status change email to owner:",
              owner,
              "for listing:",
              id,
              "status:",
              patch.status,
            );
            try {
              const { sendEmail } = await import("../utils/email");
              const subject =
                patch.status === "rejected"
                  ? "Your listing was rejected"
                  : "Listing status updated";
              const msgLines = [
                `Listing: ${data?.title || id}`,
                `Status: ${patch.status}`,
                moderationNote ? `Note: ${moderationNote}` : "",
              ]
                .filter(Boolean)
                .join("\n");
              const result = await sendEmail({
                to: owner,
                subject,
                message: msgLines,
                meta: { listing_id: id, status: patch.status },
              });
              console.log("Status change email sent successfully:", result);
            } catch (emailErr) {
              console.error("Failed to send status change email to owner:", {
                owner,
                listingId: id,
                status: patch.status,
                error:
                  emailErr instanceof Error
                    ? emailErr.message
                    : String(emailErr),
              });
              // Try fallback notification
              try {
                const subject =
                  patch.status === "rejected"
                    ? "Your listing was rejected"
                    : "Listing status updated";
                const msgLines = [
                  `Listing: ${data?.title || id}`,
                  `Status: ${patch.status}`,
                  moderationNote ? `Note: ${moderationNote}` : "",
                ]
                  .filter(Boolean)
                  .join("\n");
                const fallbackResponse = await fetch(
                  `${process.env.BASE_URL || "http://localhost:8080"}/api/notify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      userEmail: owner,
                      subject,
                      message: msgLines,
                      meta: { listing_id: id, status: patch.status },
                    }),
                  },
                );
                if (fallbackResponse.ok) {
                  console.log(
                    "Fallback notification sent successfully for status change",
                  );
                } else {
                  console.error(
                    "Fallback notification also failed:",
                    await fallbackResponse.text(),
                  );
                }
              } catch (fallbackErr) {
                console.error("Fallback notification error:", fallbackErr);
              }
            }
          }
        } catch (emailError) {
          console.error("Error in email notification block:", {
            listingId: id,
            error:
              emailError instanceof Error
                ? emailError.message
                : String(emailError),
          });
        }
      }
    } catch {}

    // Automatically remove listing if rejected
    if (patch.status === "rejected") {
      try {
        // Prefer soft delete when column exists
        const ts = new Date().toISOString();
        const soft = await supa
          .from("listings")
          .update({ deleted_at: ts })
          .eq("id", id);
        interface SupabaseResponse {
          error?: { message: string };
        }
        const softErr = (soft as SupabaseResponse).error || null;
        if (
          softErr &&
          /column\s+deleted_at/i.test(String(softErr.message || ""))
        ) {
          // Hard delete fallback if soft-delete column missing
          const del = await supa.from("listings").delete().eq("id", id);
          const delErr = (del as SupabaseResponse).error || null;
          if (delErr) {
            return res.status(502).json({
              ok: false,
              error: delErr.message || "Failed to delete rejected listing",
            });
          }
        } else if (softErr) {
          return res.status(502).json({
            ok: false,
            error: softErr.message || "Failed to delete rejected listing",
          });
        }
      } catch (e: unknown) {
        const errorMessage =
          e instanceof Error ? e.message : "Failed to delete rejected listing";
        return res.status(502).json({
          ok: false,
          error: errorMessage,
        });
      }
    }

    return res.json({ ok: true, row: data });
  } catch (e: unknown) {
    console.error(e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
