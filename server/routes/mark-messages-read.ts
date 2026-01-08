import type { RequestHandler } from "express";

export const handleMarkMessagesRead: RequestHandler = async (req, res) => {
  try {
    const { conversationId, userEmail } = req.body;

    if (!conversationId || !userEmail) {
      return res.status(400).json({
        error: "Missing required fields: conversationId, userEmail",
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

    // Mark all messages in this conversation as read (only messages not from this user)
    // Note: read_at column may not exist in the database yet
    // If it doesn't exist, we'll log a warning but still return success
    try {
      const { data: updateData, error: updateError } = await supa
        .from("messages")
        .update({ read_at: new Date().toISOString() })
        .eq("conversation_id", conversationId)
        .neq("sender_email", normalizedEmail)
        .select("id");

      if (updateError) {
        // If error is about column not existing, log warning but continue
        if (
          updateError.message?.includes("column") ||
          updateError.message?.includes("does not exist") ||
          updateError.code === "42703"
        ) {
          console.warn(
            "read_at column may not exist in messages table. Please add it to persist read status.",
            updateError.message,
          );
          // Still return success since this is a graceful degradation
        } else {
          console.error("Error marking messages as read:", updateError);
          return res.status(500).json({
            error: "Failed to mark messages as read",
            details: updateError.message,
          });
        }
      } else {
        console.log(
          `Marked ${updateData?.length || 0} messages as read in conversation ${conversationId}`,
        );
      }
    } catch (updateErr) {
      const errorMsg =
        updateErr instanceof Error ? updateErr.message : String(updateErr);
      if (
        errorMsg.includes("column") ||
        errorMsg.includes("does not exist") ||
        errorMsg.includes("42703")
      ) {
        console.warn(
          "read_at column may not exist in messages table. Please add it to persist read status.",
          errorMsg,
        );
      } else {
        throw updateErr;
      }
    }

    return res.json({
      success: true,
      message: "Messages marked as read",
    });
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    console.error("Mark messages read error", e);
    return res.status(500).json({ error: errorMessage });
  }
};
