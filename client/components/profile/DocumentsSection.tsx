import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { getSupabase } from "@/lib/supabase";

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
  try {
    const parsed = Date.parse(cycle);
    if (!Number.isNaN(parsed)) return new Date(parsed).toLocaleDateString();
    return String(cycle);
  } catch {
    return String(cycle);
  }
}

interface DocumentsSectionProps {
  expandTrigger?: number;
}

interface BookingDocument {
  confirmation_number?: string;
  listing_id?: string;
  title?: string;
  location_text?: string;
  amount_cents?: number;
  currency?: string;
  created_at?: string;
  duration?: number;
  cycle?: string;
  email?: string;
  [key: string]: unknown;
}

export function DocumentsSection({ expandTrigger }: DocumentsSectionProps) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [docs, setDocs] = useState<BookingDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<BookingDocument | null>(null);
  const [documentsOpen, setDocumentsOpen] = useState(false);

  // Expand section when expandTrigger changes
  useEffect(() => {
    if (expandTrigger !== undefined && expandTrigger > 0) {
      setDocumentsOpen(true);
    }
  }, [expandTrigger]);

  // Save section state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("profile_documentsOpen", String(documentsOpen));
    } catch {}
  }, [documentsOpen]);

  // Load documents
  useEffect(() => {
    (async () => {
      try {
        setDocsLoading(true);
        const supa = getSupabase();
        const email = auth?.user?.email;
        let rows: BookingDocument[] = [];
        if (supa && email) {
          const r = await supa
            .from("checkout_bookings")
            .select(
              "confirmation_number, listing_id, title, location_text, amount_cents, currency, created_at, duration, cycle, email",
            )
            .eq("email", email.toLowerCase())
            .order("created_at", { ascending: false })
            .limit(5);

          if (r.error) {
            console.error("Error loading recent bookings:", r.error);
          } else {
            rows = (r.data || []) as BookingDocument[];
          }
        }

        // Fallback to localStorage if no server data
        if (!rows || !rows.length) {
          try {
            const local = JSON.parse(
              localStorage.getItem("myBookingsLocal") || "[]",
            );
            const mine = Array.isArray(local)
              ? local.filter(
                  (x: BookingDocument) =>
                    !auth?.user?.email || x.email === auth?.user?.email,
                )
              : [];
            if (mine.length > 0) {
              rows = mine;
            }
          } catch (e) {
            console.error("Error loading from localStorage:", e);
          }
        }
        setDocs(rows || []);
      } catch (e) {
        console.error("Exception loading recent bookings:", e);
        setDocs([]);
      } finally {
        setDocsLoading(false);
      }
    })();
  }, [auth?.user?.email]);

  return (
    <>
      <Collapsible open={documentsOpen} onOpenChange={setDocumentsOpen}>
        <Card id="documents" className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-card-foreground flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {t("profile.documents")}
            </CardTitle>
            <button
              type="button"
              onClick={() => setDocumentsOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
              aria-expanded={documentsOpen}
              aria-controls="documents-content"
            >
              <span>
                {documentsOpen ? t("profile.hide") : t("common.view")}
              </span>
              {documentsOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </CardHeader>
          <CollapsibleContent
            id="documents-content"
            forceMount
            className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
            style={{
              ["--radix-accordion-content-height" as string]:
                "var(--radix-collapsible-content-height)",
            }}
          >
            <CardContent>
              {docsLoading ? (
                <div className="text-sm text-muted-foreground">Loading…</div>
              ) : docs && docs.length ? (
                <div className="space-y-3">
                  {docs.slice(0, 3).map((d) => (
                    <div
                      key={d.confirmation_number}
                      className="flex items-center justify-between text-sm"
                    >
                      <div className="truncate">
                        <div className="font-medium truncate">
                          {d.title || d.listing_id || "Listing"}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {new Date(d.created_at).toLocaleString()} · #
                          {d.confirmation_number}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedDoc(d);
                          setDocOpen(true);
                        }}
                      >
                        View
                      </Button>
                    </div>
                  ))}
                  <div className="mt-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="bg-white/10 text-white hover:bg-white/15"
                      onClick={() => {
                        setSelectedDoc(docs[0]);
                        setDocOpen(true);
                      }}
                    >
                      Open last confirmation
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">
                  {t("profile.noDocumentsYet")}
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <Dialog open={docOpen} onOpenChange={setDocOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Booking confirmed</DialogTitle>
          </DialogHeader>
          {selectedDoc ? (
            <div className="space-y-5">
              <div>
                <div className="text-sm text-muted-foreground">
                  Confirmation number
                </div>
                <div className="text-xl font-semibold tracking-wide">
                  {selectedDoc.confirmation_number}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-sm text-muted-foreground">Listing</div>
                  <div className="font-medium">
                    {selectedDoc.title ||
                      (selectedDoc.listing_id
                        ? `Listing ${selectedDoc.listing_id}`
                        : "Listing unknown")}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">
                    Total paid
                  </div>
                  <div className="font-medium">
                    {formatCurrencyMinor(
                      selectedDoc.amount_cents ?? null,
                      selectedDoc.currency ?? null,
                    ) || "—"}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Duration</div>
                  <div className="font-medium">
                    {selectedDoc.duration
                      ? `${selectedDoc.duration} day(s)`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">
                    Billing cycle
                  </div>
                  <div className="font-medium">
                    {formatCycleValue(selectedDoc.cycle)}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-sm text-muted-foreground">Location</div>
                  <div className="mt-1 flex items-center gap-3">
                    <div
                      className="truncate font-medium"
                      title={selectedDoc.location_text || ""}
                    >
                      {selectedDoc.location_text || "—"}
                    </div>
                    {selectedDoc.location_text ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              selectedDoc.location_text,
                            );
                            // toast.success("Copied to clipboard");
                          } catch {
                            // toast.error("Failed to copy");
                          }
                        }}
                      >
                        Copy
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="rounded-md bg-muted/30 p-3 text-sm text-muted-foreground">
                An invoice will be emailed directly to{" "}
                {selectedDoc.email || "your address"}. Keep this confirmation
                number for your records.
              </div>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">No selection</div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
