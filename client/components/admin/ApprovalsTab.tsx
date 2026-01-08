import * as React from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/currency";
import { fetchApi } from "@/hooks/useAdminData";
import AdminFilters from "./AdminFilters";
import SecureImage from "@/components/ui/SecureImage";
import RejectWithNote from "./RejectWithNote";
import ListingDetailsDialog from "./ListingDetailsDialog";
import { Eye } from "lucide-react";

interface ListingItem {
  id: string;
  status?: string;
  was_approved_before?: boolean;
  [key: string]: unknown;
}

interface ApprovalsTabProps {
  token: string;
  data: ListingItem[] | null;
  count: number | null;
  serverOk: boolean;
  onLoad: () => void;
  // Filter props
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  sortBy: "title" | "price" | "sqm" | "created_at";
  setSortBy: (value: "title" | "price" | "sqm" | "created_at") => void;
  sortOrder: "asc" | "desc";
  setSortOrder: (value: "asc" | "desc") => void;
  priceRange: { min: string; max: string };
  setPriceRange: (value: { min: string; max: string }) => void;
  sqmRange: { min: string; max: string };
  setSqmRange: (value: { min: string; max: string }) => void;
  categoryFilter: string;
  setCategoryFilter: (value: string) => void;
  filteredAndSortedData: ListingItem[];
}

