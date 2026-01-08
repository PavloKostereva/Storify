import { cn } from "@/lib/utils";
import { User as UserIcon, Menu, Globe, Moon, Sun } from "lucide-react";
import { Link } from "react-router-dom";
import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useAuth } from "@/context/AuthContext";
import { useFavorites } from "@/context/FavoritesContext";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/context/ThemeContext";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetClose,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function Header() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);

  const onScroll = useCallback(() => {
    setScrolled(window.scrollY > 10);
  }, []);

  useEffect(() => {
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, [onScroll]);

  const auth = useAuth();
  const _favorites = useFavorites();

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full transition-all",
        scrolled
          ? "backdrop-blur supports-[backdrop-filter]:bg-background/75 border-b"
          : "bg-transparent",
      )}
    >
      <div className="container flex h-14 md:h-16 items-center justify-between px-3 md:px-0">
        <Link to="/" className="flex items-center gap-2">
          <img
            src="/boxbox_logo.png"
            alt={t("header.alt")}
            className="h-8 w-8 rounded-md object-cover"
          />
          <span className="hidden sm:inline text-lg md:text-xl font-extrabold tracking-tight">
            {t("header.logo")}
          </span>
        </Link>
        <nav className="hidden items-center gap-6 md:flex">
          <Link
            to="/"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            {t("navigation.listings")}
          </Link>
          <Link
            to="/transport"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            {t("navigation.transport")}
          </Link>
          {!auth?.user && (
            <Link
              to="/how-it-works"
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              {t("navigation.howItWorks")}
            </Link>
          )}
          <Link
            to="/user"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            {t("navigation.myListings")}
          </Link>
          {auth && auth.user && (
            <Link
              to="/feedback"
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              {t("navigation.feedback")}
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-1 md:gap-2">
          <div className="hidden md:block">
            <ThemeToggle />
          </div>
          {auth && auth.user && (
            <>
              <Button
                size="sm"
                className="inline-flex items-center gap-2 px-3"
                asChild
              >
                <Link to="/profile">
                  <UserIcon className="size-4" />
                  <span className="hidden sm:inline">
                    {t("navigation.profile")}
                  </span>
                </Link>
              </Button>
              <span className="hidden md:inline text-sm text-muted-foreground">
                {auth.user.email}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => auth.signOut()}
                className="hidden md:inline-flex"
              >
                {t("navigation.signOut")}
              </Button>
            </>
          )}

          {/* Mobile hamburger */}
          <Sheet>
            <SheetTrigger className="md:hidden inline-flex items-center justify-center rounded-md border px-2 py-2">
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-80 sm:max-w-xs flex h-full flex-col"
            >
              <SheetHeader className="mb-4">
                <div className="flex items-center gap-2">
                  <img
                    src="/boxbox_logo.png"
                    alt={t("header.alt")}
                    className="h-8 w-8 rounded-md object-cover"
                  />
                  <SheetTitle className="text-lg font-extrabold tracking-tight">
                    {t("header.logo")}
                  </SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Navigation menu
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-2">
                <SheetClose asChild>
                  <Link to="/" className="px-2 py-2 rounded-md hover:bg-muted">
                    {t("navigation.listings")}
                  </Link>
                </SheetClose>
                <SheetClose asChild>
                  <Link
                    to="/transport"
                    className="px-2 py-2 rounded-md hover:bg-muted"
                  >
                    {t("navigation.transport")}
                  </Link>
                </SheetClose>
                {!auth?.user && (
                  <SheetClose asChild>
                    <Link
                      to="/how-it-works"
                      className="px-2 py-2 rounded-md hover:bg-muted"
                    >
                      {t("navigation.howItWorks")}
                    </Link>
                  </SheetClose>
                )}
                <SheetClose asChild>
                  <Link
                    to="/user"
                    className="px-2 py-2 rounded-md hover:bg-muted"
                  >
                    My Listing / Add Listing
                  </Link>
                </SheetClose>
                {auth && auth.user && (
                  <SheetClose asChild>
                    <Link
                      to="/feedback"
                      className="px-2 py-2 rounded-md hover:bg-muted"
                    >
                      {t("navigation.feedback")}
                    </Link>
                  </SheetClose>
                )}
                <SheetClose asChild>
                  <Link
                    to="/profile"
                    className="px-2 py-2 rounded-md hover:bg-muted"
                  >
                    {t("navigation.profile")}
                  </Link>
                </SheetClose>
              </div>
              <div className="mt-auto pt-4 space-y-2">
                {/* Language and Theme controls */}
                <div className="flex items-center gap-2 pb-2 border-b">
                  {/* Language Switcher */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 gap-2 justify-start"
                      >
                        <Globe className="h-4 w-4" />
                        <span className="text-sm">
                          {i18n.language === "en"
                            ? "English"
                            : i18n.language === "uk"
                              ? "Українська"
                              : i18n.language === "de"
                                ? "Deutsch"
                                : i18n.language === "fr"
                                  ? "Français"
                                  : i18n.language === "es"
                                    ? "Español"
                                    : "English"}
                        </span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-48">
                      <DropdownMenuItem
                        onClick={() => i18n.changeLanguage("en")}
                        className="cursor-pointer"
                      >
                        English
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => i18n.changeLanguage("uk")}
                        className="cursor-pointer"
                      >
                        Українська
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => i18n.changeLanguage("de")}
                        className="cursor-pointer"
                      >
                        Deutsch
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => i18n.changeLanguage("fr")}
                        className="cursor-pointer"
                      >
                        Français
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => i18n.changeLanguage("es")}
                        className="cursor-pointer"
                      >
                        Español
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Theme Toggle */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setTheme(theme === "light" ? "dark" : "light")
                    }
                    className="flex-1 gap-2 justify-start"
                  >
                    {theme === "dark" ? (
                      <Sun className="h-4 w-4" />
                    ) : (
                      <Moon className="h-4 w-4" />
                    )}
                    <span className="text-sm">
                      {theme === "dark" ? "Light" : "Dark"}
                    </span>
                  </Button>
                </div>
              </div>
            </SheetContent>
          </Sheet>

          {auth && !auth.user && (
            <Button size="sm" onClick={() => auth.setOpenAuth(true)}>
              {t("navigation.signIn")}
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
