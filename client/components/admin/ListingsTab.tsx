import * as React from "react";
import AdminFilters from "./AdminFilters";
import AdminRow from "./AdminRow";
import CreateForm from "./CreateForm";
import BulkImport from "./BulkImport";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { Button } from "@/components/ui/button";
import { Maximize2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AdminListingItem {
  id: string;
  title?: string;
  subtitle?: string;
  address?: string;
  features?: string;
  priceperday?: number;
  pricePerDay?: number;
  sqm?: number;
  category?: string;
  type?: string;
  created_at?: string | number | Date;
  [key: string]: unknown;
}

interface ListingsTabProps {
  token: string;
  data: AdminListingItem[] | null;
  count: number | null;
  loading: boolean;
  loadingMore: boolean;
  serverOk: boolean;
  onLoad: () => void;
  onLoadMore: () => void;
  onShowChat: (listingId: string) => void;
  onContactOwner?: (email: string) => void;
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
  filteredAndSortedData: AdminListingItem[];
}

export default function ListingsTab({
  token,
  data,
  count,
  loading: _loading,
  loadingMore,
  serverOk,
  onLoad,
  onLoadMore,
  onShowChat,
  onContactOwner,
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
}: ListingsTabProps) {
  const [isFullscreenOpen, setIsFullscreenOpen] = React.useState(false);

  const scrollRef = useInfiniteScroll({
    loadingMore,
    data,
    count,
    offset: data?.length || 0,
    pageSize: 50,
    onLoadMore,
  });

  const fullscreenScrollRef = useInfiniteScroll({
    loadingMore,
    data,
    count,
    offset: data?.length || 0,
    pageSize: 50,
    onLoadMore,
  });

  // Manual scroll handler for fullscreen dialog
  const handleScroll = React.useCallback(() => {
    try {
      if (loadingMore) return;

      const el = fullscreenScrollRef.current;
      if (!el) return;

      const scrollTop = el.scrollTop;
      const scrollHeight = el.scrollHeight;
      const clientHeight = el.clientHeight;
      const nearBottom = scrollTop + clientHeight >= scrollHeight - 100;

      if (nearBottom) {
        const total = count ?? Number.MAX_SAFE_INTEGER;
        const loaded = data?.length ?? 0;
        const mayHaveMore = loaded < total || loaded % 50 === 0;

        if (mayHaveMore) {
          onLoadMore();
        }
      }
    } catch (error) {
      console.error("Error in fullscreen scroll handler:", error);
    }
  }, [loadingMore, data, count, onLoadMore, fullscreenScrollRef]);

  React.useEffect(() => {
    if (!isFullscreenOpen) return;

    const el = fullscreenScrollRef.current;
    if (!el) return;

    el.addEventListener("scroll", handleScroll);

    // Also check on mount if already at bottom
    const timer = setTimeout(() => {
      handleScroll();
    }, 200);

    return () => {
      el.removeEventListener("scroll", handleScroll);
      clearTimeout(timer);
    };
  }, [isFullscreenOpen, fullscreenScrollRef, handleScroll]);

  return (
    <>
      {/* Create new listing section */}
      <div className="space-y-4">
        <CreateForm token={token} onCreated={onLoad} />
        <BulkImport token={token} onImported={onLoad} />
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
          filteredCount={filteredAndSortedData.length}
          totalCount={data?.length || 0}
        />
      </div>

      {/* Listings section */}
      <div>
        <div className="flex items-center justify-end mb-2 mt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsFullscreenOpen(true)}
            className="text-xs"
          >
            <Maximize2 className="h-4 w-4 mr-2" />
            Fullscreen
          </Button>
        </div>

        <div
          ref={scrollRef}
          className="mt-4 sm:mt-6 rounded-md border overflow-auto max-h-[70vh]"
        >
          <table className="w-full min-w-[1200px] text-xs sm:text-sm">
            <thead className="bg-muted/30 sticky top-0 z-10">
              <tr>
                <th className="px-2 py-2 text-left w-[280px]">Title</th>
                <th className="px-2 py-2 text-left w-[100px]">Price/month</th>
                <th className="px-2 py-2 text-left w-[60px]">m²</th>
                <th className="px-2 py-2 text-left w-[150px]">Features</th>
                <th className="px-2 py-2 text-left w-[180px]">Address</th>
                <th className="px-2 py-2 text-left w-[100px]">Created</th>
                <th className="px-2 py-2 text-left w-[70px]">Chat</th>
                <th className="px-2 py-2 text-left w-[140px]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData && filteredAndSortedData.length ? (
                filteredAndSortedData.map((r) => (
                  <AdminRow
                    key={r.id}
                    row={r}
                    token={token}
                    onChanged={onLoad}
                    canModify={serverOk}
                    onShowChat={onShowChat}
                    onContactOwner={onContactOwner}
                  />
                ))
              ) : (
                <tr>
                  <td
                    className="px-3 py-8 text-center text-muted-foreground"
                    colSpan={8}
                  >
                    No rows
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {loadingMore && (
            <div className="py-3 text-center text-xs text-muted-foreground">
              Loading more…
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Dialog */}
      <Dialog open={isFullscreenOpen} onOpenChange={setIsFullscreenOpen}>
        <DialogContent className="max-w-[98vw] max-h-[98vh] w-[98vw] h-[98vh] p-4 overflow-hidden flex flex-col">
          <DialogHeader className="pb-4 flex-shrink-0">
            <DialogTitle>Listings - Fullscreen View</DialogTitle>
          </DialogHeader>
          <div
            ref={fullscreenScrollRef}
            className="flex-1 overflow-auto rounded-md border min-h-0"
            style={{ maxHeight: "calc(98vh - 120px)" }}
          >
            <table className="w-full min-w-[1200px] text-xs sm:text-sm">
              <thead className="bg-muted/30 sticky top-0 z-10">
                <tr>
                  <th className="px-2 py-2 text-left w-[280px]">Title</th>
                  <th className="px-2 py-2 text-left w-[100px]">Price/month</th>
                  <th className="px-2 py-2 text-left w-[60px]">m²</th>
                  <th className="px-2 py-2 text-left w-[150px]">Features</th>
                  <th className="px-2 py-2 text-left w-[180px]">Address</th>
                  <th className="px-2 py-2 text-left w-[100px]">Created</th>
                  <th className="px-2 py-2 text-left w-[70px]">Chat</th>
                  <th className="px-2 py-2 text-left w-[140px]">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedData && filteredAndSortedData.length ? (
                  filteredAndSortedData.map((r) => (
                    <AdminRow
                      key={r.id}
                      row={r}
                      token={token}
                      onChanged={onLoad}
                      canModify={serverOk}
                      onShowChat={onShowChat}
                      onContactOwner={onContactOwner}
                    />
                  ))
                ) : (
                  <tr>
                    <td
                      className="px-3 py-8 text-center text-muted-foreground"
                      colSpan={8}
                    >
                      No rows
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {loadingMore && (
              <div className="py-3 text-center text-xs text-muted-foreground">
                Loading more…
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
