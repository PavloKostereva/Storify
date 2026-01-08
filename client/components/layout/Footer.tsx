import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export default function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="border-t">
      <div className="container py-6 sm:py-8 md:py-10">
        <div className="grid gap-6 sm:gap-8 grid-cols-1 md:grid-cols-3">
          <div className="space-y-2 sm:space-y-3 md:col-span-1">
            <div className="flex items-center gap-2">
              <div className="h-6 w-6 rounded-md bg-gradient-to-br from-violet-500 to-fuchsia-500" />
              <span className="font-bold text-base sm:text-lg">BoxBox</span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-sm leading-relaxed">
              {t("footer.description")}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 md:col-span-2">
            <div className="text-xs sm:text-sm text-muted-foreground">
              <p className="font-semibold text-foreground mb-2 sm:mb-3">
                {t("footer.explore")}
              </p>
              <ul className="space-y-1.5 sm:space-y-2">
                <li>
                  <Link
                    to="/browse"
                    className="hover:text-foreground transition-colors block"
                  >
                    {t("navigation.listings")}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/how-it-works"
                    className="hover:text-foreground transition-colors block"
                  >
                    {t("navigation.howItWorks")}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/support"
                    className="hover:text-foreground transition-colors block"
                  >
                    {t("footer.support")}
                  </Link>
                </li>
              </ul>
            </div>
            <div className="text-xs sm:text-sm text-muted-foreground">
              <p className="font-semibold text-foreground mb-2 sm:mb-3">
                {t("footer.legal")}
              </p>
              <ul className="space-y-1.5 sm:space-y-2">
                <li>
                  <Link
                    to="/terms"
                    className="hover:text-foreground transition-colors block"
                  >
                    {t("footer.terms")}
                  </Link>
                </li>
                <li>
                  <a
                    href="#"
                    className="hover:text-foreground transition-colors block"
                  >
                    {t("footer.privacy")}
                  </a>
                </li>
                <li>
                  <a
                    href="mailto:support@boxbox.com"
                    className="hover:text-foreground transition-colors block"
                  >
                    {t("footer.emailSupport")}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
      <div className="border-t">
        <div className="container py-4 sm:py-5 md:py-6">
          <p className="text-[10px] sm:text-xs text-muted-foreground text-center sm:text-left leading-relaxed">
            © {new Date().getFullYear()} BoxBoxDotCom Inc. & BXB OÜ.{" "}
            {t("footer.allRightsReserved")}.
          </p>
        </div>
      </div>
    </footer>
  );
}