export default function ApprovalsTab({
  token,
  data,
  count: _count,
  serverOk,
  onLoad,
  searchTerm,
  setSearchTerm,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
  priceRange,
  setPriceRange,
  sqmRange,
  setSqmRange,
  categoryFilter,
  setCategoryFilter,
  filteredAndSortedData,
}: ApprovalsTabProps) {
  const handleApprove = async (id: string, _listing: ListingItem) => {
    // Regular listing approval (ghost claims are now in listings table)
    const resp = await fetchApi(
      `/api/admin/listings/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": token,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: "approved",
        }),
      },
    );
    const js = await resp.json().catch(() => ({}));
    if (!resp.ok || js.ok === false)
      return toast.error(js?.error || resp.statusText);
    toast.success("Approved");
    onLoad();
  };

  // State for listing details dialog
  const [selectedListing, setSelectedListing] =
    React.useState<ListingItem | null>(null);
  const [detailsDialogOpen, setDetailsDialogOpen] = React.useState(false);

  // State for expanded text fields (using Map to track per listing)
  const [expandedFields, setExpandedFields] = React.useState<
    Map<string, Set<string>>
  >(new Map());

  const TruncatedText = ({
    text,
    maxLength,
    listingId,
    fieldName,
    className = "",
  }: {
    text: string | null | undefined;
    maxLength: number;
    listingId: string;
    fieldName: string;
    className?: string;
  }) => {
    const isExpanded = expandedFields.get(listingId)?.has(fieldName) || false;

    if (!text || text === "-") return <div className={className}>-</div>;
    const shouldTruncate = text.length > maxLength;
    const displayText =
      isExpanded || !shouldTruncate ? text : text.slice(0, maxLength) + "...";

    const toggle = () => {
      setExpandedFields((prev) => {
        const newMap = new Map(prev);
        const listingFields = newMap.get(listingId) || new Set<string>();
        if (listingFields.has(fieldName)) {
          listingFields.delete(fieldName);
        } else {
          listingFields.add(fieldName);
        }
        newMap.set(listingId, listingFields);
        return newMap;
      });
    };

    return (
      <div className={className}>
        <span>{displayText}</span>
        {shouldTruncate && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
            className="ml-1 text-primary hover:underline text-xs"
          >
            {isExpanded ? "less" : "more"}
          </button>
        )}
      </div>
    );
  };

  // Filter pending listings
  const pendingListings = filteredAndSortedData.filter((r) => {
    const st = String((r.status || "").trim()).toLowerCase();
    return st === "pending" || st === "" || st === "null" || st !== "approved";
  });

  // Separate listings into new and updated (previously approved)
  // Note: Ghost claims are now in listings table, so they're handled like regular listings
  const newListings = pendingListings.filter((r) => !r.was_approved_before);
  const updatedListings = pendingListings.filter(
    (r) => r.was_approved_before === true,
  );

  const handleApproveAllNew = async () => {
    try {
      const listings = newListings.filter((r) => r.id).filter(Boolean);
      if (listings.length === 0) {
        toast.info("No new listings to approve");
        return;
      }
      // Approve each listing individually
      let approvedCount = 0;
      for (const listing of listings) {
        try {
          await handleApprove(listing.id, listing);
          approvedCount++;
        } catch (e) {
          console.error(`Failed to approve listing ${listing.id}:`, e);
        }
      }
      toast.success(`Approved ${approvedCount} new listings`);
      onLoad();
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
    }
  };

  const handleApproveAllUpdated = async () => {
    try {
      const ids = updatedListings.map((r) => r.id).filter(Boolean);
      if (ids.length === 0) {
        toast.info("No updated listings to approve");
        return;
      }
      // Approve each listing individually
      let approvedCount = 0;
      for (const id of ids) {
        try {
          const resp = await fetchApi(
            `/api/admin/listings/${encodeURIComponent(id)}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-admin-token": token,
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                status: "approved",
              }),
            },
          );
          const js = await resp.json().catch(() => ({}));
          if (resp.ok && js.ok !== false) {
            approvedCount++;
          }
        } catch (e) {
          console.error(`Failed to approve listing ${id}:`, e);
        }
      }
      toast.success(`Approved ${approvedCount} updated listings`);
      onLoad();
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
    }
  };

  const renderListingTable = (
    listingsToRender: ListingItem[],
    emptyMessage: string,
  ) => {
    if (!listingsToRender || listingsToRender.length === 0) {
      return (
        <div className="text-center py-8 text-muted-foreground">
          {emptyMessage}
        </div>
      );
    }

    return (
      <>
        <div className="hidden lg:block rounded-md border overflow-auto max-h-[70vh]">
          <table className="w-full min-w-[800px] table-fixed text-xs sm:text-sm">
            <thead className="bg-muted/30 sticky top-0 z-10">
              <tr>
                <th className="px-2 py-2 text-left" style={{ width: "30%" }}>
                  Title
                </th>
                <th className="px-2 py-2 text-left" style={{ width: "12%" }}>
                  Price
                </th>
                <th className="px-2 py-2 text-left" style={{ width: "8%" }}>
                  m²
                </th>
                <th className="px-2 py-2 text-left" style={{ width: "25%" }}>
                  Address
                </th>
                <th className="px-2 py-2 text-right" style={{ width: "25%" }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {listingsToRender.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-2 py-2 overflow-hidden">
                    <div className="flex items-center gap-2 min-w-0">
                      <SecureImage
                        src={typeof r.image === "string" ? r.image : undefined}
                        alt=""
                        className="h-8 w-12 rounded object-cover flex-shrink-0"
                      />
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <TruncatedText
                          text={
                            typeof r.title === "string"
                              ? r.title
                              : String(r.title || "")
                          }
                          maxLength={50}
                          listingId={r.id}
                          fieldName="title"
                          className="font-medium text-xs break-words"
                        />
                        <TruncatedText
                          text={
                            typeof r.subtitle === "string"
                              ? r.subtitle
                              : String(r.subtitle || "")
                          }
                          maxLength={50}
                          listingId={r.id}
                          fieldName="subtitle"
                          className="text-xs text-muted-foreground break-words"
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2 text-xs overflow-hidden">
                    <div>
                      {formatCurrency(
                        Number(
                          (typeof r.priceperday === "number"
                            ? r.priceperday
                            : typeof r.pricePerDay === "number"
                              ? r.pricePerDay
                              : 0) * 30,
                        ),
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-xs overflow-hidden">
                    <div>
                      {typeof r.sqm === "number"
                        ? r.sqm
                        : typeof r.sqm === "string"
                          ? r.sqm
                          : "-"}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-xs overflow-hidden">
                    <TruncatedText
                      text={
                        typeof r.address === "string"
                          ? r.address
                          : String(r.address || "")
                      }
                      maxLength={50}
                      listingId={r.id}
                      fieldName="address"
                      className="break-words"
                    />
                  </td>
                  <td className="px-2 py-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!serverOk}
                        onClick={() => {
                          setSelectedListing(r);
                          setDetailsDialogOpen(true);
                        }}
                        className="text-xs px-2 shrink-0"
                        title="View details"
                      >
                        <Eye className="h-3 w-3" />
                      </Button>
                      <Button
                        size="sm"
                        disabled={!serverOk}
                        onClick={() => handleApprove(r.id, r)}
                        className="text-xs px-2 shrink-0"
                      >
                        Approve
                      </Button>
                      <RejectWithNote
                        id={r.id}
                        token={token}
                        disabled={!serverOk}
                        onDone={onLoad}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:hidden mt-4 space-y-3">
          {listingsToRender.map((r) => (
            <div key={r.id} className="border rounded-lg p-4 flex flex-col">
              <div className="flex items-start gap-3 mb-3">
                <SecureImage
                  src={typeof r.image === "string" ? r.image : undefined}
                  alt=""
                  className="h-16 w-20 rounded object-cover flex-shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <TruncatedText
                    text={
                      typeof r.title === "string"
                        ? r.title
                        : String(r.title || "")
                    }
                    maxLength={60}
                    listingId={r.id}
                    fieldName="title-mobile"
                    className="font-medium text-sm leading-tight break-words"
                  />
                  <TruncatedText
                    text={
                      typeof r.subtitle === "string"
                        ? r.subtitle
                        : String(r.subtitle || "")
                    }
                    maxLength={60}
                    listingId={r.id}
                    fieldName="subtitle-mobile"
                    className="text-xs text-muted-foreground break-words"
                  />
                  <TruncatedText
                    text={
                      typeof r.address === "string"
                        ? r.address
                        : String(r.address || "")
                    }
                    maxLength={60}
                    listingId={r.id}
                    fieldName="address-mobile"
                    className="text-xs text-muted-foreground break-words"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-sm mb-3">
                <div className="flex gap-4">
                  <div>
                    <span className="text-muted-foreground">Price: </span>
                    <span className="font-medium">
                      {formatCurrency(
                        Number(
                          (typeof r.priceperday === "number"
                            ? r.priceperday
                            : typeof r.pricePerDay === "number"
                              ? r.pricePerDay
                              : 0) * 30,
                        ),
                      )}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Size: </span>
                    <span className="font-medium">
                      {typeof r.sqm === "number" || typeof r.sqm === "string"
                        ? r.sqm
                        : "-"}{" "}
                      {typeof r.sqm === "number" || typeof r.sqm === "string"
                        ? "m²"
                        : ""}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions always at the bottom */}
              <div className="flex items-center gap-2 pt-3 mt-auto border-t">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!serverOk}
                  onClick={() => {
                    setSelectedListing(r);
                    setDetailsDialogOpen(true);
                  }}
                  className="text-xs"
                  title="View details"
                >
                  <Eye className="h-3 w-3 mr-1" />
                  View
                </Button>
                <Button
                  size="sm"
                  disabled={!serverOk}
                  onClick={() => handleApprove(r.id, r)}
                  className="text-xs flex-1"
                >
                  Approve
                </Button>
                <div className="flex-shrink-0">
                  <RejectWithNote
                    id={r.id}
                    token={token}
                    disabled={!serverOk}
                    onDone={onLoad}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  };

  return (
    <>
      {/* Filters for approvals */}
      <AdminFilters
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        sortBy={sortBy}
        setSortBy={setSortBy}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        priceRange={priceRange}
        setPriceRange={setPriceRange}
        sqmRange={sqmRange}
        setSqmRange={setSqmRange}
        categoryFilter={categoryFilter}
        setCategoryFilter={setCategoryFilter}
        filteredCount={pendingListings.length}
        totalCount={data?.length || 0}
      />

      {/* New Listings Section */}
      <div className="mt-4 sm:mt-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">
            New Listings ({newListings.length})
          </h3>
          {newListings.length > 0 && (
            <Button
              size="sm"
              onClick={handleApproveAllNew}
              disabled={!serverOk}
              className="text-xs"
            >
              Approve All New ({newListings.length})
            </Button>
          )}
        </div>
        {renderListingTable(newListings, "No new listings pending approval")}
      </div>

      {/* Updated Listings Section */}
      <div className="mt-6 sm:mt-8">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">
            Updated Listings ({updatedListings.length})
          </h3>
          {updatedListings.length > 0 && (
            <Button
              size="sm"
              onClick={handleApproveAllUpdated}
              disabled={!serverOk}
              className="text-xs"
            >
              Approve All Updated ({updatedListings.length})
            </Button>
          )}
        </div>
        {renderListingTable(
          updatedListings,
          "No updated listings pending approval",
        )}
      </div>

      {/* Listing Details Dialog */}
      {selectedListing && (
        <ListingDetailsDialog
          listing={selectedListing}
          open={detailsDialogOpen}
          onOpenChange={setDetailsDialogOpen}
          token={token}
        />
      )}
    </>
  );
}
