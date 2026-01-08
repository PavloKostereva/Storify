import { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

// Get all ghost listings with seller emails
export const handleGetGhostListings: RequestHandler = async (req, res) => {
  try {
    console.log("🔍 GET /api/admin/ghost-listings - Request received");
    console.log("Request URL:", req.url);
    console.log("Request method:", req.method);
    console.log("Request headers:", {
      "x-admin-token": !!req.headers["x-admin-token"],
      authorization: !!req.headers["authorization"],
    });

    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!ADMIN_TOKEN) {
      console.error("❌ ADMIN_TOKEN not configured");
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });
    }

    // Protect endpoint: require admin token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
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

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res
        .status(500)
        .json({ ok: false, error: "Service not configured" });
    }

    // Get all ghost listings (for email campaigns, we need ones with emails)
    const { data: ghostListingsWithEmails, error: emailsError } =
      await supabaseService
        .from("ghost_listings")
        .select("*")
        .not("seller_email", "is", null)
        .order("created_at", { ascending: false });

    // Get total count of all ghost listings (including those without emails)
    const { count: totalAllCount, error: countError } = await supabaseService
      .from("ghost_listings")
      .select("*", { count: "exact", head: true });

    const { data: allGhostListings, error: allListingsError } =
      await supabaseService
        .from("ghost_listings")
        .select("*")
        .order("created_at", { ascending: false });

    if (emailsError) {
      console.error("Error fetching ghost listings:", emailsError);
      return res
        .status(500)
        .json({ ok: false, error: "Failed to fetch ghost listings" });
    }

    if (countError) {
      console.error("Error counting ghost listings:", countError);
      // Continue anyway, just won't have total count
    }

    if (allListingsError) {
      console.error(
        "Error fetching all ghost listings for statistics:",
        allListingsError,
      );
    }

    console.log("📊 Fetched listings:", {
      allGhostListingsCount: allGhostListings?.length || 0,
      allListingsError: allListingsError?.message || null,
      hasData: !!allGhostListings,
      firstListing: allGhostListings?.[0]
        ? {
            id: allGhostListings[0].id,
            created_at: allGhostListings[0].created_at,
          }
        : null,
    });

    // Filter out listings without emails and get unique emails
    const listingsWithEmails =
      ghostListingsWithEmails?.filter((listing) => listing.seller_email) || [];

    // Get unique emails with their listings count
    const emailMap = new Map<string, number>();
    listingsWithEmails.forEach((listing) => {
      const email = listing.seller_email?.toLowerCase().trim();
      if (email) {
        emailMap.set(email, (emailMap.get(email) || 0) + 1);
      }
    });

    const uniqueEmails = Array.from(emailMap.entries()).map(
      ([email, count]) => ({
        email,
        listingsCount: count,
      }),
    );

    // Calculate additional statistics
    const now = new Date();

    // Get current UTC date components (date only, no time)
    const todayUTC = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        0,
        0,
        0,
        0,
      ),
    );

    // Calculate week and month start in UTC
    const weekStartUTC = new Date(todayUTC);
    weekStartUTC.setUTCDate(weekStartUTC.getUTCDate() - 7);

    const monthStartUTC = new Date(todayUTC);
    monthStartUTC.setUTCMonth(monthStartUTC.getUTCMonth() - 1);

    const allListings = allGhostListings || [];

    // Debug: Log date ranges and sample dates
    const sampleDates = allListings.slice(0, 5).map((l) => ({
      id: l.id,
      created_at: l.created_at,
      created_at_parsed: l.created_at
        ? new Date(l.created_at).toISOString()
        : null,
      created_date_only: l.created_at
        ? new Date(l.created_at).toISOString().split("T")[0]
        : null,
    }));

    console.log("📅 Date ranges for statistics:", {
      currentTime: now.toISOString(),
      currentDateOnly: now.toISOString().split("T")[0],
      todayStartUTC: todayUTC.toISOString(),
      todayDateOnly: todayUTC.toISOString().split("T")[0],
      weekStartUTC: weekStartUTC.toISOString(),
      weekStartDateOnly: weekStartUTC.toISOString().split("T")[0],
      monthStartUTC: monthStartUTC.toISOString(),
      monthStartDateOnly: monthStartUTC.toISOString().split("T")[0],
      totalListings: allListings.length,
      sampleDates,
    });

    // Filter with proper date comparison (treating timestamps as UTC)
    const createdToday = allListings.filter((l) => {
      if (!l.created_at) return false;
      const created = new Date(l.created_at);
      // Extract only the date part (YYYY-MM-DD) for comparison
      const createdDateUTC = new Date(
        Date.UTC(
          created.getUTCFullYear(),
          created.getUTCMonth(),
          created.getUTCDate(),
          0,
          0,
          0,
          0,
        ),
      );
      // Compare date strings (YYYY-MM-DD) or compare UTC dates
      return createdDateUTC.getTime() >= todayUTC.getTime();
    }).length;

    const createdThisWeek = allListings.filter((l) => {
      if (!l.created_at) return false;
      const created = new Date(l.created_at);
      return created.getTime() >= weekStartUTC.getTime();
    }).length;

    const createdThisMonth = allListings.filter((l) => {
      if (!l.created_at) return false;
      const created = new Date(l.created_at);
      return created.getTime() >= monthStartUTC.getTime();
    }).length;

    console.log("📊 Calculated statistics:", {
      createdToday,
      createdThisWeek,
      createdThisMonth,
      matchedToday: allListings
        .filter((l) => {
          if (!l.created_at) return false;
          const created = new Date(l.created_at);
          const createdDateUTC = new Date(
            Date.UTC(
              created.getUTCFullYear(),
              created.getUTCMonth(),
              created.getUTCDate(),
              0,
              0,
              0,
              0,
            ),
          );
          return createdDateUTC.getTime() >= todayUTC.getTime();
        })
        .map((l) => ({ id: l.id, created_at: l.created_at }))
        .slice(0, 3),
    });

    // Platform statistics
    const platformMap = new Map<string, number>();
    allListings.forEach((listing) => {
      const platform = listing.source_platform || "Unknown";
      platformMap.set(platform, (platformMap.get(platform) || 0) + 1);
    });

    const platforms = Array.from(platformMap.entries())
      .map(([platform, count]) => ({ platform, count }))
      .sort((a, b) => b.count - a.count);

    // Ensure Content-Type is set explicitly
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    return res.json({
      ok: true,
      listings: listingsWithEmails,
      uniqueEmails,
      totalAllListings: totalAllCount || 0, // Total count of all listings
      totalListings: listingsWithEmails.length, // Listings with emails (for email campaigns)
      totalUniqueEmails: uniqueEmails.length,
      statistics: {
        createdToday,
        createdThisWeek,
        createdThisMonth,
        platforms,
      },
    });
  } catch (error: unknown) {
    console.error("❌ Error in handleGetGhostListings:", error);
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : "Internal server error",
      details: error instanceof Error ? error.stack : undefined,
    });
  }
};

