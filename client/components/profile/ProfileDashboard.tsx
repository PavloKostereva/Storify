import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/profile/StatCard";
import { useAuth } from "@/context/AuthContext";
import { useListings } from "@/stores/useListingsStore";

interface ProfileDashboardProps {
  fullName: string;
  profileCompletion: number;
}

export function ProfileDashboard({
  fullName: _fullName,
  profileCompletion,
}: ProfileDashboardProps) {
  const { t } = useTranslation();
  const auth = useAuth();
  const { listings } = useListings();

  const myListingsCount = useMemo(() => {
    const email = auth?.user?.email;
    if (!email) return 0;
    return listings.filter((l) => l.ownerEmail === email).length;
  }, [listings, auth?.user?.email]);

  interface UserWithCreatedAt {
    created_at?: string;
  }
  const accountAgeDays = useMemo(() => {
    try {
      const user = auth?.user as UserWithCreatedAt | undefined;
      const created = new Date(String(user?.created_at || Date.now()));
      const diff = Date.now() - created.getTime();
      return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
    } catch {
      return 0;
    }
  }, [auth?.user]);

  return (
    <div className="space-y-2 sm:space-y-4">
      <div className="grid gap-2 sm:gap-4 sm:grid-cols-2 overflow-hidden">
        <StatCard
          title={t("profile.privateListings")}
          value={String(myListingsCount)}
          help={t("profile.ownedByYou")}
          gradient="from-fuchsia-600 to-purple-600"
        />
        <StatCard
          title={t("profile.accountAge")}
          value={String(accountAgeDays)}
          help={new Date(
            String((auth?.user as UserWithCreatedAt)?.created_at || Date.now()),
          ).toLocaleDateString()}
          gradient="from-emerald-600 to-teal-600"
        />
      </div>

      {profileCompletion < 100 && (
        <Card className="bg-card border-border">
          <CardHeader className="pb-1.5 sm:pb-2 px-3 sm:px-6 pt-3 sm:pt-6">
            <CardTitle className="text-sm sm:text-base text-card-foreground">
              {t("profile.profileCompleteness")}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4">
              <div className="w-full sm:w-24">
                <Progress value={profileCompletion} className="h-1.5 sm:h-2" />
                <div className="mt-1 sm:mt-2 text-[10px] sm:text-xs text-muted-foreground">
                  {profileCompletion}% {t("profile.complete")}
                </div>
              </div>
              <div className="text-[11px] sm:text-sm text-muted-foreground leading-tight">
                {t("profile.completeProfileText")}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
