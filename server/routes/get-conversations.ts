import type { RequestHandler } from "express";

export const handleGetConversations: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !ANON_KEY || !SERVICE_KEY) {
      return res.status(500).json({ error: "Supabase not configured" });
    }

    const { createClient } = await import("@supabase/supabase-js");

    // Verify user authentication via JWT token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Unauthorized: No token provided" });
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Create client with user token to verify authentication
    const userClient = createClient(SUPA_URL, ANON_KEY, {
      global: {
        headers: {
          Authorization: authHeader,
        },
      },
    });

    // Verify the token and get user
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser(token);

    if (authError || !user || !user.email) {
      console.error("Auth error:", authError);
      return res.status(401).json({ error: "Unauthorized: Invalid token" });
    }

    // Use the authenticated user's email - can't be spoofed!
    const normalizedEmail = user.email.toLowerCase();
    console.log(
      "Getting conversations for authenticated user:",
      normalizedEmail,
    );

    // Now use service role client for database queries (to bypass RLS for aggregation)
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Get conversation IDs where user is a participant
    const { data: participations, error: participationError } = await supa
      .from("conversation_participants")
      .select("conversation_id")
      .eq("email", normalizedEmail);

    if (participationError) {
      console.error("Error getting participations:", participationError);
      return res.status(500).json({
        error: "Failed to get user conversations",
        details: participationError.message,
      });
    }

    const participantConvIds = (participations || []).map(
      (p) => p.conversation_id,
    );

    // Get conversations where user has sent messages (in case participants weren't created)
    const { data: userMessages } = await supa
      .from("messages")
      .select("conversation_id")
      .eq("sender_email", normalizedEmail);

    const messageConvIds = [
      ...new Set((userMessages || []).map((m) => m.conversation_id)),
    ];

    // Also get conversations where user has bookings (in case participants weren't created)
    const { data: userBookings } = await supa
      .from("checkout_bookings")
      .select("confirmation_number, listing_id")
      .eq("email", normalizedEmail);

    const bookingIds = (userBookings || []).map((b) => b.confirmation_number);
    const listingIds = (userBookings || []).map((b) => b.listing_id);

    // Get conversations where user owns the listing
    const { data: userListings } = await supa
      .from("listings")
      .select("id")
      .eq("owner_email", normalizedEmail);

    const ownedListingIds = (userListings || []).map((l) => l.id);

    // Combine all listing IDs
    const allRelevantListingIds = [
      ...new Set([...listingIds, ...ownedListingIds]),
    ];

    // Security check: if user has no connections, return empty
    if (
      participantConvIds.length === 0 &&
      messageConvIds.length === 0 &&
      bookingIds.length === 0 &&
      ownedListingIds.length === 0
    ) {
      console.log("User has no conversations - returning empty");
      return res.json({
        success: true,
        conversations: [],
        count: 0,
      });
    }

    // Fetch all relevant conversations
    interface Conversation {
      id: string;
      listing_id?: string;
      booking_id?: string;
      subject?: string;
      last_message_at?: string;
      created_at?: string;
      messages?: Array<{ sender_email?: string }>;
      [key: string]: unknown;
    }
    const conversations: Conversation[] = [];

    // Fetch conversations by participant IDs
    if (participantConvIds.length > 0) {
      const { data: convsByParticipant } = await supa
        .from("conversations")
        .select(
          "id, subject, last_message_at, booking_id, listing_id, created_at",
        )
        .in("id", participantConvIds);
      conversations.push(...(convsByParticipant || []));
    }

    // Fetch conversations where user has sent messages
    if (messageConvIds.length > 0) {
      const { data: convsByMessages } = await supa
        .from("conversations")
        .select(
          "id, subject, last_message_at, booking_id, listing_id, created_at",
        )
        .in("id", messageConvIds);
      conversations.push(...(convsByMessages || []));
    }

    // Fetch conversations by booking IDs
    if (bookingIds.length > 0) {
      const { data: convsByBooking } = await supa
        .from("conversations")
        .select(
          "id, subject, last_message_at, booking_id, listing_id, created_at",
        )
        .in("booking_id", bookingIds);
      conversations.push(...(convsByBooking || []));
    }

    // Fetch conversations by listing IDs
    if (allRelevantListingIds.length > 0) {
      const { data: convsByListing } = await supa
        .from("conversations")
        .select(
          "id, subject, last_message_at, booking_id, listing_id, created_at",
        )
        .in("listing_id", allRelevantListingIds);
      conversations.push(...(convsByListing || []));
    }

    // Additionally, get conversations where someone else sent messages about user's listings
    // This catches cases where renters message the owner
    if (ownedListingIds.length > 0) {
      const { data: allConvsForOwnedListings } = await supa
        .from("conversations")
        .select(
          "id, subject, last_message_at, booking_id, listing_id, created_at",
        )
        .in("listing_id", ownedListingIds);

      if (allConvsForOwnedListings && allConvsForOwnedListings.length > 0) {
        // Get all messages for these conversations
        const convIds = allConvsForOwnedListings.map((c) => c.id);
        const { data: messagesInConvs } = await supa
          .from("messages")
          .select("conversation_id")
          .in("conversation_id", convIds);

        // Include conversations that have messages (meaning someone interacted with them)
        const convsWithMessages = allConvsForOwnedListings.filter((conv) =>
          messagesInConvs?.some((m) => m.conversation_id === conv.id),
        );

        conversations.push(...convsWithMessages);
      }
    }

    // Remove duplicates by conversation ID
    const uniqueConversations = Array.from(
      new Map(conversations.map((c) => [c.id, c])).values(),
    );

    // Sort by last_message_at descending
    uniqueConversations.sort((a, b) => {
      const dateA = new Date(a.last_message_at || a.created_at).getTime();
      const dateB = new Date(b.last_message_at || b.created_at).getTime();
      return dateB - dateA;
    });

    // Load messages and get owner email for each conversation
    const conversationsWithMessages = await Promise.all(
      uniqueConversations.map(async (conv) => {
        const { data: messages, error: _msgError } = await supa
          .from("messages")
          .select("id, sender_email, content, created_at")
          .eq("conversation_id", conv.id)
          .order("created_at", { ascending: true });

        // Get owner email and title from listing
        let owner_email = null;
        let listing_title = null;
        if (conv.listing_id) {
          const { data: listing } = await supa
            .from("listings")
            .select("owner_email, title")
            .eq("id", conv.listing_id)
            .single();
          owner_email = listing?.owner_email || null;
          listing_title = listing?.title || null;
        }

        // Get other participant email (not the current user)
        let other_participant_email: string | null = null;

        // Strategy 1: Try to get from conversation_participants first
        const { data: participants } = await supa
          .from("conversation_participants")
          .select("email")
          .eq("conversation_id", conv.id);

        if (participants && participants.length > 0) {
          const otherParticipant = participants.find(
            (p) => p.email && p.email.toLowerCase() !== normalizedEmail,
          );
          if (otherParticipant?.email) {
            other_participant_email = otherParticipant.email;
          }
        }

        // Strategy 2: If not found in participants, try to get from messages
        if (!other_participant_email && messages && messages.length > 0) {
          const uniqueSenders = Array.from(
            new Set(
              messages
                .map((m: { sender_email?: string }) => m.sender_email)
                .filter((email): email is string => !!email),
            ),
          );
          const otherSender = uniqueSenders.find(
            (email) => email.toLowerCase() !== normalizedEmail,
          );
          if (otherSender) {
            other_participant_email = otherSender;
          }
        }

        // Strategy 3: Use owner_email if user is not the owner
        if (!other_participant_email && owner_email) {
          if (owner_email.toLowerCase() !== normalizedEmail) {
            other_participant_email = owner_email;
          }
        }

        // Strategy 4: User is owner, try to get buyer email from booking
        if (!other_participant_email && conv.booking_id) {
          const { data: booking } = await supa
            .from("checkout_bookings")
            .select("email, user_email")
            .eq("confirmation_number", conv.booking_id)
            .maybeSingle();
          if (booking) {
            const buyerEmail =
              (booking as { email?: string; user_email?: string }).email ||
              (booking as { email?: string; user_email?: string }).user_email;
            if (buyerEmail && buyerEmail.toLowerCase() !== normalizedEmail) {
              other_participant_email = buyerEmail;
            }
          }
        }

        // Strategy 5: If user is buyer, owner_email should be the other participant
        if (
          !other_participant_email &&
          owner_email &&
          owner_email.toLowerCase() !== normalizedEmail
        ) {
          other_participant_email = owner_email;
        }

        // Log for debugging if other_participant_email is not found
        if (!other_participant_email) {
          console.log(
            `[get-conversations] No other_participant_email found for conv ${conv.id}:`,
            {
              hasParticipants: participants && participants.length > 0,
              hasMessages: messages && messages.length > 0,
              owner_email,
              booking_id: conv.booking_id,
              listing_id: conv.listing_id,
            },
          );
        }

        return {
          ...conv,
          messages: messages || [],
          messageCount: messages?.length || 0,
          owner_email,
          other_participant_email,
          listing_title,
        };
      }),
    );

    // Filter out conversations that don't have real user interaction
    const filteredConversations = conversationsWithMessages.filter((conv) => {
      if (
        conv.booking_id &&
        typeof conv.booking_id === "string" &&
        conv.booking_id.startsWith("support-")
      ) {
        console.log(
          "Filtering out support conversation from regular messages:",
          conv.id,
        );
        return false;
      }
      if (conv.messages.length > 0) {
        const allMessagesFromUnknown = conv.messages.every(
          (msg: { sender_email?: string }) =>
            msg.sender_email === "unknown@example.com",
        );
        if (allMessagesFromUnknown) {
          return false;
        }
      }

      // SECURITY: User must be directly involved in this conversation
      let userIsInvolved = false;
      let _reason = "";

      // Check 1: User is a participant
      if (participantConvIds.includes(conv.id)) {
        userIsInvolved = true;
        _reason = "participant";
      }

      // Check 2: User sent messages
      if (messageConvIds.includes(conv.id)) {
        userIsInvolved = true;
        const _reason = "sender";
      }

      // Check 3: User has a booking for this conversation
      if (conv.booking_id && bookingIds.includes(conv.booking_id)) {
        userIsInvolved = true;
        const _reason = "booking";
      }

      // Check 4: User owns the listing AND there are real messages from others
      if (ownedListingIds.includes(conv.listing_id)) {
        const hasRealUserMessages = conv.messages.some(
          (msg: { sender_email?: string }) =>
            msg.sender_email !== "unknown@example.com" &&
            msg.sender_email !== normalizedEmail,
        );
        if (hasRealUserMessages) {
          userIsInvolved = true;
          const _reason = "owner";
        }
      }

      // FINAL CHECK: User must also be either:
      // - in conversation_participants, OR
      // - sender of a message, OR
      // - owner of the listing, OR
      // - has a booking
      const userHasDirectConnection =
        conv.messages.some(
          (msg: { sender_email?: string }) =>
            msg.sender_email === normalizedEmail,
        ) ||
        participantConvIds.includes(conv.id) ||
        (conv.owner_email &&
          conv.owner_email.toLowerCase() === normalizedEmail) ||
        (conv.booking_id && bookingIds.includes(conv.booking_id));

      if (userIsInvolved && !userHasDirectConnection) {
        console.log(
          `SECURITY: Filtering out conversation ${conv.id} - user involved but no direct connection`,
        );
        return false;
      }

      return userIsInvolved;
    });

    return res.json({
      success: true,
      conversations: filteredConversations,
      count: filteredConversations.length,
    });
  } catch (e: unknown) {
    console.error("Get conversations error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
