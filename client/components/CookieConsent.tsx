import { useEffect, useState } from "react";
import { Cookie, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CookieConsent() {
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    // Check if user has already made a choice
    const consent = localStorage.getItem("cookie-consent");
    if (!consent) {
      // Show banner after a short delay
      setTimeout(() => setShowBanner(true), 1000);
    }
  }, []);

  const handleAccept = () => {
    localStorage.setItem("cookie-consent", "accepted");
    setShowBanner(false);

    // Enable Google Analytics
    interface WindowWithGtag extends Window {
      gtag?: (
        command: string,
        action: string,
        params: { analytics_storage: string },
      ) => void;
    }
    if (typeof window !== "undefined") {
      const win = window as WindowWithGtag;
      if (win.gtag) {
        win.gtag("consent", "update", {
          analytics_storage: "granted",
        });
      }
    }
  };

  const handleDecline = () => {
    localStorage.setItem("cookie-consent", "declined");
    setShowBanner(false);

    // Disable Google Analytics
    interface WindowWithGtag extends Window {
      gtag?: (
        command: string,
        action: string,
        params: { analytics_storage: string },
      ) => void;
    }
    if (typeof window !== "undefined") {
      const win = window as WindowWithGtag;
      if (win.gtag) {
        win.gtag("consent", "update", {
          analytics_storage: "denied",
        });
      }
    }
  };

  const handleClose = () => {
    setShowBanner(false);
  };

  if (!showBanner) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[9999] animate-in slide-in-from-bottom-5 duration-700 pointer-events-none">
      <div className="relative backdrop-blur-xl bg-background/95 dark:bg-slate-900/95 border-t border-border/50 shadow-2xl pointer-events-auto">
        {/* Gradient accent */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500" />

        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
            {/* Icon */}
            <div className="flex-shrink-0">
              <div className="bg-gradient-to-br from-blue-500 to-purple-600 p-2 rounded-lg">
                <Cookie className="h-4 w-4 text-white" />
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-sm text-muted-foreground">
                We use cookies to improve your experience and analyze site
                traffic.
              </p>
            </div>

            {/* Buttons */}
            <div className="flex gap-2 w-full sm:w-auto sm:flex-shrink-0">
              <Button
                onClick={handleAccept}
                size="sm"
                className="flex-1 sm:flex-none bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white shadow-lg hover:shadow-xl transition-all duration-300"
              >
                Accept
              </Button>
              <Button
                onClick={handleDecline}
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-none hover:bg-muted/50 transition-all duration-300"
              >
                Decline
              </Button>
              <button
                onClick={handleClose}
                className="text-muted-foreground hover:text-foreground hover:rotate-90 transition-all duration-300 px-2"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
