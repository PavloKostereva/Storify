import type { RequestHandler } from "express";

// UUID validation regex (v4 format)
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUUID(str: string | null | undefined): boolean {
  if (!str) return false;
  return UUID_REGEX.test(str);
}

export const handleCreateBookingConversation: RequestHandler = async (
  req,
  res,
) => {
  try {
    const { bookingId, buyerEmail, providerEmail, title, listingId } = req.body;

    if (!bookingId || !buyerEmail) {
      return res.status(400).json({
        error: "Missing required fields: bookingId, buyerEmail",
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

    // Get listing details to use proper title
    let listingTitle = title;
    if (!listingTitle && listingId) {
      try {
        const { data: listing } = await supa
          .from("listings")
          .select("title")
          .eq("id", listingId)
          .single();
        listingTitle = listing?.title;
      } catch (e) {
        // Ignore errors when fetching listing title
      }
    }

    // Check if conversation already exists
    if (validBookingId) {
      const { data: existing, error: checkError } = await supa
        .from("conversations")
        .select("id")
        .eq("booking_id", validBookingId)
        .maybeSingle();

      if (
        checkError &&
        !checkError.message?.includes("invalid input syntax for type uuid")
      ) {
        console.error("Error checking existing conversation:", checkError);
        return res.status(500).json({
          error: "Failed to check existing conversation",
          details: checkError.message,
        });
      }

      if (existing) {
        return res.json({
          success: true,
          conversationId: existing.id,
          message: "Conversation already exists",
        });
      }
    }

    // Create conversation
    const { data: conversation, error: convError } = await supa
      .from("conversations")
      .insert({
        listing_id: listingId || null,
        booking_id: validBookingId,
        subject:
          listingTitle || `Conversation for booking ${bookingId || "unknown"}`,
      })
      .select("id")
      .single();

    if (convError) {
      const isUuidError = convError.message?.includes(
        "invalid input syntax for type uuid",
      );
      if (!isUuidError) {
        console.error("Error creating conversation:", convError);
        return res.status(500).json({
          error: "Failed to create conversation",
          details: convError.message,
        });
      }

      // If UUID error, try without booking_id
      const { data: retryConversation, error: retryError } = await supa
        .from("conversations")
        .insert({
          listing_id: listingId || null,
          booking_id: null,
          subject:
            listingTitle ||
            `Conversation for booking ${bookingId || "unknown"}`,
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

      const convId = retryConversation.id;
      return res.json({
        success: true,
        conversationId: convId,
        message: "Conversation created successfully",
      });
    }

    const convId = conversation.id;

    // Try to create participants (optional)
    try {
      const participants = [
        {
          conversation_id: convId,
          email: buyerEmail.toLowerCase(),
          role: "buyer",
        },
      ];
      if (providerEmail) {
        participants.push({
          conversation_id: convId,
          email: providerEmail.toLowerCase(),
          role: "provider",
        });
      }

      await supa.from("conversation_participants").upsert(participants);
    } catch (participantError) {
      // Silently handle participant errors - they're not critical
    }

    // Add initial message
    const messageContent = `Your booking ${bookingId} is confirmed. This conversation is for communication about your storage unit.`;
    const { error: messageError } = await supa.from("messages").insert({
      conversation_id: convId,
      sender_email: buyerEmail.toLowerCase(),
      content: messageContent,
    });

    if (messageError) {
      // Don't log message errors - they're not critical
      // Don't fail the whole request for this
    }

    return res.json({
      success: true,
      conversationId: convId,
      message: "Conversation created successfully",
    });
  } catch (e: unknown) {
    console.error("Create booking conversation error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
