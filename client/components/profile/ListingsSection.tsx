import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, Package } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { formatCurrency } from "@/lib/currency";
import { useAuth } from "@/context/AuthContext";
import { useListings } from "@/stores/useListingsStore";

const MAX_TITLE_LENGTH = 50;

function ListingRow({
  listing: l,
  t,
}: {
  listing: {
    id: string;
    title: string;
    category?: string;
    pricePerDay?: number;
  };
  t: (key: string) => string;
}) {
  const [showFullTitle, setShowFullTitle] = useState(false);
  const isLongTitle = l.title.length > MAX_TITLE_LENGTH;

  return (
    <tr className="border-t border-border">
      <td className="py-2 pr-2 text-foreground max-w-[150px] sm:max-w-[200px]">
        <div className="break-words">
          <div className="break-words">
            {showFullTitle || !isLongTitle
              ? l.title
              : `${l.title.slice(0, MAX_TITLE_LENGTH)}...`}
          </div>
          {isLongTitle && (
            <button
              type="button"
              onClick={() => setShowFullTitle(!showFullTitle)}
              className="text-xs text-primary hover:underline mt-0.5 block"
            >
              {showFullTitle ? t("common.showLess") : t("common.showMore")}
            </button>
          )}
        </div>
      </td>
      <td className="py-2 pr-2 text-muted-foreground whitespace-nowrap">
        {l.category ?? "self-storage"}
      </td>
      <td className="py-2 pr-2 tabular-nums text-muted-foreground whitespace-nowrap">
        {formatCurrency((l.pricePerDay || 0) * 30)}
      </td>
    </tr>
  );
}

export function ListingsSection() {
  const { t } = useTranslation();
  const auth = useAuth();
  const { listings } = useListings();
  const [listingsOpen, setListingsOpen] = useState(false);

  const myListingsCount = useMemo(() => {
    const email = auth?.user?.email;
    if (!email) return 0;
    return listings.filter((l) => l.ownerEmail === email).length;
  }, [listings, auth?.user?.email]);

  // Save section state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("profile_listingsOpen", String(listingsOpen));
    } catch {}
  }, [listingsOpen]);

  return (
    <Collapsible open={listingsOpen} onOpenChange={setListingsOpen}>
      <Card className="bg-card border-border">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-card-foreground flex items-center gap-2">
            <Package className="h-5 w-5" />
            {t("profile.listings")}
          </CardTitle>
          <button
            type="button"
            onClick={() => setListingsOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
            aria-expanded={listingsOpen}
            aria-controls="listings-content"
          >
            <span>{listingsOpen ? t("profile.hide") : t("common.view")}</span>
            {listingsOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </CardHeader>
        <CollapsibleContent
          id="listings-content"
          forceMount
          className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
          style={{
            ["--radix-accordion-content-height" as string]:
              "var(--radix-collapsible-content-height)",
          }}
        >
          <CardContent>
            {myListingsCount === 0 ? (
              <div className="py-8 sm:py-12 flex flex-col items-center justify-center text-center">
                <div className="rounded-full bg-muted/50 p-4 sm:p-6 mb-4 sm:mb-6">
                  <Package className="h-8 w-8 sm:h-12 sm:w-12 text-muted-foreground" />
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-card-foreground mb-2 sm:mb-3">
                  {t("profile.noListingsTitle")}
                </h3>
                <p className="text-sm sm:text-base text-muted-foreground mb-6 sm:mb-8 max-w-md px-4">
                  {t("profile.noListingsDescription")}
                </p>
                <Button size="default" className="px-6 sm:px-8" asChild>
                  <a href="/user">{t("profile.addFirstListing")}</a>
                </Button>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto -mx-2 px-2">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="py-2 pr-2 whitespace-nowrap">
                          {t("profile.title")}
                        </th>
                        <th className="py-2 pr-2 whitespace-nowrap">
                          {t("profile.type")}
                        </th>
                        <th className="py-2 pr-2 whitespace-nowrap">
                          {t("profile.monthly")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {listings
                        .filter((l) => l.ownerEmail === auth?.user?.email)
                        .slice(0, 5)
                        .map((l) => (
                          <ListingRow key={l.id} listing={l} t={t} />
                        ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="bg-white/10 text-white hover:bg-white/15"
                    asChild
                  >
                    <a href="/user">{t("profile.openMyListings")}</a>
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
