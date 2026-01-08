import type { RequestHandler } from "express";

// Store verification codes in memory (in production, use Redis or database)
// Export for use in verify route
export const verificationCodes = new Map<
  string,
  { code: string; phone: string; expiresAt: number; verified?: boolean }
>();

// Clean up expired codes every 5 minutes
setInterval(
  () => {
    const now = Date.now();
    for (const [key, value] of verificationCodes.entries()) {
      if (value.expiresAt < now) {
        verificationCodes.delete(key);
      }
    }
  },
  5 * 60 * 1000,
);

export const handleVerifyPhoneInitiate: RequestHandler = async (req, res) => {
  try {
    console.log("[verify-phone/initiate] Request received:", {
      body: req.body,
      hasAuth: !!req.headers.authorization,
    });

    const { phone } = req.body as { phone?: string };

    if (!phone || typeof phone !== "string") {
      console.log("[verify-phone/initiate] Missing phone number");
      return res.status(400).json({
        error: "Phone number is required",
      });
    }

    // Validate phone number format (basic validation)
    const cleanPhone = phone.replace(/\s+/g, "").replace(/[^\d+]/g, "");
    if (cleanPhone.length < 10) {
      return res.status(400).json({
        error: "Invalid phone number format",
      });
    }

    // Verify authentication
    const authHeader = String(req.headers["authorization"] || "");
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return res.status(401).json({
        error: "Unauthorized - missing bearer token",
      });
    }

    const token = (authHeader.split(" ")[1] || "").trim();
    if (!token) {
      return res.status(401).json({
        error: "Unauthorized - invalid token",
      });
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({
        error: "Database configuration missing",
      });
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    interface SupabaseUser {
      id: string;
      email?: string;
      [key: string]: unknown;
    }
    interface SupabaseAuthResponse {
      data: { user: SupabaseUser | null } | null;
      error: { message?: string } | null;
    }
    const userRes = (await supa.auth.getUser(
      token,
    )) as unknown as SupabaseAuthResponse;
    const user: SupabaseUser | null = userRes?.data?.user || null;

    if (!user) {
      return res.status(401).json({
        error: "Unauthorized - user not found",
      });
    }

    const userId = String(user.id || "");

    // Generate random digit (0-9)
    const verificationDigit = Math.floor(Math.random() * 10).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

    // Store verification code
    verificationCodes.set(userId, {
      code: verificationDigit,
      phone: cleanPhone,
      expiresAt,
    });

    // Check if Twilio is configured
    const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
    const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
    const TWILIO_PHONE_NUMBER = process.env.TWILIO_PHONE_NUMBER;

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
      // In development, return the code directly (for testing)
      console.log(
        `[DEV MODE] Verification code for ${cleanPhone}: ${verificationDigit}`,
      );
      console.log("[verify-phone/initiate] Returning dev mode response");
      return res.json({
        success: true,
        message: "Verification call initiated (dev mode)",
        // In dev mode, return the code for testing
        devCode:
          process.env.NODE_ENV !== "production" ? verificationDigit : undefined,
      });
    }

    console.log(
      "[verify-phone/initiate] Twilio configured, attempting to make call",
    );

    // Make call using Twilio
    try {
      let twilioModule;
      try {
        twilioModule = require("twilio");
        if (!twilioModule) {
          throw new Error(
            "Twilio module not found. Install it with: pnpm add twilio",
          );
        }
      } catch (requireError: unknown) {
        console.error(
          "[verify-phone/initiate] Twilio require error:",
          requireError,
        );
        // Fallback to dev mode if Twilio is not installed
        console.log(
          `[DEV MODE] Twilio not installed. Verification code for ${cleanPhone}: ${verificationDigit}`,
        );
        return res.json({
          success: true,
          message:
            "Verification call initiated (dev mode - Twilio not installed)",
          devCode:
            process.env.NODE_ENV !== "production"
              ? verificationDigit
              : undefined,
        });
      }

      const twilioClient = twilioModule(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

      // Create TwiML for the call
      const baseUrl =
        process.env.APP_URL ||
        process.env.VITE_APP_URL ||
        "http://localhost:8080";
      const twimlUrl = `${baseUrl}/api/verify-phone/twiml?digit=${verificationDigit}`;

      console.log("[verify-phone/initiate] Creating Twilio call:", {
        to: cleanPhone,
        from: TWILIO_PHONE_NUMBER,
        twimlUrl,
      });

      const call = await twilioClient.calls.create({
        to: cleanPhone,
        from: TWILIO_PHONE_NUMBER,
        url: twimlUrl,
        method: "GET",
      });

      console.log(
        "[verify-phone/initiate] Call created successfully:",
        call.sid,
      );

      return res.json({
        success: true,
        message: "Verification call initiated",
        callSid: call.sid,
      });
    } catch (twilioError: unknown) {
      console.error("[verify-phone/initiate] Twilio error:", twilioError);
      interface TwilioError {
        message?: string;
        code?: string | number;
        status?: string | number;
        moreInfo?: string;
      }
      const twilioErr = twilioError as TwilioError;
      console.error("[verify-phone/initiate] Error details:", {
        message: twilioErr?.message,
        code: twilioErr?.code,
        status: twilioErr?.status,
        moreInfo: twilioErr?.moreInfo,
      });

      // Fallback to dev mode on Twilio errors
      console.log(
        `[DEV MODE] Twilio error occurred. Verification code for ${cleanPhone}: ${verificationDigit}`,
      );
      return res.json({
        success: true,
        message: "Verification call initiated (dev mode - Twilio error)",
        error: twilioErr?.message || "Twilio error",
        devCode:
          process.env.NODE_ENV !== "production" ? verificationDigit : undefined,
      });
    }
  } catch (e: unknown) {
    console.error("[verify-phone/initiate] Unexpected error:", e);
    const errorObj = e as { stack?: string; message?: string };
    console.error("[verify-phone/initiate] Error stack:", errorObj?.stack);
    const errorMessage =
      errorObj instanceof Error
        ? errorObj.message
        : "Failed to initiate verification call";
    return res.status(500).json({
      error: errorMessage,
      details: process.env.NODE_ENV !== "production" ? String(e) : undefined,
    });
  }
};
