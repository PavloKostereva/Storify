import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Bar, BarChart, Line, LineChart, XAxis, YAxis, Cell } from "recharts";
import { toast } from "sonner";
import { Loader2, Star, TrendingUp, MessageSquare, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { createAdminApi } from "@/lib/api";
import type { AxiosError } from "axios";

interface FeedbackTabProps {
  token: string;
}

interface FeedbackStats {
  totalFeedback: number;
  withRating: number;
  withImprovements: number;
  withFeatures: number;
  avgRating: number;
  ratingDistribution: Record<number, number>;
  topImprovementsWords: Array<{ word: string; count: number }>;
  topFeaturesWords: Array<{ word: string; count: number }>;
  recentFeedback: Array<{
    id: number;
    user_email: string;
    rating: number | null;
    improvements: string | null;
    features: string | null;
    created_at: string;
  }>;
  ratingChartData: Array<{ date: string; average: number; count: number }>;
  feedbackChartData: Array<{ date: string; count: number }>;
  ratingChartDataMonthly: Array<{
    month: string;
    average: number;
    count: number;
  }>;
  feedbackChartDataMonthly: Array<{ month: string; count: number }>;
}

export default function FeedbackTab({ token }: FeedbackTabProps) {
  const [timeRange, setTimeRange] = useState<"days" | "months">("days");

  // Create admin API instance
  const adminApi = React.useMemo(() => createAdminApi(token), [token]);

  // Fetch feedback stats with React Query
  const {
    data: statsData,
    isLoading: loading,
    error: queryError,
    refetch: refetchStats,
  } = useQuery<{ ok: boolean; stats: FeedbackStats }, AxiosError>({
    queryKey: ["admin", "feedback-stats", token],
    queryFn: async () => {
      const response = await adminApi.get("/admin/feedback-stats");
      return response.data;
    },
    enabled: !!token,
  });

  const stats = statsData?.stats || null;

  useEffect(() => {
    if (queryError) {
      console.error("Error loading feedback stats:", queryError);
      toast.error("Failed to load feedback statistics");
    }
  }, [queryError]);

  const loadStats = React.useCallback(async () => {
    await refetchStats();
  }, [refetchStats]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        No feedback data available
      </div>
    );
  }

  const ratingChartConfig = {
    average: {
      label: "Average Rating",
      color: "hsl(var(--chart-1))",
    },
  };

  const feedbackChartConfig = {
    count: {
      label: "Feedback Count",
      color: "hsl(var(--chart-2))",
    },
  };

  const ratingDistributionData = Object.entries(stats.ratingDistribution).map(
    ([rating, count]) => ({
      rating: Number(rating),
      count,
    }),
  );

  const getRatingColor = (rating: number) => {
    if (rating >= 8) return "hsl(142, 76%, 36%)"; // green
    if (rating >= 6) return "hsl(38, 92%, 50%)"; // yellow
    if (rating >= 4) return "hsl(25, 95%, 53%)"; // orange
    return "hsl(0, 84%, 60%)"; // red
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <h2 className="text-base sm:text-lg font-semibold">
          Feedback Statistics
        </h2>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            variant={timeRange === "days" ? "default" : "outline"}
            size="sm"
            onClick={() => setTimeRange("days")}
            className="text-xs sm:text-sm flex-1 sm:flex-initial"
          >
            Last 30 Days
          </Button>
          <Button
            variant={timeRange === "months" ? "default" : "outline"}
            size="sm"
            onClick={() => setTimeRange("months")}
            className="text-xs sm:text-sm flex-1 sm:flex-initial"
          >
            Last 12 Months
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={loadStats}
            className="text-xs sm:text-sm flex-1 sm:flex-initial"
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Feedback
            </CardTitle>
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalFeedback}</div>
            <p className="text-xs text-muted-foreground">
              {stats.withRating} with ratings
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Average Rating
            </CardTitle>
            <Star className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.avgRating.toFixed(1)}
            </div>
            <p className="text-xs text-muted-foreground">out of 10</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Improvements</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.withImprovements}</div>
            <p className="text-xs text-muted-foreground">
              {stats.totalFeedback > 0
                ? Math.round(
                    (stats.withImprovements / stats.totalFeedback) * 100,
                  )
                : 0}
              % of total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Feature Requests
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.withFeatures}</div>
            <p className="text-xs text-muted-foreground">
              {stats.totalFeedback > 0
                ? Math.round((stats.withFeatures / stats.totalFeedback) * 100)
                : 0}
              % of total
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Rating Over Time */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              Average Rating Over Time
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={ratingChartConfig}>
              <LineChart
                data={
                  timeRange === "days"
                    ? stats.ratingChartData
                    : stats.ratingChartDataMonthly
                }
              >
                <XAxis
                  dataKey={timeRange === "days" ? "date" : "month"}
                  tickFormatter={(value) => {
                    if (timeRange === "days") {
                      return new Date(value).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      });
                    }
                    return value;
                  }}
                />
                <YAxis domain={[0, 10]} />
                <ChartTooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="rounded-lg border bg-background p-2 shadow-sm">
                          <div className="grid gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">
                                Average
                              </span>
                              <span className="font-medium">
                                {typeof payload[0].value === "number"
                                  ? payload[0].value.toFixed(1)
                                  : payload[0].value}
                                /10
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">
                                Count
                              </span>
                              <span className="font-medium">
                                {payload[0].payload?.count || 0}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="average"
                  stroke="hsl(var(--chart-1))"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {/* Feedback Count Over Time */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              Feedback Count Over Time
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={feedbackChartConfig}>
              <BarChart
                data={
                  timeRange === "days"
                    ? stats.feedbackChartData
                    : stats.feedbackChartDataMonthly
                }
              >
                <XAxis
                  dataKey={timeRange === "days" ? "date" : "month"}
                  tickFormatter={(value) => {
                    if (timeRange === "days") {
                      return new Date(value).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      });
                    }
                    return value;
                  }}
                />
                <YAxis />
                <ChartTooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="rounded-lg border bg-background p-2 shadow-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">Count</span>
                            <span className="font-medium">
                              {payload[0].value}
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="count" fill="hsl(var(--chart-2))" />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {/* Rating Distribution */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              Rating Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={feedbackChartConfig}>
              <BarChart data={ratingDistributionData}>
                <XAxis dataKey="rating" />
                <YAxis />
                <ChartTooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="rounded-lg border bg-background p-2 shadow-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">
                              Rating {payload[0].payload.rating}/10
                            </span>
                            <span className="font-medium">
                              {payload[0].value} feedback
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="count">
                  {ratingDistributionData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={getRatingColor(entry.rating)}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* Top Words */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              Top Words in Improvements
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.topImprovementsWords.length > 0 ? (
                stats.topImprovementsWords.map((item, index) => (
                  <div
                    key={item.word}
                    className="flex items-center justify-between p-2 sm:p-3 rounded-md bg-muted/50"
                  >
                    <span className="text-xs sm:text-sm truncate pr-2">
                      {index + 1}. {item.word}
                    </span>
                    <span className="text-xs sm:text-sm font-medium flex-shrink-0">
                      {item.count}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs sm:text-sm text-muted-foreground">
                  No data available
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              Top Words in Feature Requests
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.topFeaturesWords.length > 0 ? (
                stats.topFeaturesWords.map((item, index) => (
                  <div
                    key={item.word}
                    className="flex items-center justify-between p-2 sm:p-3 rounded-md bg-muted/50"
                  >
                    <span className="text-xs sm:text-sm truncate pr-2">
                      {index + 1}. {item.word}
                    </span>
                    <span className="text-xs sm:text-sm font-medium flex-shrink-0">
                      {item.count}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs sm:text-sm text-muted-foreground">
                  No data available
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Feedback */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">
            Recent Feedback
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {stats.recentFeedback.length > 0 ? (
              stats.recentFeedback.map((feedback) => (
                <div
                  key={feedback.id}
                  className="p-3 sm:p-4 rounded-lg border bg-card space-y-2"
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-start justify-between gap-3 sm:gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-2">
                        <span className="text-xs sm:text-sm font-medium truncate">
                          {feedback.user_email}
                        </span>
                        {feedback.rating && (
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Star className="h-3 w-3 sm:h-4 sm:w-4 fill-yellow-400 text-yellow-400" />
                            <span className="text-xs sm:text-sm font-medium">
                              {feedback.rating}/10
                            </span>
                          </div>
                        )}
                      </div>
                      {feedback.improvements && (
                        <div className="mb-2">
                          <p className="text-xs text-muted-foreground mb-1">
                            Improvements:
                          </p>
                          <p className="text-xs sm:text-sm break-words">
                            {feedback.improvements}
                          </p>
                        </div>
                      )}
                      {feedback.features && (
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">
                            Feature Request:
                          </p>
                          <p className="text-xs sm:text-sm break-words">
                            {feedback.features}
                          </p>
                        </div>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap flex-shrink-0">
                      {new Date(feedback.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                No recent feedback
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
