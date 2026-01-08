import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { EarningsSpanSelect } from "@/components/profile/EarningsSpanSelect";
import { useAuth } from "@/context/AuthContext";
import { useListings } from "@/stores/useListingsStore";
import { getSupabase } from "@/lib/supabase";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/currency";
import { ProfileSidebar } from "@/components/profile/ProfileSidebar";
import { ProfileSummaryCard } from "@/components/profile/ProfileSummaryCard";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Line, LineChart, XAxis } from "recharts";
import { toast } from "sonner";

// Import new components
import { ProfileDashboard } from "@/components/profile/ProfileDashboard";
import { PersonalInfoSection } from "@/components/profile/PersonalInfoSection";
import { DocumentsSection } from "@/components/profile/DocumentsSection";
import { MessagesSection } from "@/components/profile/MessagesSection";
import { BookingsSection } from "@/components/profile/BookingsSection";
import { ListingsSection } from "@/components/profile/ListingsSection";
import { AffiliateCodeSection } from "@/components/profile/AffiliateCodeSection";
import { ReferralCodeInput } from "@/components/profile/ReferralCodeInput";
import { GuestProfile } from "@/components/profile/GuestProfile";
import { PaymentsDialogs } from "@/components/profile/PaymentsDialogs";
import { PhoneNumberReminder } from "@/components/profile/PhoneNumberReminder";

