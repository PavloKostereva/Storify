import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// Declare Termly global
declare global {
  interface Window {
    Termly?: {
      init: () => void;
    };
  }
}

export default function Terms() {
  const { t } = useTranslation();
  const DEFAULT_TERMS_PDF =
    "https://cdn.builder.io/o/assets%2Fb7f6308b83a249ee864a89c93f415cd8%2Fe9603673935b4bd7a83f7726d3b397c1?alt=media&token=d0f562d0-3310-43ba-81da-2d7d234d5036&apiKey=b7f6308b83a249ee864a89c93f415cd8";
  const [, setTermsUrl] = useState<string | null>(DEFAULT_TERMS_PDF);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/terms.pdf", { method: "HEAD" });
        if (r && r.ok) setTermsUrl("/terms.pdf");
      } catch {
        // Ignore fetch errors
      }
    })();
  }, []);

  const downloadPrivacyPdf = () => {
    // Simply download the static PDF file
    const link = document.createElement("a");
    link.href = "/privacy-policy.pdf";
    link.download = "privacy-policy.pdf";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success("Privacy Policy PDF downloaded!");
  };

  return (
    <div className="container py-6 sm:py-10 overflow-x-hidden">
      <div className="max-w-3xl px-2 sm:px-4">
        <h1 className="text-xl sm:text-2xl font-bold mb-3 sm:mb-4">
          {t("terms.title")}
        </h1>
        <p className="text-sm text-muted-foreground mb-6">
          {t("terms.description")}
        </p>

        {/* PDF Download Button */}
        <div className="mb-6">
          <Button onClick={downloadPrivacyPdf} className="gap-2">
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            {t("terms.viewFullTerms")}
          </Button>
        </div>

        {/* Terms of Service Card */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">Terms of Service</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h3 className="text-base font-semibold mb-2">
                {t("terms.acceptance")}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("terms.acceptanceText")}
              </p>
            </div>
            <div>
              <h3 className="text-base font-semibold mb-2">
                {t("terms.payments")}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("terms.paymentsText")}
              </p>
            </div>
            <div>
              <h3 className="text-base font-semibold mb-2">
                {t("terms.liability")}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("terms.liabilityText")}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Privacy Policy Card */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">Privacy Policy</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              Our privacy policy explains how we collect, use, and protect your
              personal information.
            </p>

            <Button variant="outline" asChild className="gap-2">
              <a
                href="https://app.termly.io/policy-viewer/policy.html?policyUUID=859e6dbb-c039-4070-a443-be4dfec26e1b"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                  />
                </svg>
                View Full Privacy Policy
              </a>
            </Button>
          </CardContent>
        </Card>

        {/* Bottom Navigation */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <Button variant="outline" asChild className="gap-2">
            <a href="/">
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M10 19l-7-7m0 0l7-7m-7 7h18"
                />
              </svg>
              {t("terms.backToMarketplace")}
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
