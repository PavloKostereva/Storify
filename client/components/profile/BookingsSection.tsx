import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, Calendar } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { BookingsPanel } from "@/components/profile/BookingsPanel";

interface BookingsSectionProps {
  currentEmail: string;
  expandTrigger?: number;
}

export function BookingsSection({
  currentEmail,
  expandTrigger,
}: BookingsSectionProps) {
  const { t } = useTranslation();
  const [bookingsOpen, setBookingsOpen] = useState(false);

  // Expand section when expandTrigger changes
  useEffect(() => {
    if (expandTrigger !== undefined && expandTrigger > 0) {
      setBookingsOpen(true);
    }
  }, [expandTrigger]);

  // Save section state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("profile_bookingsOpen", String(bookingsOpen));
    } catch {}
  }, [bookingsOpen]);

  return (
    <Collapsible open={bookingsOpen} onOpenChange={setBookingsOpen}>
      <Card id="bookings" className="bg-card border-border">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-card-foreground flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            {t("profile.bookings")}
          </CardTitle>
          <button
            type="button"
            onClick={() => setBookingsOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
            aria-expanded={bookingsOpen}
            aria-controls="bookings-content"
          >
            <span>{bookingsOpen ? t("profile.hide") : t("common.view")}</span>
            {bookingsOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </CardHeader>
        <CollapsibleContent
          id="bookings-content"
          forceMount
          className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
          style={{
            ["--radix-accordion-content-height" as string]:
              "var(--radix-collapsible-content-height)",
          }}
        >
          <CardContent>
            <BookingsPanel currentEmail={currentEmail} />
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
