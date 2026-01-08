import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

export const handleMagicLinkVerify: RequestHandler = async (req, res) => {
  try {
    // Get token from query parameters
    const { token_hash, type, email } = req.query;

    if (!token_hash || typeof token_hash !== "string") {
      // Redirect to home with error
      return res.redirect(`/?error=invalid_token`);
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.redirect(`/?error=service_error`);
    }

    // Verify the token using Supabase
    // Note: Supabase handles token verification internally via the callback URL
    // This endpoint is typically called by Supabase after email verification
    // The actual verification happens in the frontend via AuthCallback page

    // For server-side verification (if needed), you would use:
    // const { data, error } = await supabaseService.auth.verifyOtp({
    //   token_hash: token_hash as string,
    //   type: 'magiclink',
    // });

    // Since Supabase handles this via the frontend callback,
    // we just redirect to the frontend callback page
    // The frontend will handle the actual verification
    const frontendCallbackUrl = `/auth/v1/callback?token_hash=${encodeURIComponent(token_hash as string)}${type ? `&type=${encodeURIComponent(type as string)}` : ""}${email ? `&email=${encodeURIComponent(email as string)}` : ""}`;

    return res.redirect(frontendCallbackUrl);
  } catch (error: unknown) {
    console.error("Error in handleMagicLinkVerify:", error);
    return res.redirect(`/?error=verification_failed`);
  }
};
