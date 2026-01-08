import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

export const handleMagicLinkSend: RequestHandler = async (req, res) => {
  try {
    const { email, redirectTo, userData } = req.body;

    if (
      !email ||
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        ok: false,
        error: "Valid email is required",
      });
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured",
      });
    }

    // Get the redirect URL from request or environment
    const emailRedirectTo =
      redirectTo ||
      process.env.MAGIC_LINK_REDIRECT_URL ||
      process.env.VITE_MAGIC_LINK_REDIRECT_URL ||
      `${req.protocol}://${req.get("host")}/auth/v1/callback`;

    // Send magic link via Supabase Admin API
    // This allows server-side magic link generation
    const { data, error } = await supabaseService.auth.admin.generateLink({
      type: "magiclink",
      email: email.toLowerCase().trim(),
      options: {
        redirectTo: emailRedirectTo,
        data: userData || {},
      },
    });

    if (error) {
      console.error("Error sending magic link:", error);
      return res.status(500).json({
        ok: false,
        error: "Failed to send magic link",
        details: error.message,
      });
    }

    // Note: In production, Supabase will send the email automatically
    // The link is in data.properties.action_link
    // For development, you might want to log it or return it
    if (process.env.NODE_ENV === "development") {
      console.log("Magic link generated:", data.properties?.action_link);
    }

    res.json({
      ok: true,
      message: "Magic link sent successfully",
      // Don't expose the link in production
      ...(process.env.NODE_ENV === "development" && {
        link: data.properties?.action_link,
      }),
    });
  } catch (error: unknown) {
    console.error("Error in handleMagicLinkSend:", error);
    res.status(500).json({
      ok: false,
      error: "Internal server error",
      details: error instanceof Error ? error.message : String(error),
    });
  }
};
