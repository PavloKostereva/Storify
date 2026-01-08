import type { RequestHandler } from "express";

interface RequestBody {
  session_id?: string;
  email?: string;
  title?: string;
  listingId?: string;
  locationText?: string;
}

interface RequestQuery {
  session_id?: string;
  email?: string;
}

interface BookingRow {
  email: string | null;
  confirmation_number: string;
  listing_id: string | null;
  title: string | null;
  location_text: string | null;
}

interface ListingRow {
  owner_email?: string;
  title?: string;
  address?: string;
  subtitle?: string;
}

interface ConversationData {
  id?: string;
}

interface Participant {
  conversation_id: string;
  email: string;
  role: string;
}

interface SupabaseResponse<T> {
  data: T | null;
  error?: { message: string } | null;
}

export const handleBookingClaim: RequestHandler = async (req, res) => {
  try {
    const body = req.body as RequestBody | undefined;
    const query = req.query as RequestQuery;
    const sessionId = body?.session_id || query?.session_id;
    const emailRaw = body?.email || query?.email;
    const title = body?.title || null;
    const listingId = body?.listingId || null;
    const locationText = body?.locationText || null;
    if (!sessionId || !emailRaw)
      return res
        .status(400)
        .json({ ok: false, error: "Missing session_id or email" });

    const email = String(emailRaw).toLowerCase();

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    if (!SUPA_URL || !SERVICE_KEY)
      return res
        .status(500)
        .json({ ok: false, error: "Supabase not configured" });

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const r = await supa
      .from("checkout_bookings")
      .select("email, confirmation_number, listing_id, title, location_text")
      .eq("stripe_session_id", sessionId)
      .maybeSingle();
    const row: BookingRow | null =
      (r as SupabaseResponse<BookingRow>).data || null;
    if (!row)
      return res.status(404).json({ ok: false, error: "Booking not found" });

    const existingEmail = row.email as string | null;
    if (existingEmail && String(existingEmail).toLowerCase() !== email) {
      return res.status(409).json({
        ok: false,
        error: "Booking already associated with a different email",
      });
    }

    const update: {
      email: string;
      title?: string;
      listing_id?: string;
      location_text?: string;
    } = { email };
    if (title) update.title = String(title);
    if (listingId) update.listing_id = String(listingId);
    if (locationText) update.location_text = String(locationText);

    const u = await supa
      .from("checkout_bookings")
      .update(update)
      .eq("stripe_session_id", sessionId)
      .select("stripe_session_id")
      .maybeSingle();

    const updateResponse = u as SupabaseResponse<{ stripe_session_id: string }>;
    if (updateResponse.error) {
      return res.status(500).json({
        ok: false,
        error: updateResponse.error.message || "Update failed",
      });
    }

    try {
      const listing = row.listing_id || listingId || null;
      if (listing) {
        console.log(
          "Creating conversation for listing:",
          listing,
          "email:",
          email,
        );
        const lr = await supa
          .from("listings")
          .select("owner_email, title, address, subtitle")
          .eq("id", String(listing))
          .maybeSingle();
        const listingData = lr.data as ListingRow | null;
        const provider = listingData?.owner_email || null;
        console.log("Provider email:", provider);
        const resolvedTitle = String(
          row.title || title || listingData?.title || "",
        );
        const resolvedLoc = String(
          row.location_text ||
            locationText ||
            listingData?.address ||
            listingData?.subtitle ||
            "",
        );
        console.log("Resolved title:", resolvedTitle, "location:", resolvedLoc);

        let convId: string | null = null;
        const existing = await supa
          .from("conversations")
          .select("id")
          .eq("booking_id", row.confirmation_number)
          .maybeSingle();
        const existingData = existing.data as ConversationData | null;
        if (existingData?.id) {
          convId = String(existingData.id);
          console.log("Found existing conversation:", convId);
        }
        if (!convId) {
          console.log(
            "Creating new conversation for booking:",
            row.confirmation_number,
          );
          const ins = await supa
            .from("conversations")
            .insert({
              listing_id: listing,
              booking_id: row.confirmation_number,
              subject: resolvedTitle || null,
            })
            .select("id")
            .single();
          const insertData = ins.data as ConversationData | null;
          convId = insertData?.id || null;
          const insertResponse = ins as SupabaseResponse<ConversationData>;
          console.log(
            "Created conversation:",
            convId,
            "error:",
            insertResponse.error,
          );
        }
        if (convId) {
          console.log("Setting up participants for conversation:", convId);

          // Try to create participants, but don't fail if table doesn't exist
          try {
            const participants: Participant[] = [
              { conversation_id: convId, email, role: "buyer" },
            ];
            if (provider) {
              participants.push({
                conversation_id: convId,
                email: String(provider).toLowerCase(),
                role: "provider",
              });
            }
            console.log("Participants:", participants);

            const participantResult = await supa
              .from("conversation_participants")
              .upsert(participants);
            console.log("Participants upsert result:", participantResult);
          } catch (participantError) {
            console.log(
              "Could not create participants (table may not exist):",
              participantError,
            );
          }

          const content = `Your booking for ${resolvedTitle || (listing ? `Listing ${listing}` : "Listing")}${resolvedLoc ? ` (${resolvedLoc})` : ""} is confirmed.`;
          console.log("Sending initial message:", content);

          const messageResult = await supa.from("messages").insert({
            conversation_id: convId,
            sender_email: email,
            content,
          });
          console.log("Message insert result:", messageResult);
        } else {
          console.log("No conversation ID, skipping participant setup");
        }
      }
    } catch {
      // best effort
    }

    return res.json({ ok: true });
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ ok: false, error: errorMessage });
  }
};
