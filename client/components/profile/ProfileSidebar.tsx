import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  FileText,
  CreditCard,
  Calendar,
  User,
  MessageSquare,
  Heart,
  Sun,
  Moon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/ThemeContext";

type Item = {
  label: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: () => void;
};

interface ProfileSidebarProps {
  className?: string;
  active?: string;
  onSignOut?: () => void;
}

export function ProfileSidebar({
  className,
  active = "Dashboard",
  onSignOut: _onSignOut,
}: ProfileSidebarProps) {
  const { t, i18n } = useTranslation();
  const { theme, setTheme, actualTheme: _actualTheme } = useTheme();

  if (!i18n.isInitialized) {
    return (
      <aside className="rounded-xl bg-card text-card-foreground p-3 md:p-4 border border-border">
        <div className="text-sm text-muted-foreground">Loading...</div>
      </aside>
    );
  }

  const toggleTheme = () => {
    if (theme === "light") {
      setTheme("dark");
    } else {
      setTheme("light");
    }
  };

  const main: Item[] = [
    { label: t("profile.dashboard"), href: "/profile", icon: LayoutDashboard },
    {
      label: t("profile.documents"),
      href: "/profile#documents",
      icon: FileText,
    },
    {
      label: t("profile.payments"),
      href: "/profile#payments",
      icon: CreditCard,
    },
    { label: t("profile.calendar"), href: "/profile#calendar", icon: Calendar },
    {
      label: t("profile.myProfile"),
      href: "/profile#personal-info",
      icon: User,
    },
    {
      label: t("profile.messages"),
      href: "/profile#messages",
      icon: MessageSquare,
    },
    { label: t("profile.bookings"), href: "/profile#bookings", icon: Calendar },
    { label: t("profile.comparison"), href: "/comparison", icon: Heart },
  ];
  const secondary: Item[] = [
    {
      label:
        theme === "dark" ? t("profile.themeDark") : t("profile.themeLight"),
      icon: theme === "dark" ? Sun : Moon,
      action: toggleTheme,
    },
  ];

  return (
    <>
      <aside
        className={
          "md:hidden rounded-lg bg-card text-card-foreground border border-border overflow-hidden " +
          (className || "")
        }
      >
        <nav className="flex gap-1.5 p-2 overflow-x-auto scrollbar-hide">
          {main.map((item) => (
            <Button
              key={item.label}
              variant={active === item.label ? "default" : "ghost"}
              size="sm"
              className="shrink-0 h-8 px-2 text-[10px] sm:text-xs whitespace-nowrap"
              asChild={!!item.href}
              onClick={item.action}
            >
              {item.href ? (
                <a href={item.href} className="flex items-center gap-1">
                  <item.icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[60px] truncate">{item.label}</span>
                </a>
              ) : (
                <span className="flex items-center gap-1">
                  <item.icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[60px] truncate">{item.label}</span>
                </span>
              )}
            </Button>
          ))}
          <Button
            key="favourite-mobile"
            variant="ghost"
            size="sm"
            className="shrink-0 h-8 px-2 text-[10px] sm:text-xs whitespace-nowrap"
            asChild
          >
            <a href="/comparison" className="flex items-center gap-1">
              <span className="max-w-[60px] truncate">
                {t("profile.comparison")}
              </span>
            </a>
          </Button>
          <div className="h-6 w-px bg-border mx-0.5 shrink-0" />
          {secondary.map((item) => (
            <Button
              key={item.label}
              variant="ghost"
              size="sm"
              className="shrink-0 h-8 px-2 text-[10px] sm:text-xs whitespace-nowrap"
              asChild={!!item.href}
              onClick={item.action}
            >
              {item.href ? (
                <a href={item.href} className="flex items-center gap-1">
                  <item.icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[60px] truncate">{item.label}</span>
                </a>
              ) : (
                <span className="flex items-center gap-1">
                  <item.icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[60px] truncate">{item.label}</span>
                </span>
              )}
            </Button>
          ))}
        </nav>
      </aside>

      <aside
        className={
          "hidden md:block rounded-xl bg-card text-card-foreground p-3 md:p-4 border border-border " +
          (className || "")
        }
      >
        <nav className="space-y-2">
          {main.map((item) => (
            <Button
              key={item.label}
              variant={active === item.label ? "default" : "ghost"}
              className="w-full justify-start"
              asChild={!!item.href}
              onClick={item.action}
            >
              {item.href ? (
                <a href={item.href}>
                  <item.icon className="mr-2 h-4 w-4" />
                  {item.label}
                </a>
              ) : (
                <>
                  <item.icon className="mr-2 h-4 w-4" />
                  {item.label}
                </>
              )}
            </Button>
          ))}
          <div className="border-t pt-2 mt-2">
            {secondary.map((item) => (
              <Button
                key={item.label}
                variant="ghost"
                className="w-full justify-start"
                asChild={!!item.href}
                onClick={item.action}
              >
                {item.href ? (
                  <a href={item.href}>
                    <item.icon className="mr-2 h-4 w-4" />
                    {item.label}
                  </a>
                ) : (
                  <>
                    <item.icon className="mr-2 h-4 w-4" />
                    {item.label}
                  </>
                )}
              </Button>
            ))}
          </div>
        </nav>
      </aside>
    </>
  );
}
