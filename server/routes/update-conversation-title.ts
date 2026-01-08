import type { RequestHandler } from "express";

export const handleUpdateConversationTitle: RequestHandler = async (
  req,
  res,
) => {
  try {
    const { conversationId, newTitle } = req.body;

    if (!conversationId || !newTitle) {
      return res.status(400).json({
        error: "Missing required fields: conversationId, newTitle",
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

    console.log(
      "Updating conversation title:",
      conversationId,
      "to:",
      newTitle,
    );

    // Update conversation title
    const { data, error } = await supa
      .from("conversations")
      .update({ subject: newTitle })
      .eq("id", conversationId)
      .select("*")
      .single();

    if (error) {
      console.error("Error updating conversation title:", error);
      return res.status(500).json({
        error: "Failed to update conversation title",
        details: error.message,
      });
    }

    return res.json({
      success: true,
      conversation: data,
      message: "Conversation title updated successfully",
    });
  } catch (e: unknown) {
    console.error("Update conversation title error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
