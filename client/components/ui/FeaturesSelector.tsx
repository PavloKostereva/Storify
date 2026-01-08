import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslation } from "react-i18next";

const AVAILABLE_FEATURES = [
  "Climate controlled",
  "24/7 access",
  "Lockers",
  "Cold storage",
  "Insurance available",
  "Secure facility",
  "Temperature controlled",
  "Indoor",
  "Outdoor",
  "Drive-up access",
  "Video surveillance",
  "On-site manager",
  "Fire protection",
  "Pest control",
  "Loading dock",
  "Elevator access",
  "Ground floor",
  "Upper floor",
  "Garage",
  "Warehouse",
  "Container storage",
  "Mobile app access",
  "Online payment",
  "Auto-pay available",
  "Short-term rental",
  "Long-term rental",
  "Monthly discounts",
  "First month free",
  "No deposit",
  "Flexible terms",
  "Moving supplies",
  "Packing services",
  "Dolly/cart available",
  "Wide aisles",
  "High ceilings",
  "Well-lit",
  "Gated community",
  "Access code",
  "Key card access",
  "Alarm system",
  "Motion sensors",
] as const;

// First 6 features shown by default, rest in "show more"
const INITIAL_FEATURES_COUNT = 6;
const PRIMARY_FEATURES = AVAILABLE_FEATURES.slice(0, INITIAL_FEATURES_COUNT);
const _ADDITIONAL_FEATURES = AVAILABLE_FEATURES.slice(INITIAL_FEATURES_COUNT);

export type Feature = (typeof AVAILABLE_FEATURES)[number];

interface FeaturesSelectorProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  className?: string;
}

/**
 * FeaturesSelector component for selecting multiple storage features.
 * Features are stored as a comma-separated string for backend compatibility.
 */
export function FeaturesSelector({
  value,
  onChange,
  label = "Features",
  className,
}: FeaturesSelectorProps) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = React.useState(false);

  // Parse comma-separated string to array
  const selectedFeatures = React.useMemo(() => {
    if (!value || value.trim() === "") return [];
    return value
      .split(",")
      .map((f) => f.trim())
      .filter((f) => f.length > 0);
  }, [value]);

  const toggleFeature = (feature: Feature) => {
    const isSelected = selectedFeatures.includes(feature);
    let newFeatures: string[];

    if (isSelected) {
      // Remove feature
      newFeatures = selectedFeatures.filter((f) => f !== feature);
    } else {
      // Add feature
      newFeatures = [...selectedFeatures, feature];
    }

    // Convert back to comma-separated string
    onChange(newFeatures.join(", "));
  };

  const visibleFeatures = showAll ? AVAILABLE_FEATURES : PRIMARY_FEATURES;

  return (
    <div className={cn("space-y-2", className)}>
      <Label>{label}</Label>
      <div
        className="grid gap-2 md:flex md:flex-wrap"
        style={{
          gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
        }}
      >
        {visibleFeatures.map((feature) => {
          const isSelected = selectedFeatures.includes(feature);
          return (
            <Button
              key={feature}
              type="button"
              variant={isSelected ? "default" : "outline"}
              size="sm"
              onClick={() => toggleFeature(feature)}
              className={cn(
                "text-xs h-8 w-full md:w-auto md:flex-shrink-0",
                isSelected && "bg-primary text-primary-foreground",
              )}
            >
              {feature}
            </Button>
          );
        })}
        {!showAll && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAll(true)}
            className="text-xs h-8 w-full md:w-auto md:flex-shrink-0"
          >
            {t("common.seeMore")}
            <ChevronDown className="ml-1 h-3 w-3" />
          </Button>
        )}
        {showAll && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAll(false)}
            className="text-xs h-8 w-full md:w-auto md:flex-shrink-0"
          >
            {t("common.showLess")}
            <ChevronUp className="ml-1 h-3 w-3" />
          </Button>
        )}
      </div>
      {selectedFeatures.length > 0 && (
        <div className="text-xs text-muted-foreground mt-2">
          Selected: {selectedFeatures.join(", ")}
        </div>
      )}
    </div>
  );
}
