import type { RequestHandler } from "express";

import { verificationCodes } from "./verify-phone-initiate";

export const handleVerifyPhoneVerify: RequestHandler = async (req, res) => {
  try {
    const { phone, code } = req.body as { phone?: string; code?: string };

    if (!phone || typeof phone !== "string") {
      return res.status(400).json({
        error: "Phone number is required",
      });
    }

    if (!code || typeof code !== "string") {
      return res.status(400).json({
        error: "Verification code is required",
      });
    }

    const cleanPhone = phone.replace(/\s+/g, "").replace(/[^\d+]/g, "");
    const cleanCode = code.trim();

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

    const stored = verificationCodes.get(userId);
    if (!stored) {
      return res.status(400).json({
        error: "Verification code not found or expired",
      });
    }

    if (stored.expiresAt < Date.now()) {
      verificationCodes.delete(userId);
      return res.status(400).json({
        error: "Verification code expired",
      });
    }

    if (stored.phone !== cleanPhone) {
      return res.status(400).json({
        error: "Phone number mismatch",
      });
    }

    if (stored.code !== cleanCode) {
      return res.status(400).json({
        error: "Invalid verification code",
      });
    }

    const { error: updateError } = await supa.from("profiles").upsert(
      {
        id: userId,
        email: user.email,
        phone: cleanPhone,
        phone_verified: true,
        phone_verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

    if (updateError) {
      console.error("Error updating profile:", updateError);
      return res.status(500).json({
        error: "Failed to update profile",
      });
    }

    verificationCodes.delete(userId);

    return res.json({
      success: true,
      message: "Phone number verified successfully",
    });
  } catch (e: unknown) {
    console.error("Verify phone verify error:", e);
    const errorMessage =
      e instanceof Error ? e.message : "Failed to verify phone number";
    return res.status(500).json({
      error: errorMessage,
    });
  }
};
