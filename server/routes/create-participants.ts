import type { RequestHandler } from "express";

export const handleCreateParticipants: RequestHandler = async (req, res) => {
  try {
    const { conversationId, buyerEmail, providerEmail } = req.body;

    if (!conversationId || !buyerEmail) {
      return res.status(400).json({
        error: "Missing required fields: conversationId, buyerEmail",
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

    console.log("Creating participants for conversation:", conversationId);

    // Try to insert participants directly
    const participants = [
      {
        conversation_id: conversationId,
        email: buyerEmail.toLowerCase(),
        role: "buyer",
      },
    ];

    if (providerEmail) {
      participants.push({
        conversation_id: conversationId,
        email: providerEmail.toLowerCase(),
        role: "provider",
      });
    }

    console.log("Participants to create:", participants);

    const { data, error } = await supa
      .from("conversation_participants")
      .insert(participants)
      .select();

    if (error) {
      console.error("Error creating participants:", error);
      return res.status(500).json({
        error: "Failed to create participants",
        details: error.message,
        code: error.code,
      });
    }

    console.log("Successfully created participants:", data);

    return res.json({
      success: true,
      participants: data,
      message: "Participants created successfully",
    });
  } catch (e: unknown) {
    console.error("Create participants error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
