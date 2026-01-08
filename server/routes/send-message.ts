import type { RequestHandler } from "express";

export const handleSendMessage: RequestHandler = async (req, res) => {
  try {
    const { conversationId, senderEmail, content } = req.body;

    if (!conversationId || !senderEmail || !content) {
      return res.status(400).json({
        error: "Missing required fields: conversationId, senderEmail, content",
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

    console.log("Sending message to conversation:", conversationId);

    const { data, error } = await supa
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_email: senderEmail.toLowerCase(),
        content: content.trim(),
      })
      .select()
      .single();

    if (error) {
      console.error("Error sending message:", error);
      return res.status(500).json({
        error: "Failed to send message",
        details: error.message,
      });
    }

    console.log("Message sent successfully:", data);

    return res.json({
      success: true,
      message: data,
      status: "Message sent successfully",
    });
  } catch (e: unknown) {
    console.error("Send message error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
