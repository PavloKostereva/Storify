import type { RequestHandler } from "express";
import type { Request } from "express";
import type Stripe from "stripe";

interface RequestWithRawBody extends Omit<Request, "body"> {
  body?: string | Buffer;
}

interface ListingRow {
  id?: string;
  title?: string;
  subtitle?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  owner_email?: string;
  owner_name?: string;
  sqm?: number;
  features?: string;
  priceperday?: number;
}

interface SupabaseResponse<T> {
  data: T | null;
  error?: { message: string } | null;
}

interface ConversationData {
  id?: string;
}

interface CheckoutBookingRow {
  stripe_session_id: string;
  confirmation_number: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  country_city: string | null;
  discount_code: string | null;
  listing_id: string | null;
  title: string | null;
  location_text: string | null;
  amount_cents: number | null;
  currency: string | null;
  duration: string | null;
  cycle: string;
  created_at: string;
}

export const handleStripeWebhook: RequestHandler = async (req, res) => {
  console.log("=== STRIPE WEBHOOK CALLED ===", new Date().toISOString());
  try {
    // Stripe requires the raw request body for signature verification. When running under an
    // environment that already parsed JSON, the raw body may not be available. We attempt
    // to verify if a webhook secret is configured; if not, we will still log the event.
    const sig = req.headers["stripe-signature"] as string | undefined;

    const StripeModule = await import("stripe");
    const Stripe = (StripeModule &&
      (StripeModule.default ||
        StripeModule)) as typeof import("stripe").default;
    const stripe = new Stripe(process.env.STRIPE_SECRET, {
      apiVersion: "2022-11-15",
    } as any);

    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    let event: Stripe.Event | unknown;

    if (webhookSecret && sig) {
      // req.body should be the raw body (Buffer or string). If your platform parsed JSON already,
      // make sure to configure this route to receive the raw payload (express.raw).
      const raw = (req as RequestWithRawBody).body;
      event = stripe.webhooks.constructEvent(raw, sig, webhookSecret);
    } else {
      // Best-effort fallback: accept the parsed body (not recommended for production).
      event = req.body;
    }

    const isStripeEvent = (e: unknown): e is Stripe.Event => {
      return (
        e !== null &&
        typeof e === "object" &&
        "type" in e &&
        typeof (e as { type: unknown }).type === "string"
      );
    };

    console.log(
      "Stripe webhook received:",
      isStripeEvent(event) ? event.type : "unknown",
    );
    console.log("Webhook event details:", {
      type: isStripeEvent(event) ? event.type : undefined,
      id: isStripeEvent(event) ? event.id : undefined,
      created: isStripeEvent(event) ? event.created : undefined,
      data: isStripeEvent(event) && event.data ? "present" : "missing",
    });

    if (isStripeEvent(event) && event.type === "checkout.session.completed") {
      // Extract the Session object from the event
      const session = event.data?.object as Stripe.Checkout.Session;
      if (!session) {
        console.error("No session object in event data");
        return res.status(400).json({ error: "Invalid event data" });
      }

      console.log("Checkout session completed:", {
        id: session.id,
        customer: session.customer,
        metadata: session.metadata,
      });

      try {
        // Initialize ownerEmail variable
        let ownerEmail: string = "";

        const email: string | null =
          (session.customer_details && session.customer_details.email) ||
          (session as { customer_email?: string }).customer_email ||
          null;
        const md = (session.metadata || {}) as Record<string, string>;
        let title = String(md.title || "");
        let locationText = String(md.location_text || "");
        const raw = String(session.id || "");
        const clean = raw.replace(/[^a-zA-Z0-9]/g, "");
        const confirmationNumber = `ABB-${clean.slice(-10).toUpperCase()}`;
        const amountCents = Number(
          (session.amount_total ??
            (session as { amount_subtotal?: number }).amount_subtotal ??
            0) ||
            0,
        );
        const currency = String(
          (session.currency || "usd") as string,
        ).toUpperCase();

        // Attempt to enrich title/location from Supabase listings if configured
        let rows: ListingRow | null = null;
        try {
          const listingId = md.listingId || null;
          const SUPA_URL =
            process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
          const SERVICE_KEY =
            process.env.SUPABASE_SERVICE_ROLE ||
            process.env.SUPABASE_SERVICE_KEY;
          if (SUPA_URL && SERVICE_KEY && listingId) {
            const { createClient } = await import("@supabase/supabase-js");
            const supa = createClient(SUPA_URL, SERVICE_KEY, {
              auth: { persistSession: false },
            });
            let error: { message: string } | null = null;
            try {
              const r1 = await supa
                .from("listings")
                .select(
                  "id,title,subtitle,address,latitude,longitude,owner_email,owner_name,sqm,features,priceperday",
                )
                .eq("id", listingId)
                .is("deleted_at", null)
                .limit(1)
                .maybeSingle();
              rows = r1.data as ListingRow | null;
              error = (r1 as SupabaseResponse<ListingRow>).error || null;
              if (error && /deleted_at/.test(String(error.message || ""))) {
                const r2 = await supa
                  .from("listings")
                  .select(
                    "id,title,subtitle,address,latitude,longitude,owner_email,owner_name,sqm,features,priceperday",
                  )
                  .eq("id", listingId)
                  .limit(1)
                  .maybeSingle();
                rows = r2.data as ListingRow | null;
                error = (r2 as SupabaseResponse<ListingRow>).error || null;
              }
            } catch (e) {
              error = e;
            }
            if (!error && rows) {
              if (!title && rows.title) title = String(rows.title);
              if (!locationText)
                locationText = String(rows.address || rows.subtitle || "");
              // Store owner_email from initial query as fallback
              if (rows.owner_email && !ownerEmail) {
                ownerEmail = String(rows.owner_email);
                console.log(
                  "Using owner_email from initial query:",
                  ownerEmail,
                );
              }
            }
          }
        } catch (e) {
          console.error(
            "Failed to enrich listing data from Supabase in webhook",
            e,
          );
        }

        if (email) {
          // Calculate rental dates based on cycle and duration
          const startDate = new Date();
          const durationDays = Number(md.duration || 1); // duration is already in days from frontend
          const cycle = String(md.cycle || "monthly").toLowerCase();

          // Calculate how many periods this represents
          let daysInCycle = 30; // default to monthly
          switch (cycle) {
            case "daily":
              daysInCycle = 1;
              break;
            case "weekly":
              daysInCycle = 7;
              break;
            case "monthly":
              daysInCycle = 30;
              break;
            case "quarterly":
              daysInCycle = 90;
              break;
            case "yearly":
            case "annual":
              daysInCycle = 365;
              break;
            default:
              daysInCycle = 30; // fallback to monthly
          }

          // For quarterly bookings, show 3 monthly periods
          const numberOfPeriods =
            cycle === "quarterly" ? 3 : Math.round(durationDays / daysInCycle);
          const endDate = new Date(
            startDate.getTime() + durationDays * 24 * 60 * 60 * 1000,
          );

          // Get additional listing details
          const listingId = md.listingId || null;
          let ownerName = "";
          // ownerEmail already initialized above from initial query
          let sqm = "";
          let features = "";

          const SUPA_URL_EMAIL =
            process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
          const SERVICE_KEY_EMAIL =
            process.env.SUPABASE_SERVICE_ROLE ||
            process.env.SUPABASE_SERVICE_KEY;

          if (SUPA_URL_EMAIL && SERVICE_KEY_EMAIL && listingId) {
            try {
              const { createClient } = await import("@supabase/supabase-js");
              const supa = createClient(SUPA_URL_EMAIL, SERVICE_KEY_EMAIL, {
                auth: { persistSession: false },
              });
              const listingData = await supa
                .from("listings")
                .select("owner_email,sqm,features")
                .eq("id", listingId)
                .maybeSingle();

              if (listingData.data) {
                ownerName = "Storage Owner"; // Default name since owner_name column doesn't exist yet
                ownerEmail = listingData.data.owner_email || ownerEmail || "";
                sqm = listingData.data.sqm ? `${listingData.data.sqm} m²` : "";
                features = listingData.data.features || "";
                console.log("Retrieved owner data:", {
                  ownerName,
                  ownerEmail,
                  sqm,
                  features: features.substring(0, 50) + "...",
                });
              } else {
                console.log("No listing data found for listingId:", listingId);
                if (!ownerEmail && rows?.owner_email) {
                  ownerEmail = String(rows.owner_email);
                  console.log(
                    "Using owner_email from initial query as fallback:",
                    ownerEmail,
                  );
                }
              }
            } catch (e) {
              console.error("Failed to get additional listing details:", e);
            }
          }

          const subject = `Your storage booking is confirmed · ${confirmationNumber}`;
          const lines = [
            `Dear ${md.full_name || "Customer"},`,
            ``,
            `Your storage unit booking has been confirmed! Payment was successful.`,
            ``,
            `📋 BOOKING DETAILS:`,
            `Confirmation #: ${confirmationNumber}`,
            `Storage Unit: ${title || md.listingId || "N/A"}`,
            `Location: ${locationText || "N/A"}`,
            `Size: ${sqm || "N/A"}`,
            ``,
            `👤 STORAGE OWNER:`,
            `Name: ${ownerName || "N/A"}`,
            `Email: ${ownerEmail || "N/A"}`,
            ``,
            `📅 RENTAL PERIOD:`,
            `Start Date: ${startDate.toLocaleDateString("en-US", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}`,
            `End Date: ${endDate.toLocaleDateString("en-US", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}`,
            `Duration: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
            `Rental Type: ${cycle.charAt(0).toUpperCase() + cycle.slice(1)}`,
            ``,
            `💰 PAYMENT BREAKDOWN:`,
            `Rental Period: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
            `Rate per monthly: ${
              amountCents && numberOfPeriods > 0
                ? (amountCents / 100 / numberOfPeriods).toLocaleString(
                    undefined,
                    {
                      style: "currency",
                      currency: currency || "USD",
                    },
                  )
                : "N/A"
            }`,
            `Quantity: ${numberOfPeriods} monthlys`,
            `Insurance: ${
              amountCents && numberOfPeriods > 0
                ? ((amountCents / 100) * 0.03125).toLocaleString(undefined, {
                    style: "currency",
                    currency: currency || "USD",
                  })
                : "N/A"
            }`,
            `Subtotal: ${
              amountCents
                ? (amountCents / 100).toLocaleString(undefined, {
                    style: "currency",
                    currency: currency || "USD",
                  })
                : "N/A"
            }`,
            `Total Amount: ${
              amountCents
                ? (amountCents / 100).toLocaleString(undefined, {
                    style: "currency",
                    currency: currency || "USD",
                  })
                : "N/A"
            }`,
            ``,
            `💳 MONTHLY PAYMENT:`,
            `You will be charged ${
              amountCents && numberOfPeriods > 0
                ? (amountCents / 100 / numberOfPeriods).toLocaleString(
                    undefined,
                    {
                      style: "currency",
                      currency: currency || "USD",
                    },
                  )
                : "N/A"
            } per month for ${numberOfPeriods} months`,
            ``,
            `🏠 STORAGE FEATURES:`,
            features
              ? features
                  .split("\n")
                  .map((line) => `• ${line.trim()}`)
                  .join("\n")
              : "• Standard storage unit",
            ``,
            `💬 COMMUNICATION:`,
            `You can communicate with the storage owner through the chat system in your account.`,
            ``,
            `📧 INVOICE:`,
            `We will email your invoice to this address automatically.`,
            ``,
            `Thank you for choosing our storage service!`,
            ``,
            `Best regards,`,
            `BoxBox Storage Team`,
          ]
            .filter(Boolean)
            .join("\n");

          const { sendEmail } = await import("../utils/email");
          await sendEmail({
            to: [email],
            subject,
            message: lines,
            meta: {
              confirmationNumber,
              sessionId: session.id,
              listingId: md.listingId || null,
            },
          });

          // Send notification email to storage owner
          console.log("Checking owner email notification:", {
            ownerEmail,
            customerEmail: email,
            ownerName,
            listingId: md.listingId,
            ownerEmailFromDb: ownerEmail,
            shouldSend: ownerEmail && ownerEmail.trim() && ownerEmail !== email,
            ownerEmailEmpty: !ownerEmail || !ownerEmail.trim(),
            sameAsCustomer: ownerEmail === email,
          });

          // Only send to owner if we have a valid owner email from database
          if (ownerEmail && ownerEmail.trim() && ownerEmail !== email) {
            console.log("Attempting to send owner notification email...");
            const ownerSubject = `New booking for your storage unit · ${confirmationNumber}`;
            const ownerLines = [
              `Dear ${ownerName || "Storage Owner"},`,
              ``,
              `Great news! Your storage unit has been booked by a new customer.`,
              ``,
              `📋 BOOKING DETAILS:`,
              `Confirmation #: ${confirmationNumber}`,
              `Storage Unit: ${title || md.listingId || "N/A"}`,
              `Location: ${locationText || "N/A"}`,
              `Size: ${sqm || "N/A"}`,
              ``,
              `👤 CUSTOMER INFORMATION:`,
              `Name: ${md.full_name || "N/A"}`,
              `Email: ${email}`,
              `Phone: ${md.phone || "N/A"}`,
              `Country/City: ${md.country_city || "N/A"}`,
              ``,
              `📅 RENTAL PERIOD:`,
              `Start Date: ${startDate.toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`,
              `End Date: ${endDate.toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`,
              `Duration: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
              `Rental Type: ${cycle.charAt(0).toUpperCase() + cycle.slice(1)}`,
              ``,
              `💰 PAYMENT BREAKDOWN:`,
              `Rental Period: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
              `Rate per monthly: ${
                amountCents && numberOfPeriods > 0
                  ? (amountCents / 100 / numberOfPeriods).toLocaleString(
                      undefined,
                      {
                        style: "currency",
                        currency: currency || "USD",
                      },
                    )
                  : "N/A"
              }`,
              `Quantity: ${numberOfPeriods} monthlys`,
              `Insurance: ${
                amountCents && numberOfPeriods > 0
                  ? ((amountCents / 100) * 0.03125).toLocaleString(undefined, {
                      style: "currency",
                      currency: currency || "USD",
                    })
                  : "N/A"
              }`,
              `Subtotal: ${
                amountCents
                  ? (amountCents / 100).toLocaleString(undefined, {
                      style: "currency",
                      currency: currency || "USD",
                    })
                  : "N/A"
              }`,
              `Total Amount: ${
                amountCents
                  ? (amountCents / 100).toLocaleString(undefined, {
                      style: "currency",
                      currency: currency || "USD",
                    })
                  : "N/A"
              }`,
              ``,
              `🏠 STORAGE FEATURES:`,
              features
                ? features
                    .split("\n")
                    .map((line) => `• ${line.trim()}`)
                    .join("\n")
                : "• Standard storage unit",
              ``,
              `💬 NEXT STEPS:`,
              `• A chat conversation has been created between you and the customer`,
              `• You can communicate through the chat system in your account`,
              `• Make sure to provide access instructions to the customer`,
              `• Contact the customer if you need any additional information`,
              ``,
              `Thank you for using our platform!`,
              ``,
              `Best regards,`,
              `BoxBox Storage Team`,
            ]
              .filter(Boolean)
              .join("\n");

            try {
              console.log("Sending owner notification email to:", ownerEmail);
              const result = await sendEmail({
                to: [ownerEmail],
                subject: ownerSubject,
                message: ownerLines,
                meta: {
                  confirmationNumber,
                  sessionId: session.id,
                  listingId: md.listingId || null,
                  recipient: "owner",
                },
              });
              console.log("Owner email sent successfully:", result);
              // If email was saved locally or sent via webhook fallback, that's fine
              if (
                result.provider === "local-fallback" ||
                result.provider === "webhook-fallback"
              ) {
                console.log(
                  "Owner email handled via fallback mechanism:",
                  result.provider,
                );
              }
            } catch (e) {
              const errorMsg = e instanceof Error ? e.message : String(e);
              console.error(
                "Failed to send owner notification email:",
                errorMsg,
              );

              // Only try /api/notify if it's not a credits exceeded error (already handled by sendEmail)
              if (!errorMsg.includes("Maximum credits exceeded")) {
                // Fallback: try to send via /api/notify endpoint
                try {
                  console.log("Trying fallback notification via /api/notify");
                  const fallbackResponse = await fetch(
                    `${process.env.BASE_URL || "http://localhost:8080"}/api/notify`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        userEmail: ownerEmail,
                        subject: ownerSubject,
                        message: Array.isArray(ownerLines)
                          ? ownerLines.join("\n")
                          : ownerLines,
                        meta: {
                          confirmationNumber,
                          sessionId: session.id,
                          listingId: md.listingId || null,
                          recipient: "owner",
                          fallback: true,
                        },
                      }),
                    },
                  );
                  const fallbackResult = await fallbackResponse
                    .json()
                    .catch(() => ({}));
                  console.log(
                    "Fallback notification result:",
                    fallbackResponse.ok
                      ? fallbackResult
                      : await fallbackResponse
                          .text()
                          .catch(() => "unknown error"),
                  );
                } catch (fallbackError) {
                  console.error(
                    "Fallback notification also failed:",
                    fallbackError,
                  );
                }
              } else {
                console.log(
                  "Email already handled by sendEmail fallback (credits exceeded)",
                );
              }
            }
          } else {
            console.log("Owner email notification skipped:", {
              reason: !ownerEmail
                ? "No owner email"
                : ownerEmail === email
                  ? "Same as customer email"
                  : "Other reason",
              ownerEmail,
              customerEmail: email,
            });
          }

          // Send notification email to admin (bookings@boxbox.com)
          const adminEmail = "bookings@boxbox.com";
          if (adminEmail) {
            const adminSubject = `New storage booking · ${confirmationNumber}`;
            const adminLines = [
              `New storage unit booking received!`,
              ``,
              `📋 BOOKING DETAILS:`,
              `Confirmation #: ${confirmationNumber}`,
              `Storage Unit: ${title || md.listingId || "N/A"}`,
              `Location: ${locationText || "N/A"}`,
              `Size: ${sqm || "N/A"}`,
              ``,
              `👤 CUSTOMER INFORMATION:`,
              `Name: ${md.full_name || "N/A"}`,
              `Email: ${email}`,
              `Phone: ${md.phone || "N/A"}`,
              `Country/City: ${md.country_city || "N/A"}`,
              ``,
              `👤 STORAGE OWNER:`,
              `Name: ${ownerName || "N/A"}`,
              `Email: ${ownerEmail || "N/A"}`,
              ``,
              `📅 RENTAL PERIOD:`,
              `Start Date: ${startDate.toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`,
              `End Date: ${endDate.toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`,
              `Duration: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
              `Rental Type: ${cycle.charAt(0).toUpperCase() + cycle.slice(1)}`,
              ``,
              `💰 PAYMENT BREAKDOWN:`,
              `Rental Period: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
              `Rate per monthly: ${
                amountCents && numberOfPeriods > 0
                  ? (amountCents / 100 / numberOfPeriods).toLocaleString(
                      undefined,
                      {
                        style: "currency",
                        currency: currency || "USD",
                      },
                    )
                  : "N/A"
              }`,
              `Quantity: ${numberOfPeriods} monthlys`,
              `Insurance: ${
                amountCents && numberOfPeriods > 0
                  ? ((amountCents / 100) * 0.03125).toLocaleString(undefined, {
                      style: "currency",
                      currency: currency || "USD",
                    })
                  : "N/A"
              }`,
              `Subtotal: ${
                amountCents
                  ? (amountCents / 100).toLocaleString(undefined, {
                      style: "currency",
                      currency: currency || "USD",
                    })
                  : "N/A"
              }`,
              `Total Amount: ${
                amountCents
                  ? (amountCents / 100).toLocaleString(undefined, {
                      style: "currency",
                      currency: currency || "USD",
                    })
                  : "N/A"
              }`,
              `Stripe Session ID: ${session.id}`,
              ``,
              `🏠 STORAGE FEATURES:`,
              features
                ? features
                    .split("\n")
                    .map((line) => `• ${line.trim()}`)
                    .join("\n")
                : "• Standard storage unit",
              ``,
              `📊 SYSTEM INFO:`,
              `Booking Date: ${new Date().toLocaleString()}`,
              `Discount Code: ${md.discount_code || "None"}`,
              `Listing ID: ${md.listingId || "N/A"}`,
              ``,
              `This is an automated notification from BoxBox Storage Platform.`,
            ]
              .filter(Boolean)
              .join("\n");

            try {
              await sendEmail({
                to: [adminEmail],
                subject: adminSubject,
                message: adminLines,
                meta: {
                  confirmationNumber,
                  sessionId: session.id,
                  listingId: md.listingId || null,
                  recipient: "admin",
                },
              });
            } catch (e) {
              console.error("Failed to send admin notification email:", e);
            }
          }
        }

        // Persist to Supabase if configured
        try {
          const SUPA_URL =
            process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
          const SERVICE_KEY =
            process.env.SUPABASE_SERVICE_ROLE ||
            process.env.SUPABASE_SERVICE_KEY;
          if (SUPA_URL && SERVICE_KEY) {
            const { createClient } = await import("@supabase/supabase-js");
            const supa = createClient(SUPA_URL, SERVICE_KEY, {
              auth: { persistSession: false },
            });
            // Use start_date as cycle if provided (from metadata), otherwise use current date
            // Never use md.cycle as it might be "monthly", "quarterly", etc. (not a date)
            // Only use start_date or fallback to current date
            const cycleValue = md.start_date || new Date().toISOString();

            const row: CheckoutBookingRow = {
              stripe_session_id: raw,
              confirmation_number: confirmationNumber,
              email: email ? String(email).toLowerCase() : null,
              full_name: md.full_name || null,
              phone: md.phone || null,
              country_city: md.country_city || null,
              discount_code: md.discount_code || null,
              listing_id: md.listingId || null,
              title: title || null,
              location_text: locationText || null,
              amount_cents: amountCents || null,
              currency: currency || null,
              duration: (md.duration as string) || null,
              cycle: String(cycleValue),
              created_at: new Date().toISOString(),
            };
            await supa
              .from("checkout_bookings")
              .upsert(row, { onConflict: "stripe_session_id" });

            // Create messaging conversation for all bookings
            try {
              if (md.listingId && email) {
                console.log(
                  "Creating conversation for listing:",
                  md.listingId,
                  "email:",
                  email,
                );
                // fetch provider email
                const lr = await supa
                  .from("listings")
                  .select("owner_email")
                  .eq("id", md.listingId)
                  .maybeSingle();
                const provider =
                  (lr.data && (lr.data as ListingRow).owner_email) || null;
                console.log("Provider email from webhook:", provider);
                if (provider) {
                  let convId: string | null = null;
                  const existing = await supa
                    .from("conversations")
                    .select("id")
                    .eq("booking_id", confirmationNumber)
                    .maybeSingle();
                  if (existing.data && (existing.data as ConversationData).id) {
                    convId = String((existing.data as ConversationData).id);
                  }
                  if (!convId) {
                    console.log(
                      "Creating new conversation from webhook for booking:",
                      confirmationNumber,
                    );
                    const ins = await supa
                      .from("conversations")
                      .insert({
                        listing_id: md.listingId,
                        booking_id: confirmationNumber,
                        subject: title || null,
                      })
                      .select("id")
                      .single();
                    convId =
                      (ins.data && (ins.data as ConversationData).id) || null;
                    console.log(
                      "Created conversation from webhook:",
                      convId,
                      "error:",
                      (ins as SupabaseResponse<ConversationData>).error,
                    );
                  }
                  if (convId) {
                    console.log(
                      "Setting up participants from webhook for conversation:",
                      convId,
                    );
                    const participants = [
                      {
                        conversation_id: convId,
                        email: String(email).toLowerCase(),
                        role: "buyer",
                      },
                      {
                        conversation_id: convId,
                        email: String(provider).toLowerCase(),
                        role: "provider",
                      },
                    ];
                    console.log("Webhook participants:", participants);
                    const participantResult = await supa
                      .from("conversation_participants")
                      .upsert(participants);
                    console.log(
                      "Webhook participants upsert result:",
                      participantResult,
                    );

                    // Seed a system message
                    const msgTitle =
                      title ||
                      (md.listingId ? `Listing ${md.listingId}` : "Listing");
                    const msgLoc = locationText || md.location_text || "";
                    const messageContent = `Your booking for ${msgTitle}${msgLoc ? ` (${msgLoc})` : ""} is confirmed.`;
                    console.log(
                      "Sending initial message from webhook:",
                      messageContent,
                    );

                    const messageResult = await supa.from("messages").insert({
                      conversation_id: convId,
                      sender_email: String(provider).toLowerCase(),
                      content: messageContent,
                    });
                    console.log(
                      "Webhook message insert result:",
                      messageResult,
                    );
                  }
                }
              }
            } catch (e) {
              console.error("Failed to create conversation after booking", e);
            }
          }
        } catch (storeErr) {
          console.error("Bookings store failed", storeErr);
        }
      } catch (e) {
        console.error("Failed to send confirmation email", e);
      }
    }

    return res.status(200).json({ received: true });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("Stripe webhook error:", errorMessage);
    return res.status(400).send(`Webhook Error: ${errorMessage}`);
  }
};
