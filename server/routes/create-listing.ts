import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

interface SupabaseUser {
  id?: string;
  email?: string;
}

interface SupabaseAuthResponse {
  data?: {
    user?: SupabaseUser | null;
  } | null;
  error?: { message: string } | null;
}

interface ExistingListing {
  status?: string;
}

interface ListingRow {
  id: string;
  title: string;
  subtitle: string;
  priceperday: number;
  price_per_day: number;
  image: string;
  photos: string | null;
  rating: number;
  reviews: number;
  badge: string | null;
  sqm: number | null;
  features: string | null;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  owner_email: string | null;
  owner_id: string | null;
  type: string;
  category: string;
  status: string;
  created_at: string;
  [key: string]: unknown;
}

interface SupabaseUpsertResponse {
  data: ListingRow[] | null;
  error?: {
    message?: string;
    code?: string;
    status?: string;
  } | null;
}

export const handleCreateListing: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      const missing = [
        !SUPA_URL ? "SUPABASE_URL (or VITE_SUPABASE_URL)" : null,
        !SERVICE_KEY ? "SUPABASE_SERVICE_ROLE (or SUPABASE_SERVICE_KEY)" : null,
      ]
        .filter(Boolean)
        .join(", ");
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured on server",
        missing,
      });
    }

    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const body = req.body;
    console.log("/api/listings incoming body:", body);
    if (!body || typeof body !== "object") {
      console.log("/api/listings invalid payload");
      return res
        .status(400)
        .json({ ok: false, error: "Invalid listing payload" });
    }

    let listingExists = false;
    let existingOwnerEmail: string | null = null;
    let existingOwnerId: string | null = null;
    const id = String(body.id || body.ID || "").trim() || crypto.randomUUID();

    if (id) {
      try {
        const { data: existing } = await supa
          .from("listings")
          .select("owner_email, owner_id")
          .eq("id", id)
          .maybeSingle();
        if (existing) {
          listingExists = true;
          existingOwnerEmail =
            (existing as { owner_email?: string | null })?.owner_email || null;
          existingOwnerId =
            (existing as { owner_id?: string | null })?.owner_id || null;
        } else {
          console.log(
            "New listing, will set owner_email only if provided in body",
          );
        }
      } catch (err) {
        console.error("Error checking existing listing:", err);
      }
    }

    let ownerId: string | null = null;
    let ownerEmail: string | null = null;
    if (!listingExists) {
      try {
        const authHeader = String(req.headers["authorization"] || "");
        if (authHeader.toLowerCase().startsWith("bearer ")) {
          const token = authHeader.split(" ")[1] || "";
          if (token) {
            const r = await supa.auth.getUser(token);
            const authResponse = r as SupabaseAuthResponse;
            const u = authResponse?.data?.user || null;
            if (u) {
              ownerId = String(u.id || "");
              ownerEmail = String(u.email || "").toLowerCase() || null;
            }
          }
        }
      } catch {
        // best-effort; do not fail listing creation if auth resolution fails
      }
    }

    let existingStatus: string | null = null;
    if (listingExists) {
      try {
        const { data: existing } = await supa
          .from("listings")
          .select("status")
          .eq("id", id)
          .maybeSingle();
        if (existing) {
          existingStatus = (existing as ExistingListing)?.status || null;
        }
      } catch {}
    }

    const priceValue =
      Number(body.priceperday ?? body.price_per_day ?? body.pricePerDay ?? 0) ||
      0;

    const computedType =
      (body.category ?? body.type) || (ownerId ? "private" : "self-storage");

    let finalStatus: string;
    if (body.status !== undefined && body.status !== null) {
      finalStatus = String(body.status);
    } else if (existingStatus === "approved") {
      finalStatus = "pending";
    } else {
      finalStatus = "pending";
    }

    const baseRow = {
      id,
      title: body.title ?? "",
      subtitle: body.subtitle ?? "",
      priceperday: priceValue,
      price_per_day: priceValue,
      image: body.image ?? "",
      photos: body.photos
        ? typeof body.photos === "string"
          ? body.photos
          : JSON.stringify(body.photos)
        : null,
      rating: body.rating ?? 4.8,
      reviews: body.reviews ?? 0,
      badge: body.badge ?? null,
      sqm: body.sqm ?? null,
      features: body.features ?? null,
      description: body.description ?? null,
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      address: body.address ?? null,
      type: computedType,
      category: computedType,
      status: finalStatus,
      created_at: body.created_at ?? new Date().toISOString(),
    };

    const row = listingExists
      ? baseRow
      : {
          ...baseRow,
          owner_email: (() => {
            if (
              body.owner_email !== undefined ||
              body.ownerEmail !== undefined
            ) {
              return body.owner_email ?? body.ownerEmail ?? null;
            }
            return null;
          })(),
          owner_id: (() => {
            return body.owner_id ?? body.ownerId ?? null;
          })(),
        };

    console.log("Creating/updating listing:", {
      id,
      listingExists,
      hasOwnerEmail: "owner_email" in row,
      ownerEmailValue: (row as any).owner_email,
    });

    const rowForUpsert = row as ListingRow;

    console.log("Create listing - photos field:", body.photos);
    console.log("Create listing - photos JSON:", row.photos);
    console.log("Create listing - description field:", body.description);
    console.log("Create listing - row.description:", row.description);

    const attemptRow: ListingRow = { ...rowForUpsert };
    let upserted: ListingRow[] | null = null;
    let error: { message?: string; code?: string; status?: string } | null =
      null;
    try {
      for (let i = 0; i < 5; i++) {
        const r = await supa
          .from("listings")
          .upsert(attemptRow, { onConflict: "id" });
        const upsertResponse = r as SupabaseUpsertResponse;
        upserted = upsertResponse.data || null;
        error = upsertResponse.error || null;
        console.log(`/api/listings upsert attempt ${i + 1} result:`, {
          upserted,
          error,
          attemptRowKeys: Object.keys(attemptRow),
          descriptionInAttempt: attemptRow.description,
        });
        if (!error) break;
        const msg = String(error.message || "").toLowerCase();
        let missingCol: string | null = null;
        const m1 = msg.match(/could not find the '(.+?)' column/i);
        const m2 = msg.match(/column\s+"?([a-z0-9_]+)"?\s+does not exist/i);
        if (m1 && m1[1]) missingCol = m1[1];
        else if (m2 && m2[1]) missingCol = m2[1];
        if (missingCol) {
          const col = missingCol;
          console.log(
            `/api/listings removing unknown column and retrying: ${col}`,
          );
          if (col === "description") {
            console.error(
              "WARNING: description column is missing from database! Please run the migration: sql/supabase/add_description_column.sql",
            );
          }
          if (col === "category" && attemptRow["type"]) {
            delete attemptRow["category"];
          } else {
            delete attemptRow[col];
            const camel = col.replace(/_([a-z])/g, (_, c) =>
              (c || "").toUpperCase(),
            );
            delete attemptRow[camel];
          }
          continue;
        }
        break;
      }
    } catch (e: unknown) {
      console.error("Upsert exception (create-listing):", e);
      const errorMessage = e instanceof Error ? e.message : "Upsert failed";
      return res.status(502).json({ ok: false, error: errorMessage });
    }

    if (error) {
      console.error("Upsert error (create-listing):", error);
      const msg = String(error?.message || "");
      const code = error?.code || error?.status;
      if (
        String(code) === "23505" ||
        /duplicate key value/i.test(msg) ||
        /unique constraint/i.test(msg) ||
        /uniq_listings_/i.test(msg)
      ) {
        return res.json({ ok: true, duplicate: true });
      }
      return res
        .status(502)
        .json({ ok: false, error: error.message || "Upsert failed" });
    }

    if (existingStatus === "approved" && finalStatus === "pending") {
      try {
        const { data: existingAudit } = await supa
          .from("listing_moderation_audit")
          .select("id")
          .eq("listing_id", id)
          .eq("action", "approve")
          .limit(1)
          .maybeSingle();

        if (!existingAudit) {
          await supa.from("listing_moderation_audit").insert({
            listing_id: id,
            action: "approve",
            reason: "Previously approved (before edit)",
            actor: "system",
          });
        }
      } catch (auditErr) {
        console.warn(
          "Failed to create audit record for previously approved listing:",
          auditErr,
        );
      }
    }

    try {
      if (ownerEmail) {
        const { sendEmail } = await import("../utils/email");
        const result = await sendEmail({
          to: ownerEmail,
          subject: "Listing Submitted Successfully",
          message: `Your listing "${row.title}" has been submitted successfully. We will be approving your listing shortly.`,
          meta: { listingId: row.id, action: "submitted" },
        });
        if (
          result.provider === "local-fallback" ||
          result.provider === "webhook-fallback"
        ) {
          console.log(
            "Submission email handled via fallback mechanism:",
            result.provider,
          );
        }
      }
    } catch (emailErr) {
      const errorMsg =
        emailErr instanceof Error ? emailErr.message : String(emailErr);
      if (!errorMsg.includes("Maximum credits exceeded")) {
        console.warn("Failed to send submission email:", emailErr);
      } else {
        console.log(
          "Submission email already handled by sendEmail fallback (credits exceeded)",
        );
      }
    }

    return res.json({ ok: true, id: attemptRow.id || row.id });
  } catch (e: unknown) {
    console.error(e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
};
