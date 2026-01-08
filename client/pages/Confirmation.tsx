import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useSearchParams, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { AutoChatEnsurer } from "@/components/AutoChatEnsurer";
import { useListings } from "@/stores/useListingsStore";
import { useApiQuery, useApiMutation } from "@/hooks/useApiQuery";

interface BookingData {
  confirmationNumber?: string;
  title?: string;
  listingId?: string;
  locationText?: string;
  amountTotal?: number;
  currency?: string;
  email?: string;
  ownerEmail?: string;
  duration?: number;
  cycle?: string;
  created?: string;
  [key: string]: unknown;
}

function formatCurrencyMinor(amount: number | null, currency: string | null) {
  if (!amount) return null;
  try {
    const cur = (currency || "USD").toUpperCase();
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: cur,
    }).format(amount / 100);
  } catch {
    return `$${(amount / 100).toFixed(2)}`;
  }
}

function formatCycleValue(cycle: string | null | undefined) {
  if (!cycle) return "—";
  // If it's an ISO date, show local date only
  try {
    // Date.parse handles many formats; ensure it's a valid date
    const parsed = Date.parse(cycle);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toLocaleDateString();
    }
    return String(cycle);
  } catch {
    return String(cycle);
  }
}

export default function Confirmation() {
  const [params] = useSearchParams();
  const auth = useAuth();
  const { refreshListings, clearAllCaches } = useListings();
  const sessionId = params.get("session_id");

  // Load booking data with React Query
  const {
    data: bookingData,
    isLoading: queryLoading,
    error: queryError,
  } = useApiQuery<BookingData>(
    ["booking", sessionId],
    `/booking?session_id=${encodeURIComponent(sessionId || "")}`,
    {
      enabled: !!sessionId,
      retry: 1,
    },
  );

  const [data, setData] = useState<BookingData | null>(null);
  const loading = queryLoading;
  const error = queryError
    ? queryError instanceof Error
      ? queryError.message
      : "Failed to load booking"
    : null;

  // Claim booking mutation
  const claimBookingMutation = useApiMutation<
    { ok: boolean },
    {
      session_id: string;
      email: string;
      title: string | null;
      listingId: string | null;
      locationText: string | null;
    }
  >("/booking/claim", "POST");

  // Ensure conversation mutation
  const ensureConversationMutation = useApiMutation<
    { ok: boolean },
    { bookingId: string; buyerEmail: string }
  >("/ensure/conversation", "POST");

  const notifyMutation = useApiMutation<
    { ok: boolean },
    {
      userEmail: string;
      subject: string;
      message: string;
      meta: { sessionId: string; confirmationNumber: string };
    }
  >("/notify", "POST");

  const manualWebhookTriggerMutation = useApiMutation<
    { ok: boolean },
    {
      confirmationNumber: string;
      customerEmail: string;
      customerName: string;
      listingId: string | null;
    }
  >("/manual-webhook-trigger", "POST");

  // Update data when bookingData changes
  useEffect(() => {
    if (bookingData) {
      setData(bookingData);
    } else if (bookingData === null && !loading) {
      // If bookingData is explicitly null (not loading), set data to null
      setData(null);
    }
  }, [bookingData, loading]);

  // Claim booking and create conversation when data is loaded
  useEffect(() => {
    if (!data || !auth?.user?.email || !sessionId) return;

    const claimAndCreateConversation = async () => {
      try {
        // Claim booking
        await claimBookingMutation.mutateAsync({
          session_id: sessionId,
          email: auth.user.email!,
          title: data.title || null,
          listingId: data.listingId || null,
          locationText: data.locationText || null,
        });

        // Create conversation if confirmation number exists
        if (data.confirmationNumber) {
          try {
            await ensureConversationMutation.mutateAsync({
              bookingId: data.confirmationNumber,
              buyerEmail: auth.user.email!,
            });
          } catch (convError) {
            console.warn("Could not ensure conversation:", convError);
          }
        }

        // Store in localStorage
        try {
          localStorage.setItem(
            "open_conversation_hint",
            JSON.stringify({
              booking_id: data.confirmationNumber || null,
              listing_id: data.listingId || null,
            }),
          );
        } catch {}
      } catch (err) {
        console.error("Error claiming booking:", err);
      }
    };

    claimAndCreateConversation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, auth?.user?.email, sessionId]);

  // Persist a local fallback copy so Profile can display even if DB/RLS hides it
  useEffect(() => {
    if (!data || !sessionId) return;

    try {
      const key = "myBookingsLocal";
      const prev = JSON.parse(localStorage.getItem(key) || "[]");
      const entry = {
        confirmation_number: data.confirmationNumber || null,
        listing_id: data.listingId || null,
        title: data.title || null,
        location_text: data.locationText || null,
        amount_cents: data.amountTotal ?? null,
        currency: data.currency || null,
        created_at: data.created || new Date().toISOString(),
        duration: data.duration || null,
        cycle: data.cycle || null,
        email: (auth?.user?.email || data.email || null) as string | null,
      };
      const filtered = Array.isArray(prev)
        ? prev.filter(
            (b: BookingData) =>
              b && b.confirmation_number !== entry.confirmation_number,
          )
        : [];
      const updated = [entry, ...filtered].slice(0, 50);
      localStorage.setItem(key, JSON.stringify(updated));

      // Trigger storage event to update other components
      window.dispatchEvent(
        new StorageEvent("storage", {
          key,
          newValue: JSON.stringify(updated),
          oldValue: localStorage.getItem(key),
        }),
      );
    } catch (e) {
      console.error("Failed to save booking to localStorage:", e);
    }

    // Fallback: send confirmation email here (webhook-free) once per session_id
    try {
      const sentKey = `email_sent_${sessionId}`;
      const already = localStorage.getItem(sentKey);
      if (!already && data && data.email) {
        (async () => {
          try {
            // Calculate rental dates based on cycle and duration
            const startDate = new Date();
            const durationDays = Number(data.duration || 1); // duration is already in days from frontend
            const cycle = String(data.cycle || "monthly").toLowerCase();

            // Calculate how many periods this represents
            let daysInCycle = 30; // default to monthly
            switch (cycle) {
              case "daily":
                daysInCycle = 1;
                break;
              case "weekly":
                daysInCycle = 7;
                break;
              case "monthly":
                daysInCycle = 30;
                break;
              case "quarterly":
                daysInCycle = 90;
                break;
              case "yearly":
              case "annual":
                daysInCycle = 365;
                break;
              default:
                daysInCycle = 30; // fallback to monthly
            }

            // For quarterly bookings, show 3 monthly periods
            const numberOfPeriods =
              cycle === "quarterly"
                ? 3
                : Math.round(durationDays / daysInCycle);
            const endDate = new Date(
              startDate.getTime() + durationDays * 24 * 60 * 60 * 1000,
            );

            const subject = `Your storage booking is confirmed · ${data.confirmationNumber || "N/A"}`;
            const lines = [
              `Dear Customer,`,
              ``,
              `Your storage unit booking has been confirmed! Payment was successful.`,
              ``,
              `📋 BOOKING DETAILS:`,
              `Confirmation #: ${data.confirmationNumber || "N/A"}`,
              `Storage Unit: ${data.title || data.listingId || "N/A"}`,
              `Location: ${data.locationText || "N/A"}`,
              ``,
              `📅 RENTAL PERIOD:`,
              `Start Date: ${startDate.toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`,
              `End Date: ${endDate.toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}`,
              `Duration: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
              `Rental Type: ${cycle.charAt(0).toUpperCase() + cycle.slice(1)}`,
              ``,
              `💰 PAYMENT BREAKDOWN:`,
              `Rental Period: ${numberOfPeriods} ${numberOfPeriods === 1 ? cycle : `${cycle}s`}`,
              `Rate per monthly: ${
                data.amountTotal && numberOfPeriods > 0
                  ? new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: (data.currency || "USD").toUpperCase(),
                    }).format(data.amountTotal / 100 / numberOfPeriods)
                  : "N/A"
              }`,
              `Quantity: ${numberOfPeriods} monthlys`,
              `Insurance: ${
                data.amountTotal && numberOfPeriods > 0
                  ? new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: (data.currency || "USD").toUpperCase(),
                    }).format((data.amountTotal / 100) * 0.03125) // ~3.125% insurance
                  : "N/A"
              }`,
              `Subtotal: ${
                data.amountTotal
                  ? new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: (data.currency || "USD").toUpperCase(),
                    }).format(data.amountTotal / 100)
                  : "N/A"
              }`,
              `Total Amount: ${
                data.amountTotal
                  ? new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: (data.currency || "USD").toUpperCase(),
                    }).format(data.amountTotal / 100)
                  : "N/A"
              }`,
              ``,
              `💳 MONTHLY PAYMENT:`,
              `You will be charged ${
                data.amountTotal && numberOfPeriods > 0
                  ? new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: (data.currency || "USD").toUpperCase(),
                    }).format(data.amountTotal / 100 / numberOfPeriods)
                  : "N/A"
              } per month for ${numberOfPeriods} months`,
              ``,
              `💬 COMMUNICATION:`,
              `You can communicate with the storage owner through the chat system in your account.`,
              ``,
              `📧 INVOICE:`,
              `We will email your invoice to this address automatically.`,
              ``,
              `Thank you for choosing our storage service!`,
              ``,
              `Best regards,`,
              `BoxBox Storage Team`,
            ]
              .filter(Boolean)
              .join("\n");
            try {
              await notifyMutation.mutateAsync({
                userEmail: data.email,
                subject,
                message: lines,
                meta: {
                  sessionId,
                  confirmationNumber: data.confirmationNumber || null,
                },
              });
              localStorage.setItem(sentKey, "1");

              // Fallback: Send owner email if webhook didn't work
              try {
                await manualWebhookTriggerMutation.mutateAsync({
                  confirmationNumber: data.confirmationNumber || null,
                  customerEmail: data.email || "",
                  customerName: "Customer",
                  listingId: data.listingId || null,
                });
              } catch (e) {
                console.warn("Fallback owner email failed:", e);
              }
            } catch (e) {
              console.warn("Email sending failed:", e);
            }
          } catch (e) {
            console.warn("Email sending failed:", e);
          }
        })();
      }
    } catch (e) {
      console.warn("Email notification setup failed:", e);
    }
  }, [
    data,
    sessionId,
    auth?.user?.email,
    notifyMutation,
    manualWebhookTriggerMutation,
  ]);

  // Refresh listings after successful booking
  useEffect(() => {
    if (data && !loading) {
      try {
        clearAllCaches();
        refreshListings();
      } catch (refreshError) {
        console.warn("Failed to refresh listings:", refreshError);
      }
    }
  }, [data, loading, clearAllCaches, refreshListings]);

  const total = useMemo(
    () =>
      formatCurrencyMinor(data?.amountTotal ?? null, data?.currency ?? null),
    [data],
  );
  const locationText = data?.locationText || "";
  const formattedCycle = formatCycleValue(data?.cycle);

  return (
    <div className="container py-6 sm:py-10 overflow-x-hidden">
      {/* Auto-create chat for this booking */}
      {data && (
        <AutoChatEnsurer
          listingId={data.listingId || ""}
          ownerEmail={data.ownerEmail || "unknown@example.com"}
          title={data.title || ""}
          bookingId={data.confirmationNumber || undefined}
        />
      )}

      <div className="mx-auto max-w-2xl px-2 sm:px-4">
        <Card className="bg-card/90 overflow-hidden">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-xl sm:text-2xl">
              {loading
                ? "Confirming your payment…"
                : error
                  ? "Payment confirmed (details unavailable)"
                  : "Booking confirmed"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            {loading ? (
              <div className="text-xs sm:text-sm text-muted-foreground">
                Please wait while we retrieve your booking details.
              </div>
            ) : error ? (
              <div className="text-xs sm:text-sm text-red-500">{error}</div>
            ) : !data ? (
              <div className="text-xs sm:text-sm text-muted-foreground">
                No booking data available.
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                <div>
                  <div className="text-xs sm:text-sm text-muted-foreground">
                    Confirmation number
                  </div>
                  <div className="text-lg sm:text-xl font-semibold tracking-wide break-all">
                    {data.confirmationNumber || "N/A"}
                  </div>
                </div>
                <Separator />
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
                  <div className="overflow-hidden">
                    <div className="text-xs sm:text-sm text-muted-foreground">
                      Listing
                    </div>
                    <div className="font-medium text-sm sm:text-base break-words">
                      {data.title ||
                        (data.listingId
                          ? `Listing ${data.listingId}`
                          : "Listing unknown")}
                    </div>
                  </div>
                  <div className="overflow-hidden">
                    <div className="text-xs sm:text-sm text-muted-foreground">
                      Total paid
                    </div>
                    <div className="font-medium text-sm sm:text-base truncate">
                      {total ?? "—"}
                    </div>
                  </div>
                  <div className="overflow-hidden">
                    <div className="text-xs sm:text-sm text-muted-foreground">
                      Duration
                    </div>
                    <div className="font-medium text-sm sm:text-base">
                      {data.duration ? `${data.duration} day(s)` : "—"}
                    </div>
                  </div>
                  <div className="overflow-hidden">
                    <div className="text-xs sm:text-sm text-muted-foreground">
                      Billing cycle
                    </div>
                    <div className="font-medium text-sm sm:text-base truncate">
                      {formattedCycle || "—"}
                    </div>
                  </div>
                  <div className="sm:col-span-2 overflow-hidden">
                    <div className="text-xs sm:text-sm text-muted-foreground">
                      Location
                    </div>
                    <div className="mt-1 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
                      <div
                        className="truncate font-medium text-sm sm:text-base w-full sm:flex-1"
                        title={locationText}
                      >
                        {locationText || "—"}
                      </div>
                      {locationText ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(locationText);
                              toast.success("Copied to clipboard");
                            } catch {
                              toast.error("Failed to copy");
                            }
                          }}
                          className="text-xs sm:text-sm shrink-0"
                        >
                          Copy
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
                <Separator />
                <div className="rounded-md bg-muted/30 p-2 sm:p-3 text-xs sm:text-sm text-muted-foreground">
                  An invoice will be emailed directly to{" "}
                  <span className="break-all">
                    {data.email || "your address"}
                  </span>
                  . Keep this confirmation number for your records.
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
                  <Link to="/">
                    <Button variant="outline" className="text-xs sm:text-sm">
                      Back to home
                    </Button>
                  </Link>
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4">
                    <a
                      href="mailto:support@boxbox.com"
                      className="text-xs sm:text-sm underline"
                    >
                      Email support
                    </a>
                    <Link
                      to="/support"
                      className="text-xs sm:text-sm underline"
                    >
                      Customer support page
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