// Send email to all ghost listings sellers
export const handleSendGhostListingEmails: RequestHandler = async (
  req,
  res,
) => {
  try {
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!ADMIN_TOKEN) {
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
        missing: "SUPABASE_ADMIN_TOKEN",
      });
    }

    // Protect endpoint: require admin token
    const headerToken = (req.headers["x-admin-token"] as string) || "";
    let authOk = false;
    if (headerToken && headerToken === ADMIN_TOKEN) authOk = true;
    const authHeader = (req.headers["authorization"] as string) || "";
    if (!authOk && authHeader.toLowerCase().startsWith("bearer ")) {
      const t = authHeader.split(" ")[1] || "";
      if (t === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    const { subject, message } = req.body as {
      subject?: string;
      message?: string;
    };

    if (!subject || !message) {
      return res.status(400).json({
        ok: false,
        error: "Subject and message are required",
      });
    }

    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res
        .status(500)
        .json({ ok: false, error: "Service not configured" });
    }

    // Get all ghost listings with emails for personalization
    const { data: ghostListings, error: fetchError } = await supabaseService
      .from("ghost_listings")
      .select("*")
      .not("seller_email", "is", null);

    if (fetchError) {
      console.error("Error fetching ghost listings:", fetchError);
      return res
        .status(500)
        .json({ ok: false, error: "Failed to fetch ghost listings" });
    }

    if (!ghostListings || ghostListings.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "No seller emails found in ghost listings",
      });
    }

    // Function to replace placeholders in text
    interface GhostListing {
      title?: string;
      address?: string;
      id?: string;
      [key: string]: unknown;
    }
    const replacePlaceholders = (
      text: string,
      listing: GhostListing,
      baseUrl: string = "http://localhost:8080",
    ): string => {
      const claimUrl = `${baseUrl}/claim/${listing.claim_token}`;
      return text
        .replace(/{title}/g, String(listing.title || ""))
        .replace(/{location}/g, String(listing.location || ""))
        .replace(/{price}/g, String(listing.original_price || ""))
        .replace(/{size}/g, String(listing.size || ""))
        .replace(/{listing_id}/g, String(listing.id || ""))
        .replace(/{url}/g, claimUrl)
        .replace(/{description}/g, String(listing.description || ""));
    };

    const baseUrl =
      process.env.BASE_URL ||
      process.env.VITE_BASE_URL ||
      "http://localhost:8080";

    // Send emails using the email utility
    const { sendEmail } = await import("../utils/email");

    let successCount = 0;
    let failCount = 0;
    const errors: string[] = [];

    // Send personalized email for each listing (not just unique emails)
    // This ensures each listing gets its own personalized email
    const batchSize = 10;
    for (let i = 0; i < ghostListings.length; i += batchSize) {
      const batch = ghostListings.slice(i, i + batchSize);

      await Promise.allSettled(
        batch.map(async (listing) => {
          const email = listing.seller_email?.toLowerCase().trim();
          if (!email) return;

          try {
            // Replace placeholders with actual listing data
            const personalizedSubject = replacePlaceholders(
              subject,
              listing,
              baseUrl,
            );
            const personalizedMessage = replacePlaceholders(
              message,
              listing,
              baseUrl,
            );

            await sendEmail({
              to: email,
              subject: personalizedSubject,
              message: personalizedMessage,
              meta: {
                source: "ghost_listings_bulk",
                email,
                listingId: listing.id,
                claimToken: listing.claim_token,
                timestamp: new Date().toISOString(),
              },
            });
            successCount++;
          } catch (err: unknown) {
            failCount++;
            errors.push(
              `${email} (listing ${listing.id}): ${err instanceof Error ? err.message : String(err)}`,
            );
            console.error(`Failed to send email to ${email}:`, err);
          }
        }),
      );

      // Small delay between batches to avoid rate limiting
      if (i + batchSize < ghostListings.length) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    return res.json({
      ok: true,
      success: true,
      total: ghostListings.length,
      successCount,
      failCount,
      errors: errors.length > 0 ? errors : undefined,
      message: `Sent ${successCount} out of ${ghostListings.length} emails`,
    });
  } catch (error: unknown) {
    console.error("Error in handleSendGhostListingEmails:", error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
};
