import type { RequestHandler } from "express";
import type { SaveIbanRequest, SaveIbanResponse } from "@shared/api";

export const handleSaveIban: RequestHandler = async (req, res) => {
  try {
    const body = req.body as SaveIbanRequest;
    const { iban } = body;

    if (!iban || typeof iban !== "string") {
      return res.status(400).json({
        ok: false,
        error: "IBAN is required",
      } as SaveIbanResponse);
    }

    const cleanIban = iban.replace(/\s+/g, "").toUpperCase();
    if (cleanIban.length < 15 || cleanIban.length > 34) {
      return res.status(400).json({
        ok: false,
        error: "Invalid IBAN format",
      } as SaveIbanResponse);
    }

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({
        ok: false,
        error: "Database configuration missing",
      } as SaveIbanResponse);
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const authHeader = String(req.headers["authorization"] || "");
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return res.status(401).json({
        ok: false,
        error: "Unauthorized - missing bearer token",
      } as SaveIbanResponse);
    }

    const token = (authHeader.split(" ")[1] || "").trim();
    if (!token) {
      return res.status(401).json({
        ok: false,
        error: "Unauthorized - invalid token",
      } as SaveIbanResponse);
    }

    interface SupabaseUserResponse {
      data?: {
        user?: {
          id: string;
          email?: string;
          [key: string]: unknown;
        } | null;
      } | null;
      error?: { message: string } | null;
    }
    const userRes = await supa.auth.getUser(token);
    const user = (userRes as SupabaseUserResponse)?.data?.user || null;

    if (!user) {
      return res.status(401).json({
        ok: false,
        error: "Unauthorized - user not found",
      } as SaveIbanResponse);
    }

    const userId = String(user.id || "");
    const userEmail = user.email ? String(user.email).toLowerCase() : null;

    if (!userEmail) {
      return res.status(400).json({
        ok: false,
        error: "User email not found",
      } as SaveIbanResponse);
    }

    // Check if profile exists, if not create it
    const { data: existingProfile } = await supa
      .from("profiles")
      .select("id, email")
      .eq("id", userId)
      .maybeSingle();

    if (!existingProfile) {
      // Create profile if it doesn't exist
      const { error: createError } = await supa.from("profiles").insert({
        id: userId,
        email: userEmail,
        iban: cleanIban,
        iban_submitted_at: new Date().toISOString(),
      });

      if (createError) {
        console.error("Error creating profile with IBAN:", createError);
        return res.status(500).json({
          ok: false,
          error: "Failed to save IBAN",
        } as SaveIbanResponse);
      }
    } else {
      // Update existing profile
      const { error: updateError } = await supa
        .from("profiles")
        .update({
          iban: cleanIban,
          iban_submitted_at: new Date().toISOString(),
        })
        .eq("id", userId);

      if (updateError) {
        console.error("Error updating IBAN:", updateError);
        return res.status(500).json({
          ok: false,
          error: "Failed to save IBAN",
        } as SaveIbanResponse);
      }
    }

    try {
      if (process.env.STRIPE_SECRET) {
        const StripeModule = await import("stripe");
        interface StripeConstructor {
          new (
            key: string,
            options?: { apiVersion: string },
          ): {
            customers: {
              create: (params: unknown) => Promise<unknown>;
              update: (id: string, params: unknown) => Promise<unknown>;
              list: (
                params: unknown,
              ) => Promise<{ data: Array<{ id: string }> }>;
            };
            [key: string]: unknown;
          };
        }
        const StripeModuleExport = StripeModule?.default || StripeModule;
        const Stripe = StripeModuleExport as unknown as StripeConstructor;
        const stripe = new Stripe(process.env.STRIPE_SECRET as string, {
          apiVersion: "2022-11-15",
        });

        const customers = await stripe.customers.list({
          email: userEmail.toLowerCase(),
          limit: 1,
        });

        if (customers.data.length > 0) {
          await stripe.customers.update(customers.data[0].id, {
            metadata: {
              iban: cleanIban,
              iban_submitted_at: new Date().toISOString(),
            },
          });
        } else {
          await stripe.customers.create({
            email: userEmail.toLowerCase(),
            metadata: {
              iban: cleanIban,
              iban_submitted_at: new Date().toISOString(),
            },
          });
        }
      }
    } catch (stripeError) {
      console.error("Stripe metadata update failed:", stripeError);
    }

    // Send admin notification about IBAN submission
    try {
      const { sendEmail } = await import("../utils/email");
      const adminEmail =
        process.env.ADMIN_EMAIL || process.env.ADMIN_NOTIFICATION_EMAIL;
      if (adminEmail) {
        const subject = `New IBAN Submission - ${userEmail}`;
        const message = [
          `A user has submitted their IBAN for verification:`,
          ``,
          `User Email: ${userEmail}`,
          `IBAN: ${cleanIban}`,
          `Submitted At: ${new Date().toISOString()}`,
          ``,
          `Please verify this IBAN and contact the user to complete the verification process.`,
          ``,
          `This is an automated notification from BoxBox Storage Platform.`,
        ].join("\n");

        await sendEmail({
          to: [adminEmail],
          subject,
          message,
          meta: {
            type: "iban_submission",
            userEmail,
            iban: cleanIban,
            submittedAt: new Date().toISOString(),
          },
        });
      }
    } catch (emailError) {
      console.error("Failed to send admin IBAN notification:", emailError);
    }

    return res.json({
      ok: true,
      message: "IBAN saved successfully. You can now receive payouts.",
    } as SaveIbanResponse);
  } catch (error) {
    console.error("Error in handleSaveIban:", error);
    return res.status(500).json({
      ok: false,
      error: "Internal server error",
    } as SaveIbanResponse);
  }
};
