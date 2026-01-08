import type { RequestHandler } from "express";

interface RequestBody {
  session_id?: string;
  [key: string]: unknown;
}

interface StripeCheckoutSession {
  id?: string;
  amount_total?: number | null;
  amount_subtotal?: number | null;
  currency?: string;
  customer_details?: {
    email?: string | null;
  } | null;
  customer_email?: string | null;
  metadata?: {
    title?: string;
    location_text?: string;
    listingId?: string;
    duration?: string | number;
    cycle?: string;
    [key: string]: unknown;
  } | null;
  status?: string | null;
  created?: number | null;
}

interface StripeInstance {
  checkout: {
    sessions: {
      retrieve: (sessionId: string) => Promise<StripeCheckoutSession>;
    };
  };
}

type StripeConstructor = new (
  secretKey: string,
  options?: { apiVersion: string },
) => StripeInstance;

interface CheckoutBookingRow {
  stripe_session_id?: string;
  confirmation_number?: string;
  email?: string | null;
  currency?: string;
  amount_cents?: number | null;
  listing_id?: string;
  title?: string;
  location_text?: string;
  duration?: number | null;
  cycle?: string | null;
  created_at?: string | null;
}

interface SupabaseResponse<T> {
  data: T | null;
  error?: { message: string } | null;
}

interface ListingRow {
  id?: string;
  title?: string;
  subtitle?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export const handleBookingDetails: RequestHandler = async (req, res) => {
  try {
    const sessionId =
      (req.query.session_id as string) ||
      (req.body && (req.body as RequestBody).session_id);
    if (!sessionId)
      return res.status(400).json({ error: "Missing session_id" });
    if (!process.env.STRIPE_SECRET)
      return res.status(500).json({ error: "Missing STRIPE_SECRET on server" });

    const StripeModule = await import("stripe");
    const StripeConstructorTyped = (StripeModule.default ||
      StripeModule) as StripeConstructor;
    const stripe = new StripeConstructorTyped(
      process.env.STRIPE_SECRET as string,
      {
        apiVersion: "2022-11-15",
      },
    );

    let session: StripeCheckoutSession | null = null;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch (err) {
      // Fallback: if Stripe lookup fails (e.g., session belongs to a different account),
      // try to read persisted booking details from Supabase checkout_bookings.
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
          const r = await supa
            .from("checkout_bookings")
            .select("*")
            .eq("stripe_session_id", sessionId)
            .limit(1)
            .maybeSingle();
          const response = r as SupabaseResponse<CheckoutBookingRow>;
          const row: CheckoutBookingRow | null = response.data || null;
          if (row) {
            const raw = String(row.stripe_session_id || sessionId || "");
            const clean = raw.replace(/[^a-zA-Z0-9]/g, "");
            const confirmationNumber = String(
              row.confirmation_number ||
                `ABB-${clean.slice(-10).toUpperCase()}`,
            );
            return res.json({
              ok: true,
              session_id: raw,
              status: "paid",
              confirmationNumber,
              email: row.email || null,
              currency: row.currency || "usd",
              amountTotal: row.amount_cents ?? null,
              listingId: row.listing_id || "",
              title: row.title || "",
              locationText: row.location_text || "",
              duration: row.duration ? Number(row.duration) : null,
              cycle: row.cycle || null,
              created: row.created_at || null,
            });
          }
        }
      } catch (fallbackErr) {
        console.error("Supabase fallback failed", fallbackErr);
      }
      throw err;
    }

    const amountTotal = session.amount_total ?? session.amount_subtotal ?? null;
    const currency = session.currency ?? "usd";
    const email =
      session.customer_details?.email || session.customer_email || null;

    const md = session.metadata || {};
    let title = String(md.title || "");
    let locationText = String(md.location_text || "");
    const listingId = String(md.listingId || "");
    const duration = Number(md.duration || 0) || null;
    let cycle = String(md.cycle || "");

    // If Supabase is configured, try to fetch authoritative listing details
    try {
      const SUPA_URL =
        process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SERVICE_KEY =
        process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
      if (SUPA_URL && SERVICE_KEY && listingId) {
        const { createClient } = await import("@supabase/supabase-js");
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });
        let rows: ListingRow | null = null;
        let error: { message: string } | null = null;
        try {
          const r1 = await supa
            .from("listings")
            .select("id,title,subtitle,address,latitude,longitude")
            .eq("id", listingId)
            .is("deleted_at", null)
            .limit(1)
            .maybeSingle();
          const r1Response = r1 as SupabaseResponse<ListingRow>;
          rows = r1Response.data;
          error = r1Response.error || null;
          if (error && /deleted_at/.test(String(error.message || ""))) {
            const r2 = await supa
              .from("listings")
              .select("id,title,subtitle,address,latitude,longitude")
              .eq("id", listingId)
              .limit(1)
              .maybeSingle();
            const r2Response = r2 as SupabaseResponse<ListingRow>;
            rows = r2Response.data;
            error = r2Response.error || null;
          }
        } catch (e) {
          error = e;
        }
        if (!error && rows) {
          // Prefer stored title/address when available
          if (!title && rows.title) title = String(rows.title);
          if (!locationText)
            locationText = String(rows.address || rows.subtitle || "");
        }
      }
    } catch (e) {
      console.error("Failed to fetch listing from Supabase", e);
    }

    const raw = String(session.id || "");
    const clean = raw.replace(/[^a-zA-Z0-9]/g, "");
    const confirmationNumber = `ABB-${clean.slice(-10).toUpperCase()}`;

    // Default billing cycle to the session creation date if nothing was provided
    if (!cycle) {
      try {
        const created = session.created;
        if (created) cycle = new Date(created * 1000).toISOString();
      } catch {}
    }

    return res.json({
      ok: true,
      session_id: raw,
      status: session.status || null,
      confirmationNumber,
      email,
      currency,
      amountTotal,
      listingId,
      title,
      locationText,
      duration,
      cycle,
      created: session.created
        ? new Date(session.created * 1000).toISOString()
        : null,
    });
  } catch (e: unknown) {
    console.error("Booking details error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
