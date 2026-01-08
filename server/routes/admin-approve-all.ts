import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";

export const handleAdminApproveAll: RequestHandler = async (req, res) => {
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

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Approve ALL pending or NULL-status listings (both admin-created and user-submitted)
    // Prefer to skip soft-deleted rows when column exists
    interface UpdateResult {
      data?: Array<{
        id: string;
        title?: string;
        subtitle?: string;
        image?: string;
        priceperday?: number;
        price_per_day?: number;
        sqm?: number;
        address?: string;
        created_at?: string;
        owner_email?: string;
      }>;
      error?: { message: string };
    }
    let upd: UpdateResult | null = null;
    try {
      const q = supa
        .from("listings")
        .update({ status: "approved" })
        .neq("status", "approved")
        .select(
          "id,title,subtitle,image,priceperday,price_per_day,sqm,address,created_at",
        );
      // Try to exclude deleted rows if column present
      try {
        upd = await (
          q as unknown as {
            is: (
              col: string,
              val: null,
            ) => { or: (filter: string) => Promise<UpdateResult> };
          }
        )
          .is("deleted_at", null)
          .or("status.eq.pending,status.is.null");
      } catch {
        upd = await (
          q as unknown as { or: (filter: string) => Promise<UpdateResult> }
        ).or("status.eq.pending,status.is.null");
      }
    } catch (e) {
      upd = e instanceof Error ? { error: { message: e.message } } : null;
    }

    const error = upd?.error || null;
    if (error) return res.status(502).json({ ok: false, error: error.message });

    const rows = upd?.data || [];
    const updated = rows.length;

    try {
      if (rows && rows.length) {
        const inserts = rows.map((r) => ({
          listing_id: r.id,
          action: "approve",
          reason: "bulk approve (admin)",
          actor: "admin",
        }));
        await supa.from("listing_moderation_audit").insert(inserts);

        // Send email and inbox messages to listing owners
        const { sendEmail } = await import("../utils/email");
        interface ListingRow {
          id: string;
          title?: string;
          owner_email?: string;
        }
        const ownersWithListings = new Map<string, ListingRow[]>();

        // Group listings by owner email
        for (const row of rows) {
          const ownerEmail = row.owner_email || null;
          if (ownerEmail) {
            const normalizedEmail = String(ownerEmail).toLowerCase().trim();
            if (!ownersWithListings.has(normalizedEmail)) {
              ownersWithListings.set(normalizedEmail, []);
            }
            ownersWithListings.get(normalizedEmail)!.push(row);
          }
        }

        // Send notifications to each owner
        for (const [ownerEmail, ownerListings] of ownersWithListings) {
          try {
            const listingTitles = ownerListings
              .map((r) => r.title || r.id)
              .filter(Boolean)
              .join(", ");

            // Send email
            await sendEmail({
              to: ownerEmail,
              subject: "Your listings has been approved!",
              message: `Your listing${ownerListings.length > 1 ? "s" : ""} "${listingTitles}" ${ownerListings.length > 1 ? "have" : "has"} been approved! ${ownerListings.length > 1 ? "They are" : "It is"} now visible to all users.`,
              meta: {
                listingIds: ownerListings.map((r) => r.id),
                status: "approved",
              },
            });

            // Send inbox message
            try {
              const supportBookingId = `support-${ownerEmail}`;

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
                    subject: `Support conversation for ${ownerEmail}`,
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
          } catch (emailErr) {
            console.warn(
              `Failed to send approval email to ${ownerEmail}:`,
              emailErr,
            );
            // Continue with other owners even if one fails
          }
        }
      }
    } catch {}

    return res.json({ ok: true, updated, rows });
  } catch (e: unknown) {
    console.error(e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
