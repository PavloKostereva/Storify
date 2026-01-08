import { useFavorites } from "@/context/FavoritesContext";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Heart, Trash2, ExternalLink, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { formatCurrency } from "@/lib/currency";
import SecureImage from "@/components/ui/SecureImage";
import { cn } from "@/lib/utils";
import { listingPath } from "@shared/slug";

export default function Comparison() {
  const { t } = useTranslation();
  const {
    favorites,
    removeFromFavorites,
    clearFavorites,
    favoritesCount,
    loading,
    error: _error,
  } = useFavorites();

  if (favoritesCount === 0) {
    return (
      <div className="container py-4 sm:py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center py-8 sm:py-16">
            <Heart className="h-12 w-12 sm:h-16 sm:w-16 mx-auto text-muted-foreground mb-3 sm:mb-4" />
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-3 sm:mb-4">
              {t("comparison.emptyTitle")}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground mb-6 sm:mb-8 px-4">
              {t("comparison.emptyDescription")}
            </p>
            <Button asChild size="sm" className="sm:size-default">
              <Link to="/">{t("comparison.browseListings")}</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-4 sm:py-6 md:py-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4 sm:mb-6 md:mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-1 sm:mb-2">
              {t("comparison.title")}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              {t("comparison.subtitle", { count: favoritesCount })}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => clearFavorites()}
              disabled={loading}
              className="text-destructive hover:text-destructive text-xs sm:text-sm"
              size="sm"
            >
              <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />
              {t("comparison.clearAll")}
            </Button>
            <Button
              asChild
              size="sm"
              className="sm:size-default text-xs sm:text-sm"
            >
              <Link to="/">{t("comparison.addMore")}</Link>
            </Button>
          </div>
        </div>

        {/* Desktop: Table view */}
        <div className="hidden md:block bg-card border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    {t("comparison.listing")}
                  </th>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    {t("comparison.price")}
                  </th>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    {t("comparison.size")}
                  </th>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    {t("comparison.location")}
                  </th>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    {t("comparison.features")}
                  </th>
                  <th className="text-left p-4 font-medium text-muted-foreground">
                    {t("comparison.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {favorites.map((listing, index) => (
                  <tr
                    key={listing.id}
                    className={cn(
                      "border-t border-border hover:bg-muted/30 transition-colors",
                      index % 2 === 0 ? "bg-background" : "bg-muted/20",
                    )}
                  >
                    <td className="p-4">
                      <div className="flex items-start gap-3">
                        <div className="relative">
                          <SecureImage
                            src={listing.image}
                            alt={listing.title}
                            className="w-16 h-16 rounded-lg object-cover"
                          />
                          <Badge
                            variant="secondary"
                            className="absolute -top-2 -right-2 text-xs"
                          >
                            {listing.category === "private"
                              ? t("storage.private")
                              : t("storage.selfStorage")}
                          </Badge>
                        </div>
                        <div className="flex-1 min-w-0">
                          <Link
                            to={listingPath(listing.title, listing.id)}
                            className="hover:underline"
                          >
                            <h3 className="font-semibold text-foreground truncate">
                              {listing.title}
                            </h3>
                          </Link>
                          <p className="text-sm text-muted-foreground truncate">
                            {listing.subtitle}
                          </p>
                          {listing.badge && (
                            <Badge variant="outline" className="mt-1 text-xs">
                              {listing.badge}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="text-lg font-semibold text-foreground">
                        {formatCurrency(listing.pricePerDay * 30)}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {t("comparison.perMonth")}
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="flex items-center gap-1">
                        <span className="font-medium">
                          {listing.sqm
                            ? `${listing.sqm} m²`
                            : t("comparison.notSpecified")}
                        </span>
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm">
                        <MapPin className="h-4 w-4 text-muted-foreground" />
                        <span className="truncate max-w-32">
                          {listing.address ||
                            t("comparison.locationNotSpecified")}
                        </span>
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="text-sm text-muted-foreground">
                        {listing.features ? (
                          <span className="line-clamp-2">
                            {listing.features}
                          </span>
                        ) : (
                          t("comparison.noFeatures")
                        )}
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => removeFromFavorites(listing.id)}
                          disabled={loading}
                          className="text-destructive hover:text-destructive"
                        >
                          <Heart className="h-4 w-4 fill-current" />
                        </Button>
                        <Button size="sm" asChild>
                          <Link to={listingPath(listing.title, listing.id)}>
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile: Card view */}
        <div className="md:hidden space-y-3">
          {favorites.map((listing) => (
            <Card key={listing.id} className="bg-card border-border">
              <CardContent className="p-3 sm:p-4">
                <div className="flex gap-3 mb-3">
                  <div className="relative shrink-0">
                    <SecureImage
                      src={listing.image}
                      alt={listing.title}
                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg object-cover"
                    />
                    <Badge
                      variant="secondary"
                      className="absolute -top-1.5 -right-1.5 text-[10px] sm:text-xs"
                    >
                      {listing.category === "private"
                        ? t("storage.private")
                        : t("storage.selfStorage")}
                    </Badge>
                  </div>
                  <div className="flex-1 min-w-0">
                    <Link
                      to={listingPath(listing.title, listing.id)}
                      className="hover:underline"
                    >
                      <h3 className="font-semibold text-sm sm:text-base text-foreground truncate mb-1">
                        {listing.title}
                      </h3>
                    </Link>
                    <p className="text-xs sm:text-sm text-muted-foreground truncate mb-1">
                      {listing.subtitle}
                    </p>
                    {listing.badge && (
                      <Badge
                        variant="outline"
                        className="text-[10px] sm:text-xs"
                      >
                        {listing.badge}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-3 text-xs sm:text-sm">
                  <div>
                    <div className="text-muted-foreground mb-0.5">
                      {t("comparison.price")}
                    </div>
                    <div className="font-semibold text-foreground">
                      {formatCurrency(listing.pricePerDay * 30)}
                    </div>
                    <div className="text-[10px] sm:text-xs text-muted-foreground">
                      {t("comparison.perMonth")}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground mb-0.5">
                      {t("comparison.size")}
                    </div>
                    <div className="font-semibold text-foreground">
                      {listing.sqm
                        ? `${listing.sqm} m²`
                        : t("comparison.notSpecified")}
                    </div>
                  </div>
                </div>

                <div className="mb-3 text-xs sm:text-sm">
                  <div className="text-muted-foreground mb-0.5">
                    {t("comparison.location")}
                  </div>
                  <div className="flex items-center gap-1">
                    <MapPin className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground shrink-0" />
                    <span className="truncate">
                      {listing.address || t("comparison.locationNotSpecified")}
                    </span>
                  </div>
                </div>

                {listing.features && (
                  <div className="mb-3 text-xs sm:text-sm">
                    <div className="text-muted-foreground mb-0.5">
                      {t("comparison.features")}
                    </div>
                    <div className="text-foreground line-clamp-2">
                      {listing.features}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2 border-t border-border">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => removeFromFavorites(listing.id)}
                    disabled={loading}
                    className="text-destructive hover:text-destructive flex-1 text-xs sm:text-sm"
                  >
                    <Heart className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2 fill-current" />
                    {t("common.delete")}
                  </Button>
                  <Button
                    size="sm"
                    asChild
                    className="flex-1 text-xs sm:text-sm"
                  >
                    <Link to={listingPath(listing.title, listing.id)}>
                      <ExternalLink className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />
                      {t("common.view")}
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {favoritesCount > 1 && (
          <div className="mt-4 sm:mt-6 md:mt-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
            <Card>
              <CardHeader className="pb-2 px-3 sm:px-6 pt-3 sm:pt-6">
                <CardTitle className="text-xs sm:text-sm text-muted-foreground">
                  {t("comparison.priceRange")}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
                <div className="text-xl sm:text-2xl font-bold">
                  {formatCurrency(
                    Math.min(...favorites.map((l) => l.pricePerDay * 30)),
                  )}{" "}
                  -{" "}
                  {formatCurrency(
                    Math.max(...favorites.map((l) => l.pricePerDay * 30)),
                  )}
                </div>
                <div className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {t("comparison.perMonth")}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2 px-3 sm:px-6 pt-3 sm:pt-6">
                <CardTitle className="text-xs sm:text-sm text-muted-foreground">
                  {t("comparison.sizeRange")}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
                <div className="text-xl sm:text-2xl font-bold">
                  {Math.min(...favorites.map((l) => l.sqm || 0))} -{" "}
                  {Math.max(...favorites.map((l) => l.sqm || 0))} m²
                </div>
                <div className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {t("comparison.areaRange")}
                </div>
              </CardContent>
            </Card>

            <Card className="sm:col-span-2 md:col-span-1">
              <CardHeader className="pb-2 px-3 sm:px-6 pt-3 sm:pt-6">
                <CardTitle className="text-xs sm:text-sm text-muted-foreground">
                  {t("comparison.totalListings")}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
                <div className="text-xl sm:text-2xl font-bold">
                  {favoritesCount}
                </div>
                <div className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {t("comparison.inComparison")}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
