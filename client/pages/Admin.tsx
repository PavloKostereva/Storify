import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  type FormEvent,
} from "react";
import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetClose,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import AdminChatPanel from "@/components/AdminChatPanel";
import AdminSupportPanel from "@/components/AdminSupportPanel";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminData } from "@/hooks/useAdminData";
import { useAdminFilters } from "@/hooks/useAdminFilters";
import ListingsTab from "@/components/admin/ListingsTab";
import ApprovalsTab from "@/components/admin/ApprovalsTab";
import IbanTab from "@/components/admin/IbanTab";
import SupportTab from "@/components/admin/SupportTab";
import GhostListingsTab from "@/components/admin/GhostListingsTab";
import FeedbackTab from "@/components/admin/FeedbackTab";
import ReportsTab from "@/components/admin/ReportsTab";
import { fetchApi } from "@/hooks/useAdminData";

export default function Admin() {
  const { token, setToken, isAuthenticated, onLogin, signOut } = useAdminAuth();
  const {
    loading,
    loadingMore,
    data,
    count,
    offset,
    serverOk,
    ibanSubmissions,
    ibanLoading,
    load,
    loadIbanSubmissions,
  } = useAdminData();

  const {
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
    clearFilters: _clearFilters,
    ibanSearchTerm,
    setIbanSearchTerm,
    ibanSortBy,
    setIbanSortBy,
    ibanSortOrder,
    setIbanSortOrder,
    ibanDateRange,
    setIbanDateRange,
    filteredAndSortedIbanData,
  } = useAdminFilters();

  const [tab, setTab] = useState<
    | "listings"
    | "approvals"
    | "support"
    | "iban"
    | "ghost-listings"
    | "feedback"
    | "reports"
  >("listings");
  const [showChatView, setShowChatView] = useState(false);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    null,
  );
  const [showSupportView, setShowSupportView] = useState(false);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);
  const [selectedSupportConversationId, setSelectedSupportConversationId] =
    useState<string | null>(null);

  const handleContactOwner = useCallback((email: string) => {
    // Normalize email to match the format used in support conversations
    const normalizedEmail = email.toLowerCase().trim();
    // Support conversations have booking_id in format "support-{email}"
    // The conversation ID is typically the same as booking_id or can be found by email
    setTab("support");
    // Set the conversation ID - it will be matched by email in SupportTab
    setSelectedSupportConversationId(normalizedEmail);
  }, []);

  const debug = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("debug") === "1";
    } catch {
      return false;
    }
  }, []);
  const [debugInfo, _setDebugInfo] = useState<Record<string, unknown> | null>(
    null,
  );

  const statusParam = useMemo(
    () =>
      tab === "approvals"
        ? "pending"
        : tab === "listings"
          ? "approved"
          : undefined,
    [tab],
  );

  const filteredData = filteredAndSortedData(data || []);
  const filteredIbanData = filteredAndSortedIbanData(ibanSubmissions || []);

  useEffect(() => {
    if (token && isAuthenticated) {
      if (tab === "iban") {
        loadIbanSubmissions(token);
      } else {
        load(token, {
          append: false,
          atOffset: 0,
          status: statusParam,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, token, isAuthenticated]);

  useEffect(() => {
    if (showChatView && selectedListingId) {
      window.scrollTo(0, 0);
    }
  }, [showChatView, selectedListingId]);

  const handleLogin = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!token) return;
      try {
        await onLogin(token);
      } catch {}
      await load(token);
    },
    [token, onLogin, load],
  );

  const handleRefresh = useCallback(() => {
    load(token, {
      append: false,
      atOffset: 0,
      status: statusParam,
    });
  }, [token, load, statusParam]);

  const handleApproveAll = useCallback(async () => {
    try {
      const resp = await fetchApi("/api/admin/approve-all", {
        method: "POST",
        headers: {
          "x-admin-token": token,
          Authorization: `Bearer ${token}`,
        },
      });
      const js = await resp.json().catch(() => ({}));
      if (!resp.ok || js.ok === false)
        throw new Error(js?.error || resp.statusText);
      const approvedRows = (js && js.rows) || [];
      toast.success(`Approved ${js.updated ?? 0} listings`);
      setTab("listings");
      await load(token, { append: false, atOffset: 0 });
      try {
        if (approvedRows && approvedRows.length) {
          const first = approvedRows[0];
          const title = String(first?.title || "Listing");
          toast.message("Approved", { description: title });
        }
      } catch {}
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
    }
  }, [token, load]);

  if (!isAuthenticated || !token || !data) {
    return (
      <div className="container py-10 max-w-lg">
        <h1 className="text-2xl font-bold mb-4">Admin Dashboard</h1>
        <p className="text-sm text-muted-foreground mb-4">
          Enter admin token to access listings and approvals.
        </p>
        <form onSubmit={handleLogin} className="space-y-3">
          <div>
            <Label htmlFor="admintoken">Admin token</Label>
            <Input
              id="admintoken"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste token"
            />
          </div>
          <Button type="submit" disabled={loading || !token}>
            {loading ? "Verifying…" : "Enter"}
          </Button>
        </form>
      </div>
    );
  }

  if (showSupportView) {
    return (
      <AdminSupportPanel
        adminToken={token}
        onBack={() => {
          setShowSupportView(false);
          setTab("listings");
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (showChatView && selectedListingId) {
    return (
      <AdminChatPanel
        listingId={selectedListingId}
        adminToken={token}
        onBack={() => {
          setShowChatView(false);
          setSelectedListingId(null);
          setTab("listings");
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  return (
    <div className="container pt-2 pb-4 sm:pb-6 lg:pb-10 overflow-x-hidden">
      <div className="mb-2 space-y-3">
        {/* Mobile header with burger */}
        <div className="flex items-center justify-between md:hidden">
          <h1 className="text-lg font-bold">Admin</h1>
          <Sheet>
            <SheetTrigger className="inline-flex items-center justify-center rounded-md border px-3 py-2 text-sm">
              <Menu className="h-5 w-5" />
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-80 sm:max-w-xs flex h-full flex-col"
            >
              <SheetHeader className="mb-2">
                <SheetTitle className="text-lg font-semibold">Admin</SheetTitle>
                <SheetDescription className="sr-only">
                  Admin navigation menu
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-2">
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left ${tab === "listings" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => setTab("listings")}
                  >
                    Listings
                  </button>
                </SheetClose>
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left ${tab === "approvals" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => setTab("approvals")}
                  >
                    Approvals
                  </button>
                </SheetClose>
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left relative ${tab === "support" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => {
                      setTab("support");
                      setShowSupportView(false);
                    }}
                  >
                    Support
                    {supportUnreadCount > 0 && (
                      <Badge
                        variant="destructive"
                        className="absolute top-1 right-1 h-5 min-w-5 flex items-center justify-center text-xs px-1"
                      >
                        {supportUnreadCount > 99 ? "99+" : supportUnreadCount}
                      </Badge>
                    )}
                  </button>
                </SheetClose>
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left ${tab === "iban" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => setTab("iban")}
                  >
                    IBAN
                  </button>
                </SheetClose>
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left ${tab === "ghost-listings" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => setTab("ghost-listings")}
                  >
                    Ghost Listings
                  </button>
                </SheetClose>
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left ${tab === "feedback" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => setTab("feedback")}
                  >
                    Feedback
                  </button>
                </SheetClose>
                <SheetClose asChild>
                  <button
                    className={`px-3 py-2 rounded text-left ${tab === "reports" ? "bg-primary text-white" : "hover:bg-muted"}`}
                    onClick={() => setTab("reports")}
                  >
                    Reports
                  </button>
                </SheetClose>
              </div>
              <div className="mt-auto pt-4 grid gap-2">
                {tab === "approvals" && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!serverOk}
                    onClick={handleApproveAll}
                  >
                    Approve all pending
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRefresh}
                  disabled={loading}
                >
                  {loading ? "Refreshing…" : "Refresh"}
                </Button>
                <SheetClose asChild>
                  <Button variant="destructive" size="sm" onClick={signOut}>
                    Sign out
                  </Button>
                </SheetClose>
              </div>
            </SheetContent>
          </Sheet>
        </div>

        <div className="hidden md:flex flex-col space-y-2">
          <h1 className="text-xl sm:text-2xl font-bold text-center mt-2">
            Admin Dashboard
          </h1>

          <div className="rounded-md border p-1 text-xs sm:text-sm">
            <div className="grid grid-cols-2 sm:flex sm:justify-center gap-1">
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center ${tab === "listings" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => setTab("listings")}
              >
                Listings
              </button>
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center ${tab === "approvals" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => setTab("approvals")}
              >
                Approvals
              </button>
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center relative ${tab === "support" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => {
                  setTab("support");
                  setShowSupportView(false);
                }}
              >
                Support
                {supportUnreadCount > 0 && (
                  <Badge
                    variant="destructive"
                    className="absolute -top-1 -right-1 h-5 min-w-5 flex items-center justify-center text-xs px-1"
                  >
                    {supportUnreadCount > 99 ? "99+" : supportUnreadCount}
                  </Badge>
                )}
              </button>
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center ${tab === "iban" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => setTab("iban")}
              >
                IBAN
              </button>
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center ${tab === "ghost-listings" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => setTab("ghost-listings")}
              >
                Ghost Listings
              </button>
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center ${tab === "feedback" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => setTab("feedback")}
              >
                Feedback
              </button>
              <button
                type="button"
                className={`px-2 sm:px-3 py-2 rounded text-center ${tab === "reports" ? "bg-primary text-white" : "hover:bg-muted"}`}
                onClick={() => setTab("reports")}
              >
                Reports
              </button>
            </div>
          </div>
        </div>

        <div className="hidden md:flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {tab !== "support" && (
              <div className="text-xs sm:text-sm text-muted-foreground">
                Total:{" "}
                {tab === "approvals"
                  ? (count ??
                    (() => {
                      const rows = data || [];
                      const pend = rows.filter(
                        (r) =>
                          String(
                            ((r as { status?: string }).status || "").trim(),
                          ).toLowerCase() === "pending",
                      );
                      if (pend.length) return pend.length;
                      const fallbackAnyNullStatus = rows.filter(
                        (r) => (r as { status?: string | null }).status == null,
                      );
                      return fallbackAnyNullStatus.length;
                    })())
                  : (count ?? (data ? data.length : 0))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={loading}
              className="text-xs"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={signOut}
              className="text-xs"
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>

      {debug && debugInfo && (
        <pre className="mb-4 text-xs bg-muted/30 p-2 rounded">
          {JSON.stringify(debugInfo)}
        </pre>
      )}

      {tab === "listings" && (
        <ListingsTab
          token={token}
          data={data}
          count={count}
          loading={loading}
          loadingMore={loadingMore}
          serverOk={serverOk}
          onLoad={handleRefresh}
          onLoadMore={() =>
            load(token, { append: true, atOffset: offset, status: statusParam })
          }
          onShowChat={(listingId) => {
            // Find the listing to get owner email
            const listing = data?.find((item) => item.id === listingId);
            // Try multiple field name variations
            const ownerEmail =
              (listing as { owner_email?: string; ownerEmail?: string })
                ?.owner_email ||
              (listing as { owner_email?: string; ownerEmail?: string })
                ?.ownerEmail ||
              (listing as Record<string, unknown>).owner_email as string | undefined ||
              (listing as Record<string, unknown>).ownerEmail as string | undefined;

            console.log("🔍 onShowChat for listing:", listingId, {
              listing,
              ownerEmail,
              allKeys: listing ? Object.keys(listing) : [],
              owner_email_value: listing
                ? (listing as Record<string, unknown>).owner_email
                : undefined,
              ownerEmail_value: listing
                ? (listing as Record<string, unknown>).ownerEmail
                : undefined,
            });

            if (ownerEmail) {
              // Redirect to Support with owner email
              handleContactOwner(ownerEmail);
            } else {
              // Try to fetch listing details from public API
              fetchApi(`/api/listings/${encodeURIComponent(listingId)}`)
                .then((res) => {
                  // Check if response is JSON
                  const contentType = res.headers.get("content-type") || "";
                  if (!contentType.includes("application/json")) {
                    throw new Error(
                      `Expected JSON but got ${contentType}. Response might be HTML.`,
                    );
                  }
                  if (!res.ok) {
                    throw new Error(`HTTP ${res.status}: ${res.statusText}`);
                  }
                  return res.json();
                })
                .then((listingData) => {
                  console.log("📋 Listing data from API:", listingData);
                  // Try to get email from API response
                  const email =
                    listingData?.listing?.owner_email ||
                    listingData?.listing?.ownerEmail ||
                    listingData?.owner_email ||
                    listingData?.ownerEmail;
                  
                  if (email) {
                    handleContactOwner(email);
                  } else {
                    console.error("❌ Owner email not found in API response:", {
                      listingId,
                      listingData,
                      availableKeys: listingData?.listing
                        ? Object.keys(listingData.listing)
                        : Object.keys(listingData || {}),
                    });
                    toast.error("Owner email not found for this listing");
                  }
                })
                .catch((err) => {
                  console.error("❌ Error fetching listing details:", err);
                  const errorMessage =
                    err instanceof Error ? err.message : String(err);
                  toast.error(
                    `Failed to load listing details: ${errorMessage}`,
                  );
                });
            }
          }}
          onContactOwner={handleContactOwner}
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
          filteredAndSortedData={filteredData}
        />
      )}

      {tab === "approvals" && (
        <ApprovalsTab
          token={token}
          data={data}
          count={count}
          serverOk={serverOk}
          onLoad={handleRefresh}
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
          filteredAndSortedData={filteredData}
        />
      )}

      {tab === "iban" && (
        <IbanTab
          token={token}
          ibanSubmissions={ibanSubmissions}
          ibanLoading={ibanLoading}
          onLoadIbanSubmissions={() => loadIbanSubmissions(token)}
          ibanSearchTerm={ibanSearchTerm}
          setIbanSearchTerm={setIbanSearchTerm}
          ibanSortBy={ibanSortBy}
          setIbanSortBy={setIbanSortBy}
          ibanSortOrder={ibanSortOrder}
          setIbanSortOrder={setIbanSortOrder}
          ibanDateRange={ibanDateRange}
          setIbanDateRange={setIbanDateRange}
          filteredAndSortedIbanData={filteredIbanData}
        />
      )}

      {tab === "ghost-listings" && <GhostListingsTab token={token} />}

      {tab === "support" && (
        <SupportTab
          token={token}
          onUnreadCountChange={setSupportUnreadCount}
          initialSearchEmail={selectedSupportConversationId}
          onConversationSelected={() => setSelectedSupportConversationId(null)}
        />
      )}

      {tab === "feedback" && <FeedbackTab token={token} />}

      {tab === "reports" && (
        <ReportsTab token={token} onContactUser={handleContactOwner} />
      )}
    </div>
  );
}