export default function Profile() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const { listings } = useListings();

  // Profile fields
  const [loading, setLoading] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [bio, setBio] = useState("");

  const profileCompletion = useMemo(() => {
    const fields = [fullName, phone, location, bio];
    const filled = fields.filter(
      (v) => !!v && String(v).trim().length > 0,
    ).length;
    return Math.round((filled / fields.length) * 100);
  }, [fullName, phone, location, bio]);

  // Calendar dialog state
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [bookedRanges, setBookedRanges] = useState<{ from: Date; to: Date }[]>(
    [],
  );
  const [loadingCal, setLoadingCal] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);

  // Disable dates before today
  const disabledDays = useCallback((date: Date) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return date < today;
  }, []);
  const [potentialMonthly, setPotentialMonthly] = useState<number>(0);
  const [potentialSeries, setPotentialSeries] = useState<
    { label: string; value: number }[]
  >([]);
  const [earningsSpan, setEarningsSpan] = useState<
    "quarter" | "1y" | "3y" | "5y"
  >("quarter");
  const monthsForSpan = useMemo(() => {
    switch (earningsSpan) {
      case "quarter":
        return 3;
      case "1y":
        return 12;
      case "3y":
        return 36;
      case "5y":
        return 60;
      default:
        return 3;
    }
  }, [earningsSpan]);
  const potentialAmount = useMemo(
    () => Math.max(0, potentialMonthly * monthsForSpan),
    [potentialMonthly, monthsForSpan],
  );

  useEffect(() => {
    const maybeOpen = () => {
      try {
        if (
          typeof window !== "undefined" &&
          window.location.hash === "#calendar"
        ) {
          setCalendarOpen(true);
        }
      } catch {}
    };
    maybeOpen();
    const onHash = () => maybeOpen();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Auto-expand sections based on hash
  useEffect(() => {
    const scrollToElement = (elementId: string, offset: number = 0) => {
      const el = document.getElementById(elementId);
      if (el) {
        const elementPosition = el.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.pageYOffset - offset;

        window.scrollTo({
          top: offsetPosition,
          behavior: "smooth",
        });
      }
    };

    const handleHashChange = () => {
      if (typeof window === "undefined") return;
      const hash = window.location.hash;

      if (hash === "#personal-info") {
        setPersonalInfoExpandTrigger((prev) => prev + 1);
        // Wait for section to expand, then scroll smoothly
        setTimeout(() => {
          requestAnimationFrame(() => {
            scrollToElement("personal-info", 20);
          });
        }, 300);
      } else if (hash === "#documents") {
        setDocumentsExpandTrigger((prev) => prev + 1);
        setTimeout(() => {
          requestAnimationFrame(() => {
            scrollToElement("documents", 20);
          });
        }, 300);
      } else if (hash === "#messages") {
        setMessagesExpandTrigger((prev) => prev + 1);
        setTimeout(() => {
          requestAnimationFrame(() => {
            scrollToElement("messages", 20);
          });
        }, 300);
      } else if (hash === "#bookings") {
        setBookingsExpandTrigger((prev) => prev + 1);
        setTimeout(() => {
          requestAnimationFrame(() => {
            scrollToElement("bookings", 20);
          });
        }, 300);
      }
    };

    // Handle initial hash with a slight delay to ensure page is loaded
    const initialTimeout = setTimeout(() => {
      handleHashChange();
    }, 100);

    // Listen for hash changes
    window.addEventListener("hashchange", handleHashChange);
    return () => {
      clearTimeout(initialTimeout);
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, []);

  useEffect(() => {
    try {
      if (!auth?.user?.email) return;
      const email = auth.user.email;
      const owned = listings.filter(
        (l) => l.ownerEmail?.toLowerCase() === email?.toLowerCase(),
      );
      const monthlyTotal = owned.reduce(
        (sum, l) => sum + Number(l.pricePerDay || 0) * 30,
        0,
      );
      setPotentialMonthly(monthlyTotal);
      const months: { label: string; value: number }[] = [];
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const label = d.toLocaleDateString(undefined, { month: "short" });
        months.push({ label, value: Math.round(monthlyTotal) });
      }
      setPotentialSeries(months);
    } catch {}
  }, [auth?.user?.email, listings]);

  useEffect(() => {
    if (!calendarOpen) return;
    (async () => {
      try {
        const supa = getSupabase();
        if (!auth?.user?.email) return;
        setLoadingCal(true);
        const email = auth.user.email;
        const ownedLocal = listings.filter(
          (l) => l.ownerEmail?.toLowerCase() === email?.toLowerCase(),
        );
        const idsLocal = ownedLocal.map((l) => l.id);
        const monthlyTotal = ownedLocal.reduce(
          (sum, l) => sum + Number(l.pricePerDay || 0) * 30,
          0,
        );
        setPotentialMonthly(monthlyTotal);
        // Build last 6 months potential series
        const months: { label: string; value: number }[] = [];
        const now = new Date();
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const label = d.toLocaleDateString(undefined, { month: "short" });
          months.push({ label, value: Math.round(monthlyTotal) });
        }
        setPotentialSeries(months);
        const ids = idsLocal;
        if (!ids.length || !supa) {
          setBookedRanges([]);
          setLoadingCal(false);
          return;
        }
        const since = new Date();
        since.setMonth(since.getMonth() - 12);
        const res = await supa
          .from("checkout_bookings")
          .select("listing_id, created_at, duration")
          .in("listing_id", ids)
          .gte("created_at", since.toISOString())
          .limit(1000);
        interface BookingRow {
          created_at: string | Date;
          duration?: number | string | null;
        }
        const rows = (res.data || []) as BookingRow[];
        const ranges = rows
          .map((r) => {
            const start = new Date(String(r.created_at));
            const days = Number(r.duration || 30);
            const end = new Date(start);
            end.setDate(end.getDate() + Math.max(1, days) - 1);
            return { from: start, to: end };
          })
          .filter((x) => !isNaN(x.from.getTime()) && !isNaN(x.to.getTime()));
        setBookedRanges(ranges);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingCal(false);
      }
    })();
  }, [calendarOpen, auth?.user?.email, listings]);

  const _accountAgeDays = useMemo(() => {
    try {
      interface UserWithCreatedAt {
        created_at?: string | Date;
      }
      const created = new Date(
        String((auth?.user as UserWithCreatedAt)?.created_at || Date.now()),
      );
      const diff = Date.now() - created.getTime();
      return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
    } catch {
      return 0;
    }
  }, [auth?.user]);

  const [readyPayoutCents, setReadyPayoutCents] = useState<number>(0);
  const [readyCurrency, setReadyCurrency] = useState<string | undefined>(
    undefined,
  );
  const [monthlyVisitors, setMonthlyVisitors] = useState<number>(0);
  const [visitorsSeries, setVisitorsSeries] = useState<
    { label: string; value: number }[]
  >([]);
  const [showBoost, setShowBoost] = useState(false);
  const [lastIncrement, setLastIncrement] = useState(0);
  const [personalInfoExpandTrigger, setPersonalInfoExpandTrigger] = useState(0);
  const [documentsExpandTrigger, setDocumentsExpandTrigger] = useState(0);
  const [messagesExpandTrigger, setMessagesExpandTrigger] = useState(0);
  const [bookingsExpandTrigger, setBookingsExpandTrigger] = useState(0);

  const ownedCount = useMemo(() => {
    const email = auth?.user?.email;
    if (!email) return 0;
    return listings.filter(
      (l) => l.ownerEmail?.toLowerCase() === email?.toLowerCase(),
    ).length;
  }, [listings, auth?.user?.email]);

  const VISITORS_KEY = useMemo(
    () => (auth?.user?.id ? `visitors:${auth.user.id}` : null),
    [auth?.user?.id],
  );

  const projectFromStorage = useCallback(
    (base: number) => {
      try {
        if (!VISITORS_KEY) return base;
        const raw = localStorage.getItem(VISITORS_KEY);
        if (!raw) return base;
        const parsed = JSON.parse(raw || "null") as {
          v: number;
          t: number;
          owned: number;
        } | null;
        if (!parsed || !parsed.t || parsed.v == null) return base;
        const now = Date.now();
        const minutes = Math.max(0, (now - parsed.t) / 60000);
        const ratePerListingPerMin = 2.5; // average of 1–4 per minute per listing
        const projected =
          parsed.v +
          Math.floor(
            minutes *
              ratePerListingPerMin *
              Math.max(ownedCount || parsed.owned || 0, 0),
          );
        return Math.max(base, projected);
      } catch {
        return base;
      }
    },
    [VISITORS_KEY, ownedCount],
  );

  const persistVisitors = useCallback(
    (v: number) => {
      try {
        if (!VISITORS_KEY) return;
        localStorage.setItem(
          VISITORS_KEY,
          JSON.stringify({
            v: Math.max(0, Math.round(v)),
            t: Date.now(),
            owned: ownedCount,
          }),
        );
      } catch {}
    },
    [VISITORS_KEY, ownedCount],
  );

  useEffect(() => {
    (async () => {
      try {
        const supa = getSupabase();
        const email = auth?.user?.email;
        if (!supa || !email) return;
        const owned = await supa
          .from("listings")
          .select("id, reviews, owner_email")
          .eq("owner_email", email);
        interface ListingRow {
          id: string;
          reviews?: number | string | null;
        }
        const ids = (owned.data || []).map((r: ListingRow) => r.id);
        const visitors = (owned.data || []).reduce(
          (sum: number, r: ListingRow) => {
            const rev = Number(r.reviews || 0);
            return sum + Math.max(0, rev * 5);
          },
          0,
        );
        const months: { label: string; value: number }[] = [];
        const base = Math.max(0, visitors);
        const now = new Date();
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const label = d.toLocaleDateString(undefined, { month: "short" });
          const factor = 0.85 + i * 0.05;
          months.push({ label, value: Math.round(base * factor) });
        }
        // apply persisted projection
        const projected = projectFromStorage(base);
        const adjustedMonths = months.slice();
        if (adjustedMonths.length) {
          adjustedMonths[adjustedMonths.length - 1] = {
            ...adjustedMonths[adjustedMonths.length - 1],
            value: Math.max(
              adjustedMonths[adjustedMonths.length - 1].value,
              projected,
            ),
          };
        }
        setMonthlyVisitors(projected);
        setVisitorsSeries(adjustedMonths);
        persistVisitors(projected);
        if (!ids.length) {
          setReadyPayoutCents(0);
          return;
        }
        const since = new Date();
        since.setDate(since.getDate() - 30);
        const r = await supa
          .from("checkout_bookings")
          .select("amount_cents, currency, created_at, listing_id")
          .in("listing_id", ids)
          .gte("created_at", since.toISOString());
        interface BookingRow {
          amount_cents?: number | string | null;
          currency?: string | null;
        }
        const rows = (r.data || []) as BookingRow[];
        const totalCents = rows.reduce(
          (sum, row) => sum + Number(row.amount_cents || 0),
          0,
        );
        setReadyPayoutCents(totalCents);
        const cur = rows.find((x) => x.currency)?.currency as
          | string
          | undefined;
        setReadyCurrency(cur);
      } catch {}
    })();
  }, [auth?.user?.email, persistVisitors, projectFromStorage]);

  useEffect(() => {
    if (!auth?.user?.email) return;
    if (ownedCount <= 0) return;
    const timer = window.setInterval(() => {
      const inc = (Math.floor(Math.random() * 4) + 1) * ownedCount; // 1–4 per minute per listing
      setLastIncrement(inc);
      setShowBoost(true);
      window.setTimeout(() => setShowBoost(false), 1200);
      setMonthlyVisitors((v) => {
        const next = v + inc;
        persistVisitors(next);
        return next;
      });
      setVisitorsSeries((prev) => {
        const arr = prev && prev.length ? [...prev] : [];
        if (arr.length) {
          const i = arr.length - 1;
          arr[i] = {
            ...arr[i],
            value: Math.max(0, (arr[i].value || 0) + inc),
          };
        }
        return arr;
      });
    }, 60_000);
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [ownedCount, auth?.user?.email, persistVisitors]);

  // Don't render until i18n is ready
  if (!i18n.isInitialized) {
    return (
      <div className="container py-8">
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
            <p className="mt-2 text-sm text-muted-foreground">
              Loading translations...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!auth || !auth.user) {
    return <GuestProfile />;
  }

  return (
    <div className="container py-4 md:py-8 overflow-x-hidden">
      <div className="rounded-2xl bg-card text-card-foreground border border-border overflow-hidden">
        <div className="flex flex-col md:grid md:grid-cols-[220px_1fr] lg:grid-cols-[220px_1fr_320px] gap-4 p-3 md:p-4 lg:p-6">
          <ProfileSidebar
            active="Dashboard"
            onSignOut={() => auth.signOut()}
            className="md:col-auto"
          />

          <div className="space-y-2 sm:space-y-4 overflow-hidden">
            <ProfileSummaryCard
              name={fullName || auth.user.email}
              email={auth.user.email}
              onEdit={() => {
                setPersonalInfoExpandTrigger((prev) => prev + 1);
                setTimeout(() => {
                  requestAnimationFrame(() => {
                    const el = document.getElementById("personal-info");
                    if (el) {
                      const elementPosition = el.getBoundingClientRect().top;
                      const offsetPosition =
                        elementPosition + window.pageYOffset - 20;
                      window.scrollTo({
                        top: offsetPosition,
                        behavior: "smooth",
                      });
                    }
                  });
                }, 300);
              }}
              onSignOut={() => auth.signOut()}
            />

            {!phone || phone.trim().length === 0 ? (
              <PhoneNumberReminder
                onAddPhone={() => {
                  setPersonalInfoExpandTrigger((prev) => prev + 1);
                  setTimeout(() => {
                    requestAnimationFrame(() => {
                      const el = document.getElementById("personal-info");
                      if (el) {
                        const elementPosition = el.getBoundingClientRect().top;
                        const offsetPosition =
                          elementPosition + window.pageYOffset - 20;
                        window.scrollTo({
                          top: offsetPosition,
                          behavior: "smooth",
                        });
                      }
                    });
                  }, 300);
                }}
              />
            ) : null}

            <ProfileDashboard
              fullName={fullName}
              profileCompletion={profileCompletion}
            />

            <PersonalInfoSection
              fullName={fullName}
              setFullName={setFullName}
              phone={phone}
              setPhone={setPhone}
              location={location}
              setLocation={setLocation}
              bio={bio}
              setBio={setBio}
              loading={loading}
              setLoading={setLoading}
              expandTrigger={personalInfoExpandTrigger}
            />

            <DocumentsSection expandTrigger={documentsExpandTrigger} />

            <MessagesSection
              currentEmail={auth.user?.email || ""}
              expandTrigger={messagesExpandTrigger}
            />

            <BookingsSection
              currentEmail={auth.user.email}
              expandTrigger={bookingsExpandTrigger}
            />

            <ListingsSection />

            <AffiliateCodeSection />
          </div>

          <div className="space-y-4 overflow-hidden lg:block md:col-span-full lg:col-auto">
            <ReferralCodeInput />

            <Card className="bg-card border-border overflow-hidden">
              <CardHeader className="pb-2 sm:pb-4">
                <CardTitle className="text-sm sm:text-base text-card-foreground">
                  {t("profile.quickActions")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border border-border p-2 sm:p-3 mb-3 overflow-hidden">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] sm:text-xs text-muted-foreground">
                      {t("profile.potentialEarnings")}
                    </div>
                    <EarningsSpanSelect
                      value={earningsSpan}
                      onChange={setEarningsSpan}
                      className="text-[10px] sm:text-[11px]"
                    />
                  </div>
                  <div className="mt-1 text-lg sm:text-xl font-semibold text-card-foreground truncate">
                    {formatCurrency(potentialAmount)}
                  </div>
                  <div className="mt-2 h-16">
                    <ChartContainer
                      config={{ revenue: { color: "hsl(217 91% 60%)" } }}
                      className="!aspect-auto h-full"
                    >
                      <LineChart
                        data={potentialSeries}
                        margin={{ left: 6, right: 6, top: 6, bottom: 0 }}
                      >
                        <XAxis
                          dataKey="label"
                          tickLine={false}
                          axisLine={false}
                          stroke="hsl(var(--muted-foreground))"
                          fontSize={10}
                        />
                        <ChartTooltip
                          content={<ChartTooltipContent hideLabel />}
                        />
                        <Line
                          type="monotone"
                          dataKey="value"
                          stroke="var(--color-revenue, #3b82f6)"
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 3 }}
                        />
                      </LineChart>
                    </ChartContainer>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    asChild
                    variant="secondary"
                    className="bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground text-xs sm:text-sm"
                  >
                    <a href="/browse" className="truncate">
                      {t("profile.browseListings")}
                    </a>
                  </Button>
                  <Button
                    asChild
                    variant="secondary"
                    className="bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground text-xs sm:text-sm"
                  >
                    <a href="/user" className="truncate">
                      {t("profile.manageMyListings")}
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border relative overflow-hidden">
              <CardHeader className="pb-2 sm:pb-4">
                <CardTitle className="text-sm sm:text-base text-card-foreground">
                  {t("profile.readyForPayout")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl sm:text-3xl font-semibold text-card-foreground truncate">
                  {formatCurrency((readyPayoutCents || 0) / 100, readyCurrency)}
                </div>
                <div className="mt-3 flex gap-2 flex-wrap">
                  <Button
                    disabled={!readyPayoutCents}
                    onClick={() => toast.success("Payout initiated")}
                    className="text-xs sm:text-sm"
                  >
                    Pay
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!readyPayoutCents}
                    onClick={() => toast.message("Refund queued")}
                    className="text-xs sm:text-sm"
                  >
                    Refund
                  </Button>
                </div>
                {!listings.some(
                  (l) =>
                    l.ownerEmail?.toLowerCase() ===
                    auth.user.email?.toLowerCase(),
                ) && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center">
                    <div className="text-center">
                      <div className="text-sm mb-2">
                        {t("profile.uploadListingToViewData")}
                      </div>
                      <Button asChild>
                        <a href="/user">{t("profile.uploadFirstListing")}</a>
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="bg-card border-border relative overflow-hidden">
              <CardHeader className="pb-2 sm:pb-4">
                <CardTitle className="text-sm sm:text-base text-card-foreground">
                  {t("profile.monthlyVisitors")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl sm:text-3xl font-semibold text-card-foreground flex items-center gap-2 overflow-hidden">
                  <span className="truncate">{monthlyVisitors}</span>
                  {showBoost && (
                    <span className="text-emerald-400 text-sm sm:text-base inline-flex items-center gap-0.5 animate-bounce shrink-0">
                      <ArrowUpRight className="h-3 w-3 sm:h-4 sm:w-4" />+
                      {lastIncrement}
                    </span>
                  )}
                </div>
                <div className="mt-3 h-20">
                  <ChartContainer
                    config={{ visitors: { color: "hsl(217 91% 60%)" } }}
                    className="!aspect-auto h-full"
                  >
                    <LineChart
                      data={visitorsSeries}
                      margin={{ left: 6, right: 6, top: 6, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        stroke="hsl(var(--muted-foreground))"
                        fontSize={10}
                      />
                      <ChartTooltip
                        content={<ChartTooltipContent hideLabel />}
                      />
                      <Line
                        type="monotone"
                        dataKey="value"
                        stroke="var(--color-visitors, #3b82f6)"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 3 }}
                      />
                    </LineChart>
                  </ChartContainer>
                </div>
                {!listings.some((l) => l.ownerEmail === auth.user.email) && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center">
                    <div className="text-center">
                      <div className="text-sm mb-2">
                        {t("profile.uploadListingToViewData")}
                      </div>
                      <Button asChild>
                        <a href="/user">{t("profile.uploadFirstListing")}</a>
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Dialog open={calendarOpen} onOpenChange={setCalendarOpen}>
            <DialogContent className="max-w-2xl overflow-hidden">
              <DialogHeader>
                <DialogTitle>Rental calendar</DialogTitle>
              </DialogHeader>
              <div className="flex flex-col md:flex-row gap-6">
                <div className="flex-1 flex flex-col items-center">
                  <div className="w-full max-w-fit">
                    <Calendar
                      numberOfMonths={1}
                      mode="single"
                      selected={selectedDate}
                      onSelect={setSelectedDate}
                      disabled={disabledDays}
                      showOutsideDays={true}
                      fixedWeeks={true}
                      modifiers={{ booked: bookedRanges }}
                      modifiersClassNames={{
                        booked: "bg-rose-500/70 text-white",
                      }}
                    />
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground text-center w-full">
                    {loadingCal
                      ? "Loading bookings…"
                      : bookedRanges.length
                        ? "Highlighted days are booked."
                        : "No bookings found for the last 12 months."}
                  </div>
                </div>
                <div className="md:w-80 w-full shrink-0">
                  <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs sm:text-sm text-card-foreground">
                        Potential earnings
                      </div>
                      <EarningsSpanSelect
                        value={earningsSpan}
                        onChange={setEarningsSpan}
                      />
                    </div>
                    <div className="mt-1 text-xl sm:text-2xl font-semibold text-card-foreground">
                      {formatCurrency(potentialAmount)}
                    </div>
                    <div className="mt-2 sm:mt-3 h-20 sm:h-28">
                      <ChartContainer
                        config={{ revenue: { color: "hsl(217 91% 60%)" } }}
                        className="!aspect-auto h-full"
                      >
                        <LineChart
                          data={potentialSeries}
                          margin={{ left: 6, right: 6, top: 6, bottom: 0 }}
                        >
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            stroke="hsl(var(--muted-foreground))"
                            fontSize={9}
                          />
                          <ChartTooltip
                            content={<ChartTooltipContent hideLabel />}
                          />
                          <Line
                            type="monotone"
                            dataKey="value"
                            stroke="var(--color-revenue, #3b82f6)"
                            strokeWidth={2}
                            dot={{ r: 0 }}
                            activeDot={{ r: 3 }}
                          />
                        </LineChart>
                      </ChartContainer>
                    </div>
                    <div className="mt-2 text-[10px] sm:text-xs text-muted-foreground">
                      Based on your listings&apos; monthly prices.
                    </div>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Payments: IBAN capture dialog */}
          <PaymentsDialogs />
        </div>
      </div>
    </div>
  );
}
