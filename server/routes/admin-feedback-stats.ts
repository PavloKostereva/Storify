import type { RequestHandler } from "express";

export const handleAdminFeedbackStats: RequestHandler = async (req, res) => {
  console.log("📊 Admin feedback stats endpoint called");
  try {
    // Ensure we always return JSON
    res.setHeader("Content-Type", "application/json");

    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    if (!SUPA_URL || !SERVICE_KEY) {
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured on server",
      });
    }
    if (!ADMIN_TOKEN) {
      return res.status(500).json({
        ok: false,
        error: "Admin token not configured on server",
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
      const qToken = (req.query.token as string) || "";
      if (qToken && qToken === ADMIN_TOKEN) authOk = true;
    }
    if (!authOk) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supa = createClient(SUPA_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    // Get all feedback
    const { data: allFeedback, error: fetchError } = await supa
      .from("feedback")
      .select("*")
      .order("created_at", { ascending: false });

    if (fetchError) {
      console.error("Error fetching feedback:", fetchError);

      // If table doesn't exist, return empty stats
      if (
        fetchError.code === "42P01" ||
        fetchError.message?.includes("does not exist")
      ) {
        console.log("Feedback table does not exist yet, returning empty stats");
        return res.json({
          ok: true,
          stats: {
            totalFeedback: 0,
            withRating: 0,
            withImprovements: 0,
            withFeatures: 0,
            avgRating: 0,
            ratingDistribution: {},
            topImprovementsWords: [],
            topFeaturesWords: [],
            recentFeedback: [],
            ratingChartData: [],
            feedbackChartData: [],
            ratingChartDataMonthly: [],
            feedbackChartDataMonthly: [],
          },
        });
      }

      return res.status(500).json({
        ok: false,
        error: "Failed to fetch feedback",
        details: fetchError.message,
        code: fetchError.code,
      });
    }

    const feedback = allFeedback || [];

    // Calculate statistics
    const totalFeedback = feedback.length;
    const withRating = feedback.filter(
      (f) => f.rating !== null && f.rating !== undefined,
    );
    const withImprovements = feedback.filter(
      (f) => f.improvements && f.improvements.trim(),
    );
    const withFeatures = feedback.filter(
      (f) => f.features && f.features.trim(),
    );

    // Average rating
    const avgRating =
      withRating.length > 0
        ? withRating.reduce((sum, f) => sum + Number(f.rating), 0) /
          withRating.length
        : 0;

    // Rating distribution (1-10)
    const ratingDistribution: Record<number, number> = {};
    for (let i = 1; i <= 10; i++) {
      ratingDistribution[i] = 0;
    }
    withRating.forEach((f) => {
      const rating = Number(f.rating);
      if (rating >= 1 && rating <= 10) {
        ratingDistribution[rating] = (ratingDistribution[rating] || 0) + 1;
      }
    });

    // Rating over time (by day)
    const ratingByDay: Record<
      string,
      { count: number; sum: number; avg: number }
    > = {};
    withRating.forEach((f) => {
      const date = new Date(f.created_at).toISOString().split("T")[0];
      if (!ratingByDay[date]) {
        ratingByDay[date] = { count: 0, sum: 0, avg: 0 };
      }
      ratingByDay[date].count++;
      ratingByDay[date].sum += Number(f.rating);
      ratingByDay[date].avg = ratingByDay[date].sum / ratingByDay[date].count;
    });

    // Rating over time (by month)
    const ratingByMonth: Record<
      string,
      { count: number; sum: number; avg: number }
    > = {};
    withRating.forEach((f) => {
      const date = new Date(f.created_at);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      if (!ratingByMonth[monthKey]) {
        ratingByMonth[monthKey] = { count: 0, sum: 0, avg: 0 };
      }
      ratingByMonth[monthKey].count++;
      ratingByMonth[monthKey].sum += Number(f.rating);
      ratingByMonth[monthKey].avg =
        ratingByMonth[monthKey].sum / ratingByMonth[monthKey].count;
    });

    // Most common words in improvements (top 20)
    const improvementsWords: Record<string, number> = {};
    withImprovements.forEach((f) => {
      const words = (f.improvements || "")
        .toLowerCase()
        .replace(/[^\w\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 3);
      words.forEach((word) => {
        improvementsWords[word] = (improvementsWords[word] || 0) + 1;
      });
    });
    const topImprovementsWords = Object.entries(improvementsWords)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 20)
      .map(([word, count]) => ({ word, count }));

    // Most common words in features (top 20)
    const featuresWords: Record<string, number> = {};
    withFeatures.forEach((f) => {
      const words = (f.features || "")
        .toLowerCase()
        .replace(/[^\w\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 3);
      words.forEach((word) => {
        featuresWords[word] = (featuresWords[word] || 0) + 1;
      });
    });
    const topFeaturesWords = Object.entries(featuresWords)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 20)
      .map(([word, count]) => ({ word, count }));

    // Recent feedback (last 50)
    const recentFeedback = feedback.slice(0, 50).map((f) => ({
      id: f.id,
      user_email: f.user_email,
      rating: f.rating,
      improvements: f.improvements,
      features: f.features,
      created_at: f.created_at,
    }));

    // Feedback growth over time
    const feedbackByDay: Record<string, number> = {};
    feedback.forEach((f) => {
      const date = new Date(f.created_at).toISOString().split("T")[0];
      feedbackByDay[date] = (feedbackByDay[date] || 0) + 1;
    });

    const feedbackByMonth: Record<string, number> = {};
    feedback.forEach((f) => {
      const date = new Date(f.created_at);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      feedbackByMonth[monthKey] = (feedbackByMonth[monthKey] || 0) + 1;
    });

    // Convert to arrays for charts (last 30 days)
    const last30Days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (29 - i));
      return date.toISOString().split("T")[0];
    });

    const ratingChartData = last30Days.map((date) => ({
      date,
      average: ratingByDay[date]?.avg || 0,
      count: ratingByDay[date]?.count || 0,
    }));

    const feedbackChartData = last30Days.map((date) => ({
      date,
      count: feedbackByDay[date] || 0,
    }));

    // Last 12 months for monthly chart
    const last12Months = Array.from({ length: 12 }, (_, i) => {
      const date = new Date();
      date.setMonth(date.getMonth() - (11 - i));
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    });

    const ratingChartDataMonthly = last12Months.map((month) => ({
      month,
      average: ratingByMonth[month]?.avg || 0,
      count: ratingByMonth[month]?.count || 0,
    }));

    const feedbackChartDataMonthly = last12Months.map((month) => ({
      month,
      count: feedbackByMonth[month] || 0,
    }));

    return res.json({
      ok: true,
      stats: {
        totalFeedback,
        withRating: withRating.length,
        withImprovements: withImprovements.length,
        withFeatures: withFeatures.length,
        avgRating: Math.round(avgRating * 10) / 10,
        ratingDistribution,
        topImprovementsWords,
        topFeaturesWords,
        recentFeedback,
        ratingChartData,
        feedbackChartData,
        ratingChartDataMonthly,
        feedbackChartDataMonthly,
      },
    });
  } catch (e: unknown) {
    console.error("Admin feedback stats error:", e);

    // Ensure we always return JSON, not HTML
    if (!res.headersSent) {
      return res.status(500).json({
        ok: false,
        error: e instanceof Error ? e.message : "Unhandled error",
        details: String(e),
      });
    }
  }
};
