import type { RequestHandler } from "express";
export const handleCreateSupportConversation: RequestHandler = async (
  req,
  res,
) => {
  try {
    const { userEmail } = req.body;

    if (!userEmail) {
      return res.status(400).json({
        error: "Missing required field: userEmail",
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

    const normalizedEmail = userEmail.toLowerCase().trim();
    const supportBookingId = `support-${normalizedEmail}`;

    // Check if support conversation already exists for this user
    // We use booking_id='support-{email}' as a marker for support conversations
    const { data: existingConv } = await supa
      .from("conversations")
      .select("id")
      .eq("booking_id", supportBookingId)
      .single();

    if (existingConv) {
      console.log("Support conversation already exists:", existingConv.id);
      return res.json({
        success: true,
        conversationId: existingConv.id,
        message: "Support conversation already exists",
      });
    }

    // Create new support conversation
    const { data: conversation, error: convError } = await supa
      .from("conversations")
      .insert({
        listing_id: null,
        booking_id: supportBookingId,
        subject: `Support conversation for ${normalizedEmail}`,
      })
      .select("id")
      .single();

    if (convError) {
      console.error("Error creating support conversation:", convError);
      return res.status(500).json({
        error: "Failed to create support conversation",
        details: convError.message,
      });
    }

    const convId = conversation.id;
    console.log("Created support conversation:", convId);

    // Create participants
    try {
      const participants = [
        { conversation_id: convId, email: normalizedEmail, role: "user" },
        { conversation_id: convId, email: "admin@boxbox.com", role: "admin" },
      ];

      await supa.from("conversation_participants").upsert(participants);
      console.log("Created participants for support conversation");
    } catch (participantError) {
      console.log(
        "Could not create participants (table may not exist):",
        participantError,
      );
    }

    // Add initial welcome message from admin
    const messageContent = `Welcome to BoxBox support! How can we help you today?`;
    const { error: messageError } = await supa.from("messages").insert({
      conversation_id: convId,
      sender_email: "admin@boxbox.com",
      content: messageContent,
    });

    if (messageError) {
      console.error("Error adding initial support message:", messageError);
      // Don't fail the whole request for this
    }

    console.log("Support conversation created successfully");

    return res.json({
      success: true,
      conversationId: convId,
      message: "Support conversation created successfully",
    });
  } catch (e: unknown) {
    console.error("Create support conversation error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
