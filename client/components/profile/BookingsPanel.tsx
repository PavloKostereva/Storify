import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useListings } from "@/stores/useListingsStore";
import { useTranslation } from "react-i18next";

export type BookingRow = {
  confirmation_number: string | null;
  listing_id: string | null;
  title: string | null;
  location_text: string | null;
  amount_cents: number | null;
  currency: string | null;
  created_at: string | null;
  duration: string | number | null;
  cycle: string | null;
  email?: string | null;
};

function endDate(row: BookingRow): Date | null {
  try {
    const startIso = (row.cycle as string) || (row.created_at as string);
    if (!startIso) return null;
    const start = new Date(startIso);
    if (!row.duration) return null;
    const days = Number(row.duration) || 0;
    if (days <= 0) return null;
    const end = new Date(start);
    end.setDate(end.getDate() + Math.max(1, days));
    return end;
  } catch {
    return null;
  }
}

function isActive(row: BookingRow): boolean {
  const e = endDate(row);
  if (!e) return false;
  return e.getTime() >= Date.now();
}

function prettyDate(iso?: string | null): string {
  try {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString();
  } catch {
    return String(iso || "");
  }
}

export function BookingsPanel({ currentEmail }: { currentEmail: string }) {
  const { t } = useTranslation();
  const supa = getSupabase();
  const { listings } = useListings();
  const [mine, setMine] = useState<BookingRow[]>([]);
  const [localMine, setLocalMine] = useState<BookingRow[]>([]);
  const [forOwned, setForOwned] = useState<BookingRow[]>([]);
  const [ownerBlocked, setOwnerBlocked] = useState(false);

  // State for showing more items
  const [showMoreMineCurrent, setShowMoreMineCurrent] = useState(false);
  const [showMoreMineHistory, setShowMoreMineHistory] = useState(false);
  const [showMoreOwnedCurrent, setShowMoreOwnedCurrent] = useState(false);
  const [showMoreOwnedHistory, setShowMoreOwnedHistory] = useState(false);

  const ownedIds = useMemo(() => {
    return listings
      .filter((l) => l.ownerEmail === currentEmail)
      .map((l) => l.id);
  }, [listings, currentEmail]);

  useEffect(() => {
    // Load local fallback bookings for this user
    try {
      const key = "myBookingsLocal";
      const rows = JSON.parse(
        localStorage.getItem(key) || "[]",
      ) as BookingRow[];
      const filtered = (Array.isArray(rows) ? rows : []).filter(
        (b) =>
          b &&
          b.email &&
          String(b.email).toLowerCase() === String(currentEmail).toLowerCase(),
      );
      setLocalMine(filtered);
    } catch {}

    // Listen to storage changes to refresh live
    const onStorage = (e: StorageEvent) => {
      if (e.key === "myBookingsLocal") {
        try {
          const rows = JSON.parse(e.newValue || "[]") as BookingRow[];
          const filtered = (Array.isArray(rows) ? rows : []).filter(
            (b) =>
              b &&
              b.email &&
              String(b.email).toLowerCase() ===
                String(currentEmail).toLowerCase(),
          );
          setLocalMine(filtered);
        } catch {}
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [currentEmail]);

  useEffect(() => {
    if (!supa || !currentEmail) return;
    (async () => {
      try {
        const r = await supa
          .from("checkout_bookings")
          .select(
            "confirmation_number, listing_id, title, location_text, amount_cents, currency, created_at, duration, cycle, email",
          )
          .eq("email", currentEmail.toLowerCase())
          .order("created_at", { ascending: false })
          .limit(200);

        if (r.error) {
          console.error("Error loading bookings:", r.error);
          console.error("Error details:", {
            message: r.error.message,
            code: r.error.code,
            details: r.error.details,
            hint: r.error.hint,
          });
        } else if (r.data) {
          // eslint-disable-next-line no-console
          console.log("Loaded bookings:", r.data.length);
          setMine(r.data as BookingRow[]);
        }
      } catch (e) {
        console.error("Exception loading bookings:", e);
      }
    })();
  }, [supa, currentEmail]);

  const ownedIdsString = useMemo(() => ownedIds.join(","), [ownedIds]);
  useEffect(() => {
    if (!supa || !ownedIds.length) return;
    (async () => {
      try {
        // eslint-disable-next-line no-console
        console.log("Loading bookings for owned listings:", ownedIds);
        const r = await supa
          .from("checkout_bookings")
          .select(
            "confirmation_number, listing_id, title, location_text, amount_cents, currency, created_at, duration, cycle, email",
          )
          .in("listing_id", ownedIds)
          .order("created_at", { ascending: false })
          .limit(200);
        if (r.error) {
          console.error("Error loading owned bookings:", r.error);
          setOwnerBlocked(true);
          setForOwned([]);
        } else if (r.data) {
          setForOwned(r.data as BookingRow[]);
        }
      } catch (e) {
        console.error("Exception loading owned bookings:", e);
        setOwnerBlocked(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supa, ownedIdsString]);

  // Merge local + server (server wins)
  const mergedMine = useMemo(() => {
    const map = new Map<string, BookingRow>();
    for (const b of localMine as BookingRow[]) {
      const key = (b.confirmation_number || "") + (b.created_at || "");
      map.set(key, b);
    }
    for (const b of mine) {
      const key = (b.confirmation_number || "") + (b.created_at || "");
      map.set(key, b);
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.created_at || 0).getTime() -
        new Date(a.created_at || 0).getTime(),
    );
  }, [mine, localMine]);

  const mineCurrent = mergedMine.filter(isActive);
  const mineHistory = mergedMine.filter((b) => !isActive(b));
  const ownedCurrent = forOwned.filter(isActive);
  const ownedHistory = forOwned.filter((b) => !isActive(b));

  const titleFor = (b: BookingRow) => {
    if (b.title) return b.title;
    const l = listings.find((x) => x.id === b.listing_id);
    return l ? l.title : "Listing";
  };

  const item = (b: BookingRow) => (
    <div
      key={(b.confirmation_number || "") + (b.created_at || "")}
      className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted p-2 sm:p-3"
    >
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="text-xs sm:text-sm text-foreground truncate">
          {titleFor(b)}
        </div>
        <div className="text-[10px] sm:text-xs text-muted-foreground truncate">
          Booking #{b.confirmation_number || "—"} • {prettyDate(b.created_at)}
        </div>
      </div>
      <div className="shrink-0 text-right">
        {isActive(b) ? (
          <Badge className="bg-emerald-600/80 text-xs">Active</Badge>
        ) : (
          <Badge className="bg-muted text-muted-foreground text-xs">
            Completed
          </Badge>
        )}
      </div>
    </div>
  );

  const section = (
    label: string,
    rows: BookingRow[],
    showMore: boolean,
    onToggleShowMore: () => void,
  ) => {
    const maxItems = 3;
    const displayRows = showMore ? rows : rows.slice(0, maxItems);
    const hasMore = rows.length > maxItems;

    return (
      <div className="space-y-2">
        <div className="text-xs text-muted-foreground">{label}</div>
        {rows.length ? (
          <div className="space-y-2">
            {displayRows.map(item)}
            {hasMore && (
              <button
                onClick={onToggleShowMore}
                className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors py-2 border border-dashed border-muted-foreground/30 rounded-md hover:border-muted-foreground/50"
              >
                {showMore
                  ? t("profile.showLess")
                  : t("profile.showMore", { count: rows.length - maxItems })}
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">
            {t("profile.noItems")}
          </div>
        )}
      </div>
    );
  };

  return (
    <Tabs defaultValue="mine">
      <TabsList className="bg-muted">
        <TabsTrigger value="mine">{t("profile.myBookings")}</TabsTrigger>
        <TabsTrigger value="owned">{t("profile.forMyListings")}</TabsTrigger>
      </TabsList>
      <TabsContent value="mine" className="mt-3 space-y-4">
        {section(t("profile.current"), mineCurrent, showMoreMineCurrent, () =>
          setShowMoreMineCurrent(!showMoreMineCurrent),
        )}
        {section(t("profile.history"), mineHistory, showMoreMineHistory, () =>
          setShowMoreMineHistory(!showMoreMineHistory),
        )}
      </TabsContent>
      <TabsContent value="owned" className="mt-3 space-y-4">
        {ownerBlocked ? (
          <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-md p-3">
            You are not permitted to view renters&apos; booking details for your
            listings with the public client key. Expose a server endpoint or
            adjust Supabase RLS to allow owners to read bookings for their
            listings.
          </div>
        ) : null}
        {section(t("profile.current"), ownedCurrent, showMoreOwnedCurrent, () =>
          setShowMoreOwnedCurrent(!showMoreOwnedCurrent),
        )}
        {section(t("profile.history"), ownedHistory, showMoreOwnedHistory, () =>
          setShowMoreOwnedHistory(!showMoreOwnedHistory),
        )}
      </TabsContent>
    </Tabs>
  );
}
