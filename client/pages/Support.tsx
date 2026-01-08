import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";

export default function Support() {
  const { t } = useTranslation();
  return (
    <div className="container py-6 sm:py-10 overflow-x-hidden">
      <div className="mx-auto max-w-2xl px-2 sm:px-4">
        <Card className="bg-card/90 overflow-hidden">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-xl sm:text-2xl">
              {t("support.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 sm:space-y-5 text-xs sm:text-sm p-4 sm:p-6">
            <p>{t("support.description")}</p>
            <div className="space-y-2">
              <div>
                <span className="font-medium">{t("support.email")}</span>{" "}
                <a href="mailto:support@boxbox.com" className="underline">
                  support@boxbox.com
                </a>
              </div>
              <div>
                <span className="font-medium">{t("support.responseTime")}</span>{" "}
                {t("support.responseTimeValue")}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 pt-2">
              <Link to="/">
                <Button
                  variant="outline"
                  className="text-xs sm:text-sm w-full sm:w-auto"
                >
                  {t("support.backToHome")}
                </Button>
              </Link>
              <a href="mailto:support@boxbox.com" className="w-full sm:w-auto">
                <Button className="text-xs sm:text-sm w-full">
                  {t("support.emailSupport")}
                </Button>
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
