import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useTranslation } from "react-i18next";

export function ProfileSummaryCard({
  name,
  email,
  onEdit,
  onSignOut,
}: {
  name: string;
  email: string;
  onEdit: () => void;
  onSignOut: () => void;
}) {
  const { t } = useTranslation();
  const initials = name?.trim()
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || "")
        .join("")
    : (email || "?").slice(0, 2).toUpperCase();

  return (
    <Card className="bg-card border-border text-card-foreground overflow-hidden">
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-center gap-2 sm:gap-3 overflow-hidden">
          <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
            <AvatarFallback className="bg-muted text-muted-foreground text-xs sm:text-sm">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="text-sm sm:text-base font-medium truncate">
              {name || email}
            </div>
            <div className="text-[10px] sm:text-xs text-muted-foreground truncate">
              {email}
            </div>
          </div>
        </div>
        <div className="mt-3 sm:mt-4 grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            onClick={onEdit}
            className="bg-muted hover:bg-accent text-muted-foreground hover:text-accent-foreground text-xs sm:text-sm"
          >
            {t("profile.editProfile")}
          </Button>
          <Button
            variant="destructive"
            onClick={onSignOut}
            className="text-xs sm:text-sm"
          >
            {t("profile.logout")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
