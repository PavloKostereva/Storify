import type { RequestHandler } from "express";

/**
 * Admin endpoint to get all support conversations
 * Support conversations are identified by having booking_id starting with 'support-'
 */
export const handleGetSupportConversations: RequestHandler = async (
  req,
  res,
) => {
  try {
    // Verify admin token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    const authHeader = (req.headers["authorization"] as string) || "";
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!ADMIN_TOKEN) {
      return res.status(500).json({
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });
    }

    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    // Debug convenience: allow token via query param when headers aren't available
    if (!authOk) {
      const qToken = (req.query.token as string) || "";
      if (qToken && qToken === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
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

    // Get all support conversations (booking_id starts with 'support-')
    const { data: conversations, error: convError } = await supa
      .from("conversations")
      .select("id, subject, last_message_at, created_at")
      .like("booking_id", "support-%")
      .order("last_message_at", { ascending: false });

    if (convError) {
      console.error("Error fetching support conversations:", convError);
      return res.status(500).json({
        error: "Failed to fetch support conversations",
        details: convError.message,
      });
    }

    // Load messages for each conversation
    const conversationsWithMessages = await Promise.all(
      (conversations || []).map(async (conv) => {
        const { data: messages, error: _msgError } = await supa
          .from("messages")
          .select("id, sender_email, content, created_at, read_at")
          .eq("conversation_id", conv.id)
          .order("created_at", { ascending: true });

        // Add read_at field (null if column doesn't exist)
        const messagesWithReadAt = (messages || []).map((msg: any) => ({
          ...msg,
          read_at: msg.read_at || null,
        }));

        // Extract user email from subject (format: "Support conversation for user@example.com")
        const userEmailMatch = conv.subject?.match(/for (.+)$/);
        const userEmail = userEmailMatch ? userEmailMatch[1] : null;

        // Count unread messages (messages from users that don't have read_at)
        const unreadCount =
          messagesWithReadAt?.filter(
            (msg: { sender_email?: string; read_at?: string | null }) =>
              msg.sender_email !== "admin@boxbox.com" && !msg.read_at,
          ).length || 0;

        return {
          ...conv,
          messages: messagesWithReadAt,
          messageCount: messagesWithReadAt.length,
          unreadCount,
          userEmail,
        };
      }),
    );

    return res.json({
      success: true,
      conversations: conversationsWithMessages,
      count: conversationsWithMessages.length,
    });
  } catch (e: unknown) {
    console.error("Get support conversations error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
