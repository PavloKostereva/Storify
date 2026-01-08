import { useEffect, useMemo, useState, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { AutoChatEnsurer } from "@/components/AutoChatEnsurer";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getStripe } from "@/lib/stripe";
import type { Listing } from "@/stores/useListingsStore";
import { formatCurrency } from "@/lib/currency";
import { Link } from "react-router-dom";
import SecureImage from "@/components/ui/SecureImage";
import { listingPath } from "@shared/slug";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { PhoneNumberReminder } from "@/components/profile/PhoneNumberReminder";
import { useApiMutation } from "@/hooks/useApiQuery";

export function CheckoutDialog({
  open,
  onOpenChange,
  listing,
  similar = [],
  startDate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  listing: Listing;
  similar?: Listing[];
  startDate?: Date;
}) {
  const auth = useAuth();
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [selectedListing, setSelectedListing] = useState<Listing>(listing);
  useEffect(() => {
    setSelectedListing(listing);
    setStep(1);
    setShowFullTitle(false);
    setShowFullSubtitle(false);

    // Check if user is trying to book their own listing and close dialog if so
    if (auth?.user?.email && listing.ownerEmail) {
      const userEmail = auth.user.email.toLowerCase().trim();
      const ownerEmail = listing.ownerEmail.toLowerCase().trim();
      if (userEmail === ownerEmail) {
        toast.error(
          "You cannot book your own listing. Please choose a different storage.",
        );
        onOpenChange(false);
        return;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.id, auth?.user?.email, listing.ownerEmail]);
  const [cycle, setCycle] = useState<"monthly" | "quarterly" | "yearly">(
    "monthly",
  );
  const [duration, setDuration] = useState(30);
  const [autoRenew, setAutoRenew] = useState(true);
  const [addInsurance, setAddInsurance] = useState(false);
  const [paying, setPaying] = useState(false);
  const [fullName, setFullName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [countryCity, setCountryCity] = useState("");
  const [discountCode, setDiscountCode] = useState("");
  const [customerType, setCustomerType] = useState<"private" | "company">(
    "private",
  );
  const [companyName, setCompanyName] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [userProfilePhone, setUserProfilePhone] = useState<string>("");
  const [loadingProfilePhone, setLoadingProfilePhone] = useState(true);
  const [showFullTitle, setShowFullTitle] = useState(false);
  const [showFullSubtitle, setShowFullSubtitle] = useState(false);

  const MAX_TITLE_LENGTH = 60;
  const MAX_SUBTITLE_LENGTH = 60;

  // Auto-populate email from authenticated user
  useEffect(() => {
    if (auth?.user?.email) {
      setUserEmail(auth.user.email);
    }
  }, [auth?.user?.email]);

  // Load user phone from profile
  useEffect(() => {
    const loadPhone = async () => {
      if (!auth?.user?.id) {
        setLoadingProfilePhone(false);
        return;
      }
      try {
        const supa = getSupabase();
        if (!supa) {
          setLoadingProfilePhone(false);
          return;
        }
        const { data } = await supa
          .from("profiles")
          .select("phone")
          .eq("id", auth.user.id)
          .maybeSingle();
        interface ProfileData {
          phone?: string;
        }
        setUserProfilePhone((data as ProfileData | null)?.phone || "");
      } catch (e) {
        console.error("Error loading phone:", e);
      } finally {
        setLoadingProfilePhone(false);
      }
    };
    loadPhone();
  }, [auth?.user?.id]);

  const cycles = [
    { id: "monthly", label: t("home.monthly"), days: 30 },
    { id: "quarterly", label: t("home.quarterly"), days: 90 },
    { id: "yearly", label: t("home.yearly"), days: 365 },
  ] as const;

  const _monthlyPrice = useMemo(
    () => selectedListing.pricePerDay * 30,
    [selectedListing.pricePerDay],
  );

  const total = useMemo(
    () => Math.max(1, duration) * selectedListing.pricePerDay,
    [selectedListing.pricePerDay, duration],
  );

  const insuranceAmount = useMemo(
    () => Math.round(total * 0.1 * 10) / 10,
    [total],
  );
  const cycleShort = useMemo(
    () =>
      cycle === "monthly"
        ? "month"
        : cycle === "quarterly"
          ? "quarter"
          : "year",
    [cycle],
  );

  const isPrivateProperty = selectedListing.category === "private";
  const transactionFee = useMemo(
    () => (isPrivateProperty ? total * 0.15 : 0),
    [total, isPrivateProperty],
  );

  const totalWithInsurance = useMemo(
    () => (addInsurance ? total + insuranceAmount : total),
    [total, addInsurance, insuranceAmount],
  );

  const totalWithFees = useMemo(
    () => totalWithInsurance + transactionFee,
    [totalWithInsurance, transactionFee],
  );

  const chargeCents = useMemo(
    () => Math.max(Math.round(totalWithFees * 100), 100),
    [totalWithFees],
  );
  const chargeDisplay = useMemo(() => chargeCents / 100, [chargeCents]);
  const nextRenewal = useMemo(() => {
    const now = new Date();
    const d = new Date(now);
    d.setDate(now.getDate() + duration);
    return d.toLocaleDateString();
  }, [duration]);

  const isStartDateValid = useMemo(() => {
    if (!startDate) return true; // Allow no date selection
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return startDate >= today;
  }, [startDate]);

  // Check if user is trying to book their own listing
  const isOwnListing = useMemo(() => {
    if (!auth?.user?.email || !selectedListing.ownerEmail) return false;
    return (
      auth.user.email.toLowerCase().trim() ===
      selectedListing.ownerEmail.toLowerCase().trim()
    );
  }, [auth?.user?.email, selectedListing.ownerEmail]);

  interface CheckoutRequest {
    listingId: string;
    title: string;
    location_text: string;
    duration: number;
    cycle: string;
    amount_cents: number;
    insurance_cents: number;
    insurance_enabled: string;
    email: string;
    full_name: string;
    phone: string;
    country_city: string;
    discount_code: string;
    customerType: string;
    companyName: string;
    vatNumber: string;
    start_date: string | null;
    category: string;
    type: string;
  }

  interface CheckoutResponse {
    id?: string;
    url?: string;
    error?: string;
    message?: string;
  }

  const createCheckoutMutation = useApiMutation<
    CheckoutResponse,
    CheckoutRequest
  >("/create-checkout-session", "POST");

  const createSession = useCallback(async () => {
    if (!userProfilePhone || userProfilePhone.trim().length === 0) {
      toast.error(t("profile.phoneRequiredForBooking"));
      return;
    }
    setPaying(true);
    try {
      const data = await createCheckoutMutation.mutateAsync({
        listingId: selectedListing.id,
        title: selectedListing.title,
        location_text:
          selectedListing.address || selectedListing.subtitle || "",
        duration,
        cycle,
        amount_cents: chargeCents,
        insurance_cents: addInsurance ? Math.round(insuranceAmount * 100) : 0,
        insurance_enabled: addInsurance ? "1" : "0",
        email: userEmail,
        full_name: fullName,
        phone: phoneNumber,
        country_city: countryCity,
        discount_code: discountCode,
        customerType,
        companyName,
        vatNumber,
        start_date: startDate ? startDate.toISOString() : null,
        category: selectedListing.category,
        type: selectedListing.category,
      });

      if (data && (data.id || data.url)) {
        try {
          if (data.id) {
            const stripe = await getStripe();
            await stripe.redirectToCheckout({
              sessionId: data.id,
            });
            return;
          }
        } catch (e) {
          console.warn("Stripe.js redirect failed, falling back to URL", e);
        }
        if (data.url) {
          window.location.href = data.url;
        } else {
          toast.error("Checkout session created but no redirect available");
          setPaying(false);
        }
      } else {
        toast.error(
          "Failed to start Stripe Checkout: " +
            (data?.error || "Unknown error"),
        );
        setPaying(false);
      }
    } catch (e: unknown) {
      const error = e instanceof Error ? e : new Error(String(e));
      toast.error("Stripe checkout request failed: " + error.message);
      setPaying(false);
    }
  }, [
    userProfilePhone,
    createCheckoutMutation,
    selectedListing,
    duration,
    cycle,
    chargeCents,
    addInsurance,
    insuranceAmount,
    userEmail,
    fullName,
    phoneNumber,
    countryCity,
    discountCode,
    customerType,
    companyName,
    vatNumber,
    startDate,
    t,
  ]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-xl max-h-[85svh] sm:max-h-[90vh] overflow-y-auto p-3 sm:p-6 rounded-lg">
        {/* Auto-create chat for this listing */}
        <AutoChatEnsurer
          listingId={selectedListing.id}
          ownerEmail={selectedListing.ownerEmail || "unknown@example.com"}
          title={selectedListing.title}
        />

        <div className="grid gap-6">
          <DialogHeader>
            <DialogTitle>{t("home.checkout")}</DialogTitle>
            <DialogDescription>
              {step === 1 && t("home.selectStartDate")}
              {step === 2 && "Enter payment details to complete your booking."}
              {step === 3 && "You're all set!"}
            </DialogDescription>
            {isOwnListing && (
              <div className="mt-2 rounded-md bg-yellow-500/10 border border-yellow-500/20 p-3 text-sm text-yellow-600 dark:text-yellow-400">
                ⚠️ You cannot book your own listing. Please choose a different
                storage.
              </div>
            )}
            {startDate && (
              <div
                className={`mt-2 text-sm ${isStartDateValid ? "text-muted-foreground" : "text-red-500"}`}
              >
                {t("home.startDate")}: {startDate.toLocaleDateString()}
                {!isStartDateValid && (
                  <span className="ml-2">({t("home.selectFutureDate")})</span>
                )}
              </div>
            )}
          </DialogHeader>

          {!loadingProfilePhone &&
          (!userProfilePhone || userProfilePhone.trim().length === 0) ? (
            <PhoneNumberReminder
              dismissible={false}
              onAddPhone={() => {
                onOpenChange(false);
                window.location.href = "/profile";
              }}
            />
          ) : null}

          <div className="flex items-start gap-3 sm:gap-4">
            <SecureImage
              src={selectedListing.image}
              alt=""
              className="h-14 w-14 sm:h-16 sm:w-16 rounded-md object-cover flex-shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="break-words">
                <p className="font-medium text-sm sm:text-base break-words">
                  {showFullTitle ||
                  selectedListing.title.length <= MAX_TITLE_LENGTH
                    ? selectedListing.title
                    : `${selectedListing.title.slice(0, MAX_TITLE_LENGTH)}...`}
                </p>
                {selectedListing.title.length > MAX_TITLE_LENGTH && (
                  <button
                    type="button"
                    onClick={() => setShowFullTitle(!showFullTitle)}
                    className="text-xs text-primary hover:underline mt-0.5"
                  >
                    {showFullTitle
                      ? t("common.showLess")
                      : t("common.showMore")}
                  </button>
                )}
              </div>
              <div className="break-words mt-0.5">
                <p className="text-sm text-muted-foreground break-words">
                  {showFullSubtitle ||
                  !selectedListing.subtitle ||
                  selectedListing.subtitle.length <= MAX_SUBTITLE_LENGTH
                    ? selectedListing.subtitle
                    : `${selectedListing.subtitle.slice(0, MAX_SUBTITLE_LENGTH)}...`}
                </p>
                {selectedListing.subtitle &&
                  selectedListing.subtitle.length > MAX_SUBTITLE_LENGTH && (
                    <button
                      type="button"
                      onClick={() => setShowFullSubtitle(!showFullSubtitle)}
                      className="text-xs text-primary hover:underline mt-0.5"
                    >
                      {showFullSubtitle
                        ? t("common.showLess")
                        : t("common.showMore")}
                    </button>
                  )}
              </div>
            </div>

            <div className="text-right text-sm text-muted-foreground flex-shrink-0 whitespace-nowrap">
              {formatCurrency(selectedListing.pricePerDay * 30)}/m²
            </div>
          </div>

          {similar && similar.length && step === 1 ? (
            <div className="mt-2">
              <div className="mb-2 text-sm font-semibold">
                Other offers from the same provider
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {similar.slice(0, 8).map((s) => (
                  <button
                    key={s.id}
                    className={cn(
                      "h-9 sm:h-10 rounded-md border px-2 sm:px-3 text-xs sm:text-sm font-medium text-center",
                      selectedListing.id === s.id
                        ? "border-primary bg-primary/5"
                        : "bg-card/10",
                    )}
                    onClick={() => {
                      setSelectedListing(s);
                      setStep(1);
                    }}
                    title={`${s.sqm ? s.sqm + " m²" : "Unit"} — ${formatCurrency(s.pricePerDay * 30)}`}
                    aria-label={s.sqm ? `${s.sqm} m²` : "Unit size"}
                  >
                    {s.sqm ? `${s.sqm} m²` : "Unit"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-2 text-xs">
            <div
              className={cn(
                "h-2 w-full rounded-full",
                step >= 1 ? "bg-primary" : "bg-muted",
              )}
            />
            <div
              className={cn(
                "h-2 w-full rounded-full",
                step >= 2 ? "bg-primary" : "bg-muted",
              )}
            />
            <div
              className={cn(
                "h-2 w-full rounded-full",
                step >= 3 ? "bg-primary" : "bg-muted",
              )}
            />
          </div>

          {step === 1 && (
            <div className="grid gap-4">
              <div>
                <Label className="text-sm">{t("home.billingCycle")}</Label>
                <RadioGroup
                  value={cycle}
                  onValueChange={(v: string) => {
                    if (
                      v === "monthly" ||
                      v === "quarterly" ||
                      v === "yearly"
                    ) {
                      setCycle(v);
                      const found = cycles.find((c) => c.id === v);
                      if (found) setDuration(found.days);
                    }
                  }}
                  className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
                >
                  {cycles.map((opt) => (
                    <label
                      key={opt.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm",
                        cycle === opt.id && "border-primary bg-primary/5",
                      )}
                    >
                      <RadioGroupItem value={opt.id} />
                      {opt.label}{" "}
                      <span className="ml-auto text-xs text-muted-foreground">
                        {opt.days} days
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label>Auto‑renew</Label>
                  <div className="mt-2 flex items-center justify-between rounded-md border p-2 sm:p-3">
                    <span className="text-[11px] sm:text-sm text-muted-foreground">
                      Renews on {nextRenewal}.{" "}
                      {cycle === "monthly"
                        ? "Monthly plans auto‑renew."
                        : "Cancel anytime."}
                    </span>
                    <Switch
                      checked={cycle === "monthly" ? true : autoRenew}
                      onCheckedChange={(v) =>
                        setAutoRenew(cycle === "monthly" ? true : v)
                      }
                      disabled={cycle === "monthly"}
                    />
                  </div>
                  <div className="mt-2">
                    <Button asChild variant="secondary" className="w-full h-12">
                      <Link
                        to={listingPath(
                          selectedListing.title,
                          selectedListing.id,
                        )}
                      >
                        View listing details
                      </Link>
                    </Button>
                  </div>
                </div>

                <div>
                  <Label>{t("home.firstCharge")}</Label>
                  <div className="mt-2 rounded-md border bg-muted/30 p-2 sm:p-3">
                    <div className="font-semibold">
                      {formatCurrency(totalWithFees)}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] sm:text-xs text-muted-foreground">
                      <div>Base: {formatCurrency(total)}</div>
                      <div>
                        Per month:{" "}
                        {formatCurrency(selectedListing.pricePerDay * 30)}
                      </div>
                    </div>
                    {isPrivateProperty && transactionFee > 0 && (
                      <div className="mt-2 flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground">
                        <div>Including transaction fee</div>
                        <div className="text-muted-foreground">
                          Private property
                        </div>
                      </div>
                    )}
                    <div className="mt-3">
                      <div className="mt-0 flex items-center justify-between rounded-md border p-2 sm:p-3">
                        <div>
                          <div className="font-medium">
                            {t("home.addInsurance")}
                          </div>
                          <div
                            className="text-[11px] sm:text-xs text-muted-foreground"
                            title={`10% of base price (${formatCurrency(total)})`}
                          >
                            {formatCurrency(insuranceAmount)}
                          </div>
                        </div>
                        <Switch
                          checked={addInsurance}
                          onCheckedChange={(v) => setAddInsurance(Boolean(v))}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] sm:text-xs text-muted-foreground">
                <span>
                  Secure checkout • Subscription bills per {cycleShort}
                </span>
                <span>
                  {formatCurrency(selectedListing.pricePerDay * 30)} per month
                </span>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="h-10 sm:h-11 px-3 sm:px-4"
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    if (isOwnListing) {
                      toast.error(
                        "You cannot book your own listing. Please choose a different storage.",
                      );
                      return;
                    }
                    setStep(2);
                  }}
                  disabled={!isStartDateValid || isOwnListing}
                  className="h-10 sm:h-11 px-3 sm:px-4"
                >
                  {t("common.continue")}
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label htmlFor="fullName">{t("home.fullName")}</Label>
                  <Input
                    id="fullName"
                    name="fullName"
                    autoComplete="name"
                    placeholder="Alex Doe"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="email">{t("home.email")}</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={userEmail}
                    readOnly
                    className="bg-muted cursor-not-allowed"
                    title="Email cannot be changed - using your account email"
                  />
                </div>
                <div>
                  <Label htmlFor="phone">{t("home.phone")}</Label>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+1 555 000 1111"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="countryCity">Country & City</Label>
                  <Input
                    id="countryCity"
                    name="countryCity"
                    autoComplete="address-level2"
                    placeholder="Germany, Hannover"
                    value={countryCity}
                    onChange={(e) => setCountryCity(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="discount">Discount code (optional)</Label>
                  <Input
                    id="discount"
                    name="discount"
                    autoComplete="off"
                    placeholder="DISCOUNT20"
                    value={discountCode}
                    onChange={(e) => setDiscountCode(e.target.value)}
                  />
                </div>

                <div className="col-span-2 mt-2">
                  <Label>{t("home.bookingAs")}</Label>
                  <div className="mt-2 flex items-center gap-3">
                    <Button
                      size="sm"
                      variant={
                        customerType === "private" ? undefined : "outline"
                      }
                      onClick={() => setCustomerType("private")}
                    >
                      Private
                    </Button>
                    <Button
                      size="sm"
                      variant={
                        customerType === "company" ? undefined : "outline"
                      }
                      onClick={() => setCustomerType("company")}
                    >
                      Company
                    </Button>
                  </div>
                </div>

                {customerType === "company" ? (
                  <>
                    <div>
                      <Label htmlFor="companyName">
                        {t("home.companyName")}
                      </Label>
                      <Input
                        id="companyName"
                        name="companyName"
                        autoComplete="organization"
                        placeholder="Acme Corp"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="vat">{t("home.vatNumber")}</Label>
                      <Input
                        id="vat"
                        name="vat"
                        autoComplete="off"
                        placeholder="VAT123456"
                        value={vatNumber}
                        onChange={(e) => setVatNumber(e.target.value)}
                      />
                    </div>
                  </>
                ) : null}
              </div>
              <Separator />
              <div className="flex items-center justify-between text-sm">
                <span>{t("home.totalDue")}</span>
                <span className="font-semibold">
                  {formatCurrency(chargeDisplay)}
                  {chargeCents > Math.round(totalWithFees * 100) ? (
                    <span className="ml-1 text-xs text-muted-foreground">
                      (min)
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="grid gap-2">
                <div className="mt-2">
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <div className="font-medium">{t("home.acceptTerms")}</div>
                      <div className="text-xs text-muted-foreground">
                        By completing your payment, you accept our{" "}
                        <a href="/terms" className="underline">
                          Terms of Service
                        </a>
                        .
                      </div>
                    </div>
                    <Switch
                      checked={acceptedTerms}
                      onCheckedChange={(v) => setAcceptedTerms(Boolean(v))}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button
                    onClick={() => {
                      if (isOwnListing) {
                        toast.error(
                          "You cannot book your own listing. Please choose a different storage.",
                        );
                        return;
                      }
                      createSession();
                    }}
                    disabled={paying || !acceptedTerms || isOwnListing}
                  >
                    {paying
                      ? "Processing…"
                      : `Start subscription (${formatCurrency(totalWithFees)}/${cycleShort})`}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid place-items-center gap-4 py-6 text-center">
              <div className="grid size-16 place-items-center rounded-full bg-primary/10">
                <Check className="size-7 text-primary" />
              </div>
              <h3 className="text-xl font-semibold">Subscription started</h3>
              <p className="max-w-sm text-sm text-muted-foreground">
                You&apos;ve subscribed to {selectedListing.title} on a{" "}
                {cycleShort}ly cycle ({duration} days).{" "}
                {autoRenew || cycle === "monthly"
                  ? ` Next renewal on ${nextRenewal}.`
                  : " Auto‑renew is off."}
              </p>
              <Button onClick={() => onOpenChange(false)}>
                {t("common.close")}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
