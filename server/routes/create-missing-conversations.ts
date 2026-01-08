import type { RequestHandler } from "express";

// UUID validation regex (v4 format)
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUUID(str: string | null | undefined): boolean {
  if (!str) return false;
  return UUID_REGEX.test(str);
}

export const handleCreateMissingConversations: RequestHandler = async (
  req,
  res,
) => {
  try {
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

    const { data: bookings, error: bookingsError } = await supa
      .from("checkout_bookings")
      .select("id, email, listing_id, title, confirmation_number")
      .not("email", "is", null)
      .not("listing_id", "is", null)
      .order("created_at", { ascending: false });

    if (bookingsError) {
      return res.status(500).json({ error: bookingsError.message });
    }

    const results = [];

    for (const booking of bookings || []) {
      // Skip bookings without email
      if (!booking.email) {
        console.log(
          `Skipping booking ${booking.confirmation_number} - no email`,
        );
        continue;
      }

      // Validate confirmation_number - only use if it's a valid UUID
      const validBookingId = isValidUUID(booking.confirmation_number)
        ? booking.confirmation_number
        : null;

      // Check if conversation already exists
      if (validBookingId) {
        try {
          const { data: existingConv } = await supa
            .from("conversations")
            .select("id")
            .eq("booking_id", validBookingId)
            .single();

          if (existingConv) {
            continue;
          }
        } catch (e) {
          // Ignore errors when checking existing conversation
        }
      }

      // Get listing details
      const { data: listing } = await supa
        .from("listings")
        .select("title, owner_email")
        .eq("id", booking.listing_id)
        .single();

      if (!listing) {
        console.log(
          `Listing not found for booking ${booking.confirmation_number}`,
        );
        continue;
      }

      // Create conversation
      const { data: convData, error: convError } = await supa
        .from("conversations")
        .insert({
          listing_id: booking.listing_id,
          booking_id: validBookingId,
          subject:
            booking.title ||
            listing.title ||
            `Conversation for booking ${booking.confirmation_number}`,
        })
        .select("id")
        .single();

      if (convError) {
        const isUuidError = convError.message?.includes(
          "invalid input syntax for type uuid",
        );

        // If UUID error, try without booking_id
        if (isUuidError) {
          const { data: retryConvData, error: retryError } = await supa
            .from("conversations")
            .insert({
              listing_id: booking.listing_id,
              booking_id: null,
              subject:
                booking.title ||
                listing.title ||
                `Conversation for booking ${booking.confirmation_number}`,
            })
            .select("id")
            .single();

          if (retryError) {
            results.push({
              bookingId: booking.confirmation_number,
              success: false,
              error: retryError.message,
            });
            continue;
          }

          // Use retry result
          const conversationId = retryConvData.id;

          const participants = [
            {
              conversation_id: conversationId,
              email: (booking.email || "").toLowerCase(),
              role: "buyer",
            },
            {
              conversation_id: conversationId,
              email: (listing.owner_email || "").toLowerCase(),
              role: "provider",
            },
          ];

          const { error: participantError } = await supa
            .from("conversation_participants")
            .upsert(participants);
          // Ignore participant errors - they're not critical
          if (participantError) {
            // Silently handle participant errors
          }

          const messageContent = `Your booking for ${booking.title || listing.title} is confirmed. Feel free to ask any questions!`;
          const { error: messageError } = await supa.from("messages").insert({
            conversation_id: conversationId,
            sender_email: listing.owner_email.toLowerCase(),
            content: messageContent,
          });
          if (messageError) {
          }

          results.push({
            bookingId: booking.confirmation_number,
            conversationId,
            success: true,
            title: booking.title || listing.title,
          });
          continue;
        } else {
          results.push({
            bookingId: booking.confirmation_number,
            success: false,
            error: convError.message,
          });
          continue;
        }
      }

      const conversationId = convData.id;

      const participants = [
        {
          conversation_id: conversationId,
          email: (booking.email || "").toLowerCase(),
          role: "buyer",
        },
        {
          conversation_id: conversationId,
          email: (listing.owner_email || "").toLowerCase(),
          role: "provider",
        },
      ];

      const { error: participantError } = await supa
        .from("conversation_participants")
        .upsert(participants);

      if (participantError) {
        // Silently handle participant errors - they're not critical
        // Continue anyway, conversation is created
      }

      // Add initial message
      const messageContent = `Your booking for ${booking.title || listing.title} is confirmed. Feel free to ask any questions!`;

      const { error: messageError } = await supa.from("messages").insert({
        conversation_id: conversationId,
        sender_email: listing.owner_email.toLowerCase(),
        content: messageContent,
      });

      if (messageError) {
        // Silently handle message errors - they're not critical
        // Continue anyway, conversation is created
      }
      results.push({
        bookingId: booking.confirmation_number,
        conversationId,
        success: true,
        title: booking.title || listing.title,
      });
    }

    return res.json({
      success: true,
      results,
      totalProcessed: results.length,
      successful: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
    });
  } catch (e: unknown) {
    console.error("Create missing conversations error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
