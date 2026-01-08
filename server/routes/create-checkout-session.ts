import type { RequestHandler } from "express";

function calculateEndDate(startDate: Date, durationDays: number): Date {
  const end = new Date(startDate);
  end.setDate(end.getDate() + Math.max(1, durationDays));
  return end;
}

function datesOverlap(
  start1: Date,
  end1: Date,
  start2: Date,
  end2: Date,
): boolean {
  return start1 < end2 && start2 < end1;
}

function isBookingActive(
  cycle: string | null,
  duration: string | null,
): boolean {
  if (!cycle || !duration) return false;
  try {
    const start = new Date(cycle);
    if (isNaN(start.getTime())) return false;
    const days = Number(duration) || 0;
    if (days <= 0) return false;
    const end = calculateEndDate(start, days);
    const now = new Date();
    return end > now;
  } catch {
    return false;
  }
}

export const handleCreateCheckoutSession: RequestHandler = async (req, res) => {
  try {
    const body = req.body || {};
    console.log("Create checkout session request body:", JSON.stringify(body));
    const {
      listingId,
      cycle,
      duration: durationParam,
      email,
      start_date,
    } = body;
    let duration = durationParam;
    if (!duration || !Number.isFinite(duration)) duration = 30;

    let bookingStartDate: Date | null = null;
    if (start_date) {
      bookingStartDate = new Date(start_date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (isNaN(bookingStartDate.getTime()) || bookingStartDate < today) {
        return res
          .status(400)
          .json({ ok: false, error: "Start date must be a valid future date" });
      }
    }

    // Check if user is trying to book their own listing
    if (listingId && email) {
      try {
        const SUPA_URL =
          process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
        const SERVICE_KEY =
          process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

        if (SUPA_URL && SERVICE_KEY) {
          const { createClient } = await import("@supabase/supabase-js");
          const supa = createClient(SUPA_URL, SERVICE_KEY, {
            auth: { persistSession: false },
          });

          // Get listing owner email
          const { data: listingData, error: listingError } = await supa
            .from("listings")
            .select("owner_email")
            .eq("id", listingId)
            .maybeSingle();

          if (!listingError && listingData) {
            interface ListingData {
              owner_email?: string;
            }
            const ownerEmail = (listingData as ListingData).owner_email;
            const userEmail = String(email).toLowerCase().trim();

            if (
              ownerEmail &&
              String(ownerEmail).toLowerCase().trim() === userEmail
            ) {
              return res.status(403).json({
                ok: false,
                error:
                  "You cannot book your own listing. Please choose a different storage.",
              });
            }
          }
        }
      } catch (ownerCheckError) {
        console.warn("Error checking listing ownership:", ownerCheckError);
        // Continue - don't block booking if ownership check fails
      }
    }

    // Check for existing active bookings that would conflict with this booking
    // Use provided start_date, or default to today if not provided
    const checkStartDate = bookingStartDate || new Date();
    if (listingId) {
      try {
        const SUPA_URL =
          process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
        const SERVICE_KEY =
          process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

        if (SUPA_URL && SERVICE_KEY) {
          const { createClient } = await import("@supabase/supabase-js");
          const supa = createClient(SUPA_URL, SERVICE_KEY, {
            auth: { persistSession: false },
          });

          const { data: existingBookings, error: bookingsError } = await supa
            .from("checkout_bookings")
            .select("cycle, duration, listing_id")
            .eq("listing_id", listingId);

          if (!bookingsError && existingBookings) {
            const bookingEndDate = calculateEndDate(checkStartDate, duration);

            for (const booking of existingBookings) {
              if (!isBookingActive(booking.cycle, booking.duration)) {
                continue;
              }

              try {
                const existingStart = new Date(booking.cycle!);
                const existingDuration = Number(booking.duration) || 0;
                if (existingDuration <= 0) continue;

                const existingEnd = calculateEndDate(
                  existingStart,
                  existingDuration,
                );

                // Check if dates overlap
                if (
                  datesOverlap(
                    checkStartDate,
                    bookingEndDate,
                    existingStart,
                    existingEnd,
                  )
                ) {
                  return res.status(409).json({
                    ok: false,
                    error:
                      "This storage is already booked for the selected dates. Please choose different dates.",
                  });
                }
              } catch (e) {
                console.warn("Error checking booking conflict:", e);
                // Continue checking other bookings
              }
            }
          }
        }
      } catch (availabilityError) {
        console.error(
          "Error checking booking availability:",
          availabilityError,
        );
        // Don't block the booking if availability check fails - log and continue
        // This allows the system to still function if there's a temporary DB issue
      }
    }

    // Accept amount_cents (preferred) or amount in dollars
    let amountCents = Number.isFinite(body.amount_cents)
      ? Number(body.amount_cents)
      : Math.round(Number(body.amount || body.price || 0) * 100);
    if (!Number.isFinite(amountCents)) {
      return res
        .status(400)
        .json({ ok: false, error: "Invalid amount payload" });
    }
    if (amountCents < 100) {
      amountCents = 100; // enforce safe minimum (>= $1.00)
    }

    const isPrivateProperty =
      body.category === "private" || body.type === "private";

    if (!process.env.STRIPE_SECRET) {
      return res
        .status(500)
        .json({ ok: false, error: "Missing STRIPE_SECRET on server" });
    }
    const StripeModule = await import("stripe");
    interface StripeConstructor {
      new (
        key: string,
        options?: { apiVersion: string },
      ): {
        checkout: {
          sessions: {
            create: (params: unknown) => Promise<{
              id: string;
              url: string | null;
              metadata?: Record<string, string>;
            }>;
            retrieve: (
              id: string,
            ) => Promise<{ metadata?: Record<string, string> }>;
          };
        };
        [key: string]: unknown;
      };
    }
    const StripeModuleExport = StripeModule?.default || StripeModule;
    const Stripe = StripeModuleExport as unknown as StripeConstructor;
    const stripe = new Stripe(process.env.STRIPE_SECRET as string, {
      apiVersion: "2022-11-15",
    });

    // Use an explicit public base URL when configured (useful for preview links that require auth).
    const baseUrl =
      process.env.CHECKOUT_BASE_URL ||
      req.headers.origin ||
      `${req.protocol}://${req.get("host")}`;
    // Include the Stripe session id placeholder so we can verify the session on success if needed.
    const successUrl = `${baseUrl}/confirmation?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${baseUrl}/?checkout=cancel`;

    // support optional insurance line item (amount in cents)
    const insuranceCents = Number.isFinite(body.insurance_cents)
      ? Number(body.insurance_cents)
      : Number.isFinite(body.insuranceAmountCents)
        ? Number(body.insuranceAmountCents)
        : 0;

    interface LineItem {
      price_data: {
        currency: string;
        product_data: { name: string };
        unit_amount: number;
      };
      quantity: number;
    }
    const lineItems: LineItem[] = [
      {
        price_data: {
          currency: "eur",
          product_data: {
            name:
              body.title || (listingId ? `Listing ${listingId}` : "Listing"),
          },
          unit_amount: amountCents,
        },
        quantity: 1,
      },
    ];

    if (insuranceCents > 0) {
      lineItems.push({
        price_data: {
          currency: "eur",
          product_data: { name: "One-click insurance" },
          unit_amount: insuranceCents,
        },
        quantity: 1,
      });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      line_items: lineItems,
      customer_email: email || undefined,
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        listingId: String(listingId || ""),
        title: String(body.title || ""),
        location_text: String(body.location_text || ""),
        full_name: String(body.full_name || ""),
        phone: String(body.phone || ""),
        country_city: String(body.country_city || ""),
        discount_code: String(body.discount_code || ""),
        cycle: String(cycle || ""),
        duration: String(duration || ""),
        amount_cents: String(amountCents),
        insurance_cents: String(insuranceCents),
        insurance_enabled: String(body.insurance_enabled || "0"),
        customerType: String(body.customerType || ""),
        companyName: String(body.companyName || ""),
        vatNumber: String(body.vatNumber || ""),
        start_date: String(start_date || ""),
        is_private_property: String(isPrivateProperty),
        transaction_fee_applied: String(isPrivateProperty),
      },
    });

    console.log("Stripe session created:", {
      id: session.id,
      url: session.url,
    });

    // Best-effort: persist a pending booking row so confirmation can work without webhooks
    try {
      const SUPA_URL =
        process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SERVICE_KEY =
        process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
      if (SUPA_URL && SERVICE_KEY && session && session.id) {
        const { createClient } = await import("@supabase/supabase-js");
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });
        const raw = String(session.id);
        const clean = raw.replace(/[^a-zA-Z0-9]/g, "");
        const confirmationNumber = `ABB-${clean.slice(-10).toUpperCase()}`;
        // Use metadata and inputs to prime the row
        interface SessionWithMetadata {
          metadata?: Record<string, string>;
        }
        const md = (session as SessionWithMetadata).metadata || {};
        // Use start_date as cycle if provided, otherwise use current date
        // Never use cycle as it might be "monthly", "quarterly", etc. (not a date)
        const cycleValue = start_date || new Date().toISOString();

        interface BookingRow {
          stripe_session_id: string;
          confirmation_number: string;
          listing_id: string | null;
          email: string | null;
          user_email?: string;
          full_name: string | null;
          phone: string | null;
          country_city: string | null;
          discount_code: string | null;
          title: string | null;
          location_text: string | null;
          amount_cents: number;
          currency: string;
          duration: string;
          cycle: string;
          start_date?: string;
          end_date?: string;
          duration_days?: number;
          total_amount_cents?: number;
          status?: string;
          created_at: string;
        }
        const row: BookingRow = {
          stripe_session_id: raw,
          confirmation_number: confirmationNumber,
          email: email ? String(email).toLowerCase() : null,
          full_name: md.full_name || body.full_name || null,
          phone: md.phone || body.phone || null,
          country_city: md.country_city || body.country_city || null,
          discount_code: md.discount_code || body.discount_code || null,
          listing_id: md.listingId || listingId || null,
          title: md.title || body.title || null,
          location_text: md.location_text || body.location_text || null,
          amount_cents: amountCents,
          currency: "EUR",
          duration: String(duration || ""),
          cycle: String(cycleValue),
          created_at: new Date().toISOString(),
        };
        await supa
          .from("checkout_bookings")
          .upsert(row, { onConflict: "stripe_session_id" });
      }
    } catch (persistErr) {
      console.warn("Failed to persist pending booking row", persistErr);
    }

    return res.json({ ok: true, url: session.url, id: session.id });
  } catch (e: unknown) {
    console.error("Checkout session error", e);
    let message = "Internal server error";
    if (e instanceof Error) {
      message = e.message;
    } else if (
      e &&
      typeof e === "object" &&
      "error" in e &&
      e.error &&
      typeof e.error === "object" &&
      "message" in e.error &&
      typeof e.error.message === "string"
    ) {
      message = e.error.message;
    } else if (
      e &&
      typeof e === "object" &&
      "message" in e &&
      typeof e.message === "string"
    ) {
      message = e.message;
    } else {
      message = String(e);
    }
    return res.status(500).json({ ok: false, error: message });
  }
};
