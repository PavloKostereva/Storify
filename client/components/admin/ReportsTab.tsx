import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import {
  Loader2,
  AlertTriangle,
  RefreshCw,
  Eye,
  CheckCircle2,
  MessageCircle,
  Trash2,
  Info,
} from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { createAdminApi } from "@/lib/api";
import type { AxiosError } from "axios";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import ListingDetailsDialog from "./ListingDetailsDialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface ReportsTabProps {
  token: string;
  onContactUser?: (email: string) => void;
}

interface ListingReport {
  id: number;
  listing_id: string;
  reason: string;
  details: string | null;
  user_email: string | null;
  user_id: string | null;
  created_at: string;
  listing_title?: string;
  listing_address?: string;
  reviewed?: boolean;
  reviewed_at?: string;
}

interface ReportsResponse {
  ok: boolean;
  reports: ListingReport[];
  count: number;
}

export default function ReportsTab({ token, onContactUser }: ReportsTabProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [reasonFilter, setReasonFilter] = useState<string>("all");
  const [reportDetailsOpen, setReportDetailsOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<ListingReport | null>(
    null,
  );
  const [listingDetailsOpen, setListingDetailsOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<any>(null);
  const [loadingListing, setLoadingListing] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [listingToDelete, setListingToDelete] = useState<{
    id: string;
    title?: string;
    address?: string;
  } | null>(null);

  // Create admin API instance
  const adminApi = React.useMemo(() => createAdminApi(token), [token]);

  // Fetch all reports (both reviewed and pending)
  const {
    data: reportsData,
    isLoading: loading,
    error: queryError,
    refetch: refetchReports,
  } = useQuery<ReportsResponse, AxiosError>({
    queryKey: ["admin", "reports", token],
    queryFn: async () => {
      const response = await adminApi.get("/admin/reports");
      return response.data;
    },
    enabled: !!token,
    refetchInterval: 30000, // Refetch every 30 seconds
  });

  const allReports = reportsData?.reports || [];
  const totalCount = reportsData?.count || 0;

  // Separate reports into reviewed and pending
  const pendingReports = React.useMemo(
    () => allReports.filter((r) => !r.reviewed),
    [allReports],
  );
  const reviewedReports = React.useMemo(
    () => allReports.filter((r) => r.reviewed),
    [allReports],
  );

  useEffect(() => {
    if (queryError) {
      console.error("Error loading reports:", queryError);
      toast.error("Failed to load reports");
    }
  }, [queryError]);

  const loadReports = React.useCallback(async () => {
    await refetchReports();
  }, [refetchReports]);

  // Mark as reviewed mutation
  const markReviewedMutation = useMutation({
    mutationFn: async (reportId: number) => {
      const response = await adminApi.patch(`/admin/reports/${reportId}`, {
        reviewed: true,
      });
      return response.data;
    },
    onSuccess: () => {
      toast.success("Report marked as reviewed");
      refetchReports();
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        (error.response?.data as { error?: string })?.error ||
        "Failed to update report";
      toast.error(errorMessage);
    },
  });

  // Delete listing mutation
  const deleteListingMutation = useMutation({
    mutationFn: async (listingId: string) => {
      const response = await adminApi.delete(`/admin/listings/${listingId}`);
      return response.data;
    },
    onSuccess: () => {
      toast.success("Listing deleted successfully");
      setDeleteDialogOpen(false);
      setListingToDelete(null);
      refetchReports();
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        (error.response?.data as { error?: string })?.error ||
        "Failed to delete listing";
      toast.error(errorMessage);
    },
  });

  const handleViewReportDetails = (report: ListingReport) => {
    setSelectedReport(report);
    setReportDetailsOpen(true);
  };

  const handleViewListing = async (report: ListingReport) => {
    setLoadingListing(true);
    setListingDetailsOpen(true);
    try {
      // Fetch full listing details using fetchApi (same as ListingDetailsDialog)
      const { fetchApi } = await import("@/hooks/useAdminData");
      const response = await fetchApi(
        `/api/listings/${encodeURIComponent(report.listing_id)}`,
        {
          headers: {
            "x-admin-token": token,
            Authorization: `Bearer ${token}`,
          },
        },
      );
      const data = await response.json().catch(() => ({ ok: false }));
      if (data.ok && data.listing) {
        setSelectedListing(data.listing);
      } else {
        // Fallback: create minimal listing object from report data
        setSelectedListing({
          id: report.listing_id,
          title: report.listing_title,
          address: report.listing_address,
        });
      }
    } catch (error) {
      console.error("Failed to load listing:", error);
      // Fallback: create minimal listing object from report data
      setSelectedListing({
        id: report.listing_id,
        title: report.listing_title,
        address: report.listing_address,
      });
      toast.error("Failed to load listing details");
    } finally {
      setLoadingListing(false);
    }
  };

  const handleContactUserClick = (report: ListingReport) => {
    if (report.user_email && onContactUser) {
      onContactUser(report.user_email);
    } else {
      toast.error("User email not available");
    }
  };

  const handleDeleteListing = (report: ListingReport) => {
    setListingToDelete({
      id: report.listing_id,
      title: report.listing_title,
      address: report.listing_address,
    });
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (listingToDelete) {
      deleteListingMutation.mutate(listingToDelete.id);
    }
  };

  const cancelDelete = () => {
    setDeleteDialogOpen(false);
    setListingToDelete(null);
  };

  const handleMarkReviewed = (report: ListingReport) => {
    markReviewedMutation.mutate(report.id);
  };

  // Filter and sort reports
  const filterAndSortReports = React.useCallback(
    (reports: ListingReport[]) => {
      let filtered = reports;

      // Filter by search term
      if (searchTerm) {
        const searchLower = searchTerm.toLowerCase();
        filtered = filtered.filter(
          (report) =>
            report.listing_id.toLowerCase().includes(searchLower) ||
            report.reason.toLowerCase().includes(searchLower) ||
            (report.details?.toLowerCase().includes(searchLower) ?? false) ||
            (report.user_email?.toLowerCase().includes(searchLower) ?? false) ||
            (report.listing_title?.toLowerCase().includes(searchLower) ??
              false) ||
            (report.listing_address?.toLowerCase().includes(searchLower) ??
              false),
        );
      }

      // Filter by reason
      if (reasonFilter !== "all") {
        filtered = filtered.filter((report) => report.reason === reasonFilter);
      }

      // Sort by date (newest first)
      filtered = [...filtered].sort((a, b) => {
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });

      return filtered;
    },
    [searchTerm, reasonFilter],
  );

  const filteredPendingReports = filterAndSortReports(pendingReports);
  const filteredReviewedReports = filterAndSortReports(reviewedReports);

  // Get unique reasons for filter
  const uniqueReasons = React.useMemo(() => {
    const reasons = new Set(allReports.map((r) => r.reason));
    return Array.from(reasons).sort();
  }, [allReports]);

  const renderReportCard = (report: ListingReport) => (
    <div
      key={report.id}
      className="p-3 sm:p-4 rounded-lg border bg-card space-y-2"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <Badge variant="destructive" className="text-xs">
              <AlertTriangle className="h-3 w-3 mr-1" />
              {report.reason}
            </Badge>
            {report.listing_title && (
              <span className="text-xs sm:text-sm font-medium truncate">
                {report.listing_title}
              </span>
            )}
          </div>
          <div className="text-xs sm:text-sm text-muted-foreground space-y-1">
            <div>
              <span className="font-medium">Listing ID:</span>{" "}
              {report.listing_id}
            </div>
            {report.listing_address && (
              <div>
                <span className="font-medium">Address:</span>{" "}
                {report.listing_address}
              </div>
            )}
            {report.user_email && (
              <div>
                <span className="font-medium">Reported by:</span>{" "}
                {report.user_email}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="text-xs text-muted-foreground whitespace-nowrap">
            {new Date(report.created_at).toLocaleString()}
          </div>
          {report.reviewed && (
            <Badge variant="outline" className="text-xs">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Reviewed
            </Badge>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleViewReportDetails(report)}
              className="text-xs"
              title="View report details"
            >
              <Info className="h-3 w-3 mr-1" />
              Details
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleViewListing(report)}
              className="text-xs"
              title="View listing"
            >
              <Eye className="h-3 w-3 mr-1" />
              Listing
            </Button>
            {report.user_email && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleContactUserClick(report)}
                className="text-xs"
                title="Contact user"
              >
                <MessageCircle className="h-3 w-3 mr-1" />
                Chat
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              onClick={() => handleDeleteListing(report)}
              className="text-xs"
              title="Delete listing"
              disabled={deleteListingMutation.isPending}
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Delete
            </Button>
            {!report.reviewed && (
              <Button
                variant="default"
                size="sm"
                onClick={() => handleMarkReviewed(report)}
                className="text-xs"
                disabled={markReviewedMutation.isPending}
                title="Mark as reviewed"
              >
                <CheckCircle2 className="h-3 w-3 mr-1" />
                Reviewed
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold">Reports</h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {totalCount} total report{totalCount !== 1 ? "s" : ""} (
            {pendingReports.length} pending, {reviewedReports.length} reviewed)
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadReports}
          className="text-xs sm:text-sm"
        >
          <RefreshCw className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          placeholder="Search reports..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="flex-1 text-xs sm:text-sm"
        />
        <Select value={reasonFilter} onValueChange={setReasonFilter}>
          <SelectTrigger className="w-full sm:w-[200px] text-xs sm:text-sm">
            <SelectValue placeholder="Filter by reason" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Reasons</SelectItem>
            {uniqueReasons.map((reason) => (
              <SelectItem key={reason} value={reason}>
                {reason}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Pending Reports Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">
            Pending Reports ({filteredPendingReports.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {filteredPendingReports.length > 0 ? (
              filteredPendingReports.map(renderReportCard)
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                {searchTerm || reasonFilter !== "all"
                  ? "No pending reports match your filters"
                  : "No pending reports"}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Reviewed Reports Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">
            Reviewed Reports ({filteredReviewedReports.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {filteredReviewedReports.length > 0 ? (
              filteredReviewedReports.map(renderReportCard)
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                {searchTerm || reasonFilter !== "all"
                  ? "No reviewed reports match your filters"
                  : "No reviewed reports"}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Report Details Dialog */}
      <Dialog open={reportDetailsOpen} onOpenChange={setReportDetailsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Report Details</DialogTitle>
            <DialogDescription>
              Detailed information about this report
            </DialogDescription>
          </DialogHeader>
          {selectedReport && (
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold mb-2">Reason</h3>
                <Badge variant="destructive">{selectedReport.reason}</Badge>
              </div>
              {selectedReport.details && (
                <div>
                  <h3 className="font-semibold mb-2">Description</h3>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                    {selectedReport.details}
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="font-medium">Listing ID:</span>
                  <p className="text-muted-foreground font-mono text-xs break-all">
                    {selectedReport.listing_id}
                  </p>
                </div>
                {selectedReport.listing_title && (
                  <div>
                    <span className="font-medium">Listing Title:</span>
                    <p className="text-muted-foreground">
                      {selectedReport.listing_title}
                    </p>
                  </div>
                )}
                {selectedReport.listing_address && (
                  <div>
                    <span className="font-medium">Address:</span>
                    <p className="text-muted-foreground">
                      {selectedReport.listing_address}
                    </p>
                  </div>
                )}
                {selectedReport.user_email && (
                  <div>
                    <span className="font-medium">Reported by:</span>
                    <p className="text-muted-foreground">
                      {selectedReport.user_email}
                    </p>
                  </div>
                )}
                <div>
                  <span className="font-medium">Reported at:</span>
                  <p className="text-muted-foreground">
                    {new Date(selectedReport.created_at).toLocaleString()}
                  </p>
                </div>
                {selectedReport.reviewed && selectedReport.reviewed_at && (
                  <div>
                    <span className="font-medium">Reviewed at:</span>
                    <p className="text-muted-foreground">
                      {new Date(selectedReport.reviewed_at).toLocaleString()}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Listing Details Dialog */}
      {selectedListing && (
        <ListingDetailsDialog
          listing={selectedListing}
          open={listingDetailsOpen}
          onOpenChange={(open) => {
            setListingDetailsOpen(open);
            if (!open) {
              setSelectedListing(null);
            }
          }}
          token={token}
          onContactOwner={onContactUser}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={cancelDelete}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Confirm Deletion
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3 pt-2">
              <p>
                Are you sure you want to permanently delete this listing? This
                action cannot be undone.
              </p>
              {listingToDelete && (
                <div className="rounded-md border bg-muted p-3 space-y-1 text-sm">
                  {listingToDelete.title && (
                    <div>
                      <span className="font-medium">Title:</span>{" "}
                      {listingToDelete.title}
                    </div>
                  )}
                  {listingToDelete.address && (
                    <div>
                      <span className="font-medium">Address:</span>{" "}
                      {listingToDelete.address}
                    </div>
                  )}
                  <div>
                    <span className="font-medium">Listing ID:</span>{" "}
                    <span className="font-mono text-xs">
                      {listingToDelete.id}
                    </span>
                  </div>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelDelete}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteListingMutation.isPending}
            >
              {deleteListingMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Listing
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
