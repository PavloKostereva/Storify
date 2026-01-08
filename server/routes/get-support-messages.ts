import type { RequestHandler } from "express";

export const handleGetSupportMessages: RequestHandler = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { userEmail } = req.query;

    if (!conversationId || !userEmail) {
      return res.status(400).json({
        error: "Missing required parameters: conversationId and userEmail",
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

    const normalizedEmail = String(userEmail).toLowerCase().trim();
    const expectedBookingId = `support-${normalizedEmail}`;

    const { data: conversation, error: convError } = await supa
      .from("conversations")
      .select("id, booking_id")
      .eq("id", conversationId)
      .eq("booking_id", expectedBookingId)
      .single();

    if (convError || !conversation) {
      console.error("Conversation not found or access denied:", convError);
      return res.status(404).json({
        error: "Conversation not found or access denied",
      });
    }

    const { data: messages, error: messagesError } = await supa
      .from("messages")
      .select("id, conversation_id, sender_email, content, created_at, read_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    if (messagesError) {
      console.error("Error fetching messages:", messagesError);
      return res.status(500).json({
        error: "Failed to fetch messages",
        details: messagesError.message,
      });
    }

    const messagesWithReadAt = (messages || []).map((msg: any) => ({
      ...msg,
      read_at: msg.read_at || null,
    }));

    return res.json({
      success: true,
      messages: messagesWithReadAt,
      count: messagesWithReadAt.length,
    });
  } catch (e: unknown) {
    console.error("Get support messages error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    const errorStack = e instanceof Error ? e.stack : undefined;
    return res.status(500).json({
      error: errorMessage,
      stack: process.env.NODE_ENV === "development" ? errorStack : undefined,
    });
  }
};
