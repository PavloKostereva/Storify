import type { RequestHandler } from "express";

export const handleAdminConversation: RequestHandler = async (req, res) => {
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

    const { listingId } = req.params;

    if (!listingId) {
      return res.status(400).json({ error: "Listing ID is required" });
    }

    console.log(`Getting conversation for listing: ${listingId}`);

    // First, try to find a conversation by listing_id
    const { data: conversations, error: convError } = await supa
      .from("conversations")
      .select("*")
      .eq("listing_id", listingId)
      .order("last_message_at", { ascending: false })
      .limit(1);

    if (convError) {
      console.error("Error getting conversation:", convError);
      return res.status(500).json({
        error: "Failed to get conversation",
        details: convError.message,
      });
    }

    if (!conversations || conversations.length === 0) {
      return res.json({
        success: true,
        conversation: null,
        messages: [],
        message: "No conversation found for this listing",
      });
    }

    const conversation = conversations[0];

    // Get messages for this conversation
    const { data: messages, error: msgError } = await supa
      .from("messages")
      .select("*")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true });

    if (msgError) {
      console.error("Error getting messages:", msgError);
      return res.status(500).json({
        error: "Failed to get messages",
        details: msgError.message,
      });
    }

    console.log(`Found conversation with ${messages?.length || 0} messages`);

    return res.json({
      success: true,
      conversation: {
        ...conversation,
        messages: messages || [],
      },
      messages: messages || [],
    });
  } catch (e: unknown) {
    console.error("Admin conversation error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
