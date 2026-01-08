import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Phone, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useState } from "react";

interface PhoneNumberReminderProps {
  onDismiss?: () => void;
  onAddPhone?: () => void;
  dismissible?: boolean;
}

export function PhoneNumberReminder({
  onDismiss,
  onAddPhone,
  dismissible = true,
}: PhoneNumberReminderProps) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(false);

  const handleDismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  const handleAddPhone = () => {
    onAddPhone?.();
  };

  if (dismissed) return null;

  return (
    <Alert
      variant="default"
      className="border-amber-500/50 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-100"
    >
      <Phone className="h-4 w-4 text-amber-600 dark:text-amber-400" />
      <div className="flex-1">
        <AlertTitle className="text-sm font-semibold">
          {t("profile.phoneReminderTitle")}
        </AlertTitle>
        <AlertDescription className="mt-1 text-sm">
          {t("profile.phoneReminderDescription")}
        </AlertDescription>
        <div className="mt-3 flex gap-2 flex-wrap">
          <Button
            size="sm"
            onClick={handleAddPhone}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            {t("profile.addPhoneNumber")}
          </Button>
          {dismissible && (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleDismiss}
              className="text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/30"
            >
              {t("common.later")}
            </Button>
          )}
        </div>
      </div>
      {dismissible && (
        <button
          onClick={handleDismiss}
          className="absolute right-4 top-4 text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-200"
          aria-label={t("common.close")}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </Alert>
  );
}
