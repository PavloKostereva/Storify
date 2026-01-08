import type { RequestHandler } from "express";

// UUID validation regex (v4 format)
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUUID(str: string | null | undefined): boolean {
  if (!str) return false;
  return UUID_REGEX.test(str);
}

export const handleEnsureChatExists: RequestHandler = async (req, res) => {
  try {
    const { buyerEmail, ownerEmail, listingId, bookingId, title } = req.body;

    if (!buyerEmail || !ownerEmail || !listingId) {
      return res.status(400).json({
        error: "Missing required fields: buyerEmail, ownerEmail, listingId",
      });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({ error: "Supabase not configured" });
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Validate bookingId - only use if it's a valid UUID
    const validBookingId = isValidUUID(bookingId) ? bookingId : null;

    // Check if conversation already exists
    let conversationId = null;

    if (validBookingId) {
      try {
        const { data: existingConv } = await supa
          .from("conversations")
          .select("id")
          .eq("booking_id", validBookingId)
          .maybeSingle();

        if (existingConv) {
          conversationId = existingConv.id;
        }
      } catch (e) {
        // Ignore errors when checking existing conversation
        console.warn("Error checking conversation by booking_id:", e);
      }
    }

    // If no conversation found by booking, try to find by listing_id
    if (!conversationId) {
      try {
        const { data: existingConv } = await supa
          .from("conversations")
          .select("id")
          .eq("listing_id", listingId)
          .maybeSingle();

        if (existingConv) {
          conversationId = existingConv.id;
        }
      } catch (e) {
        // Ignore errors when checking existing conversation by listing_id
        console.warn("Error checking conversation by listing_id:", e);
      }
    }

    // Create conversation if it doesn't exist
    if (!conversationId) {
      const { data: convData, error: convError } = await supa
        .from("conversations")
        .insert({
          listing_id: listingId,
          booking_id: validBookingId,
          subject: title || "Chat about your booking",
        })
        .select("id")
        .single();

      if (convError) {
        // Only log non-UUID errors (UUID errors are expected for invalid bookingIds)
        const isUuidError = convError.message?.includes(
          "invalid input syntax for type uuid",
        );
        if (!isUuidError) {
          console.error("Error creating conversation:", convError);
        }

        // Try again without booking_id if UUID error
        if (isUuidError) {
          const { data: retryConvData, error: retryError } = await supa
            .from("conversations")
            .insert({
              listing_id: listingId,
              booking_id: null,
              subject: title || "Chat about your booking",
            })
            .select("id")
            .single();

          if (retryError) {
            console.error("Error creating conversation (retry):", retryError);
            return res.status(500).json({
              error: "Failed to create conversation",
              details: retryError.message,
            });
          }

          conversationId = retryConvData.id;
        } else {
          return res.status(500).json({
            error: "Failed to create conversation",
            details: convError.message,
          });
        }
      } else {
        conversationId = convData.id;
      }
    }

    // Ensure both participants exist
    const participants = [
      {
        conversation_id: conversationId,
        email: buyerEmail.toLowerCase(),
        role: "buyer",
      },
      {
        conversation_id: conversationId,
        email: ownerEmail.toLowerCase(),
        role: "provider",
      },
    ];

    const { error: participantError } = await supa
      .from("conversation_participants")
      .upsert(participants);

    if (participantError) {
      // Only log non-duplicate errors
      const isDuplicateError =
        participantError.code === "23505" ||
        participantError.message?.includes("duplicate");
      if (!isDuplicateError) {
        console.error("Error creating participants:", participantError);
      }
      // Continue anyway, conversation is created
    }

    // Add initial message if conversation is new
    const { data: existingMessages } = await supa
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .limit(1);

    if (!existingMessages || existingMessages.length === 0) {
      const messageContent = `Your booking for ${title || "this listing"} is confirmed. Feel free to ask any questions!`;

      const { error: messageError } = await supa.from("messages").insert({
        conversation_id: conversationId,
        sender_email: ownerEmail.toLowerCase(),
        content: messageContent,
      });

      if (messageError) {
        // Don't log message errors - they're not critical
        // Continue anyway, conversation is created
      }
    }

    return res.json({
      success: true,
      conversationId,
      message: "Chat ensured successfully",
    });
  } catch (e: unknown) {
    console.error("Ensure chat exists error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
