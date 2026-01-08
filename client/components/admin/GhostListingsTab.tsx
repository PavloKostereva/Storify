import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useQuery, useMutation } from "@tanstack/react-query";
import { createAdminApi } from "@/lib/api";
import type { AxiosError } from "axios";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

import { Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface GhostListingsTabProps {
  token: string;
}

interface GhostListing {
  id: number;
  claim_token: string;
  title: string;
  seller_email: string;
  location: string;
  original_price?: string;
  size?: string;
  status: string;
  created_at: string;
  original_image_url?: string;
  description?: string;
}

interface GhostListingsData {
  listings: GhostListing[];
  uniqueEmails: { email: string; listingsCount: number }[];
  totalAllListings: number; // Total count of all listings (including without emails)
  totalListings: number; // Listings with emails (for email campaigns)
  totalUniqueEmails: number;
  statistics?: {
    createdToday: number;
    createdThisWeek: number;
    createdThisMonth: number;
    platforms: { platform: string; count: number }[];
  };
}

export default function GhostListingsTab({ token }: GhostListingsTabProps) {
  const [loading, setLoading] = useState(true);
  const [_sending, setSending] = useState(false);
  const [data, setData] = useState<GhostListingsData | null>(null);
  const [subject, _setSubject] = useState("");
  const [message, _setMessage] = useState("");
  const [_sendResult, setSendResult] = useState<{
    success: boolean;
    successCount?: number;
    failCount?: number;
    total?: number;
    errors?: string[];
  } | null>(null);

  // Create admin API instance
  const adminApi = React.useMemo(() => createAdminApi(token), [token]);

  // Fetch ghost listings with React Query
  const {
    data: ghostListingsData,
    isLoading: queryLoading,
    error: queryError,
    refetch: refetchGhostListings,
  } = useQuery<GhostListingsData, AxiosError>({
    queryKey: ["admin", "ghost-listings", token],
    queryFn: async () => {
      const response = await adminApi.get("/admin/ghost-listings");
      return response.data;
    },
    enabled: !!token,
  });

  useEffect(() => {
    if (queryError) {
      console.error("Error fetching ghost listings:", queryError);
      const errorMessage =
        queryError instanceof Error
          ? queryError.message
          : "Failed to fetch ghost listings";
      toast.error(errorMessage);
    }
  }, [queryError]);

  useEffect(() => {
    if (ghostListingsData) {
      setData(ghostListingsData);
    }
  }, [ghostListingsData]);

  useEffect(() => {
    setLoading(queryLoading);
  }, [queryLoading]);

  const fetchGhostListings = React.useCallback(async () => {
    await refetchGhostListings();
  }, [refetchGhostListings]);

  useEffect(() => {
    fetchGhostListings();
  }, [token, fetchGhostListings]);

  const _handleSendEmails = async () => {
    if (!subject.trim() || !message.trim()) {
      toast.error("Please fill in both subject and message");
      return;
    }

    if (!data || data.totalListings === 0) {
      toast.error("No listings with emails to send to");
      return;
    }

    const confirm = window.confirm(
      `Are you sure you want to send ${data.totalListings} personalized emails (one for each listing)?`,
    );

    if (!confirm) {
      return;
    }

    try {
      setSending(true);
      setSendResult(null);

      // Use admin API for sending emails
      const response = await adminApi.post(
        "/admin/ghost-listings/send-emails",
        {
          subject: subject.trim(),
          message: message.trim(),
        },
      );

      const result = response.data;

      if (result.ok && result.success) {
        setSendResult({
          success: true,
          successCount: result.successCount,
          failCount: result.failCount,
          total: result.total,
          errors: result.errors,
        });
        toast.success(
          `Successfully sent ${result.successCount} out of ${result.total} emails`,
        );
      } else {
        throw new Error(result.error || "Failed to send emails");
      }
    } catch (error: unknown) {
      console.error("Error sending emails:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Failed to send emails";
      toast.error(errorMessage);
      setSendResult({
        success: false,
      });
    } finally {
      setSending(false);
    }
  };

  // Calculate statistics
  const stats = data
    ? {
        total: data.totalAllListings, // Show total count of all listings
        totalWithEmails: data.totalListings, // Count of listings with emails
        uniqueEmails: data.totalUniqueEmails,
        pending: data.listings.filter((l) => l.status === "pending_claim")
          .length,
        claimed: data.listings.filter((l) => l.status === "claimed").length,
        expired: data.listings.filter((l) => l.status === "expired").length,
        withEmails: data.listings.filter((l) => l.seller_email).length,
        createdToday: data.statistics?.createdToday || 0,
        createdThisWeek: data.statistics?.createdThisWeek || 0,
        createdThisMonth: data.statistics?.createdThisMonth || 0,
        platforms: data.statistics?.platforms || [],
      }
    : null;

  if (loading) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
        <p>Loading ghost listings...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            Ghost Listings Email Campaign
          </h2>
          <p className="text-sm text-muted-foreground">
            Send personalized emails to all sellers from ghost listings
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={fetchGhostListings}
          disabled={loading}
          className="w-full sm:w-auto"
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Statistics */}
      {stats && (
        <div className="space-y-4">
          {/* Main Statistics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">
                  Total Listings
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.total}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  {stats.totalWithEmails} with emails
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">
                  Unique Emails
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.uniqueEmails}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  Recipients
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Pending</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.pending}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  Awaiting claim
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Status</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>Claimed:</span>
                    <Badge variant="default">{stats.claimed}</Badge>
                  </div>
                  <div className="flex justify-between">
                    <span>Expired:</span>
                    <Badge variant="secondary">{stats.expired}</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Additional Statistics - Time Periods */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">
                  Created Today
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.createdToday}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  New listings today
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">This Week</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.createdThisWeek}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  Last 7 days
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">
                  This Month
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats.createdThisMonth}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  Last 30 days
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Platforms Statistics */}
          {stats.platforms && stats.platforms.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">
                  By Source Platform
                </CardTitle>
                <CardDescription className="text-xs">
                  Distribution of listings by source platform
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {stats.platforms.slice(0, 5).map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-2 border rounded text-sm"
                    >
                      <span className="font-medium capitalize">
                        {item.platform || "Unknown"}
                      </span>
                      <Badge variant="outline">{item.count}</Badge>
                    </div>
                  ))}
                  {stats.platforms.length > 5 && (
                    <div className="text-xs text-muted-foreground text-center pt-1">
                      + {stats.platforms.length - 5} more platforms
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Email Form */}
      <Card></Card>

      {/* Preview unique emails */}
      {data && data.uniqueEmails.length > 0 && <Card></Card>}
    </div>
  );
}
