import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Gift } from "lucide-react";
import { useApiMutation } from "@/hooks/useApiQuery";

export function ReferralCodeInput() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [code, setCode] = useState("");
  const [hasReferredBy, setHasReferredBy] = useState(false);
  const [checking, setChecking] = useState(true);

  // React Query mutation for validating referral code
  const validateCodeMutation = useApiMutation<
    { ok: boolean; valid: boolean; error?: string },
    { code: string }
  >("/validate-referral-code", "POST", {
    onError: (error) => {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Failed to validate referral code";
      toast.error(errorMessage);
    },
  });

  // React Query mutation for ensuring profile sync
  const ensureProfileMutation = useApiMutation<{ ok?: boolean }, {}>(
    "/ensure-profile",
    "POST",
    {
      onError: (e) => {
        console.error("Failed to sync profile:", e);
      },
    },
  );

  // Check if user already has a referred_by code
  useEffect(() => {
    const checkReferredBy = async () => {
      if (!auth?.user) {
        setChecking(false);
        return;
      }

      try {
        const supa = getSupabase();
        if (!supa) {
          setChecking(false);
          return;
        }

        // Check user metadata first
        const referredByInMetadata = auth.user.user_metadata?.referred_by;
        // console.log(
        //   "ReferralCodeInput: referred_by in metadata:",
        //   referredByInMetadata,
        // );

        // Also check profile
        const { data: profile, error: profileError } = await supa
          .from("profiles")
          .select("referred_by")
          .eq("id", auth.user.id)
          .maybeSingle();

        if (profileError) {
          console.error(
            "ReferralCodeInput: Error fetching profile:",
            profileError,
          );
        }

        // console.log(
        //   "ReferralCodeInput: referred_by in profile:",
        //   profile?.referred_by,
        // );

        const hasCode = !!(referredByInMetadata || profile?.referred_by);
        // console.log("ReferralCodeInput: hasReferredBy:", hasCode);
        setHasReferredBy(hasCode);
        setChecking(false);
        // console.log(
        //   "ReferralCodeInput: Checking complete, hasReferredBy:",
        //   hasCode,
        // );
      } catch (e) {
        console.error("ReferralCodeInput: Failed to check referred_by:", e);
        // If there's an error, show the component anyway (better UX)
        setHasReferredBy(false);
        setChecking(false);
        // console.log(
        //   "ReferralCodeInput: Error occurred, showing component anyway",
        // );
      }
    };

    checkReferredBy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.user?.id, auth?.user?.user_metadata?.referred_by]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!code.trim()) {
      toast.error(
        t("profile.referralCodeRequired") || "Please enter a referral code",
      );
      return;
    }

    if (!auth?.user) {
      toast.error(t("profile.mustBeLoggedIn") || "You must be logged in");
      return;
    }

    if (validateCodeMutation.isPending || ensureProfileMutation.isPending) {
      return;
    }

    try {
      const supa = getSupabase();
      if (!supa) {
        throw new Error("Database not available");
      }

      const codeUpper = code.trim().toUpperCase();

      // Validate that the referral code exists using API endpoint (bypasses RLS)
      const token = await supa.auth.getSession();
      if (!token?.data?.session?.access_token) {
        throw new Error("Not authenticated");
      }

      // Validate referral code
      const validateResult = await validateCodeMutation.mutateAsync({
        code: codeUpper,
      });

      if (!validateResult.ok || !validateResult.valid) {
        toast.error(
          validateResult.error ||
            t("profile.invalidReferralCode") ||
            "Invalid referral code. Please check and try again.",
        );
        return;
      }

      // Update user metadata
      const { error: updateError } = await supa.auth.updateUser({
        data: {
          ...auth.user.user_metadata,
          referred_by: codeUpper,
        },
      });

      if (updateError) {
        throw updateError;
      }

      // Update profile
      const { error: profileError } = await supa
        .from("profiles")
        .update({ referred_by: codeUpper })
        .eq("id", auth.user.id);

      if (profileError) {
        console.error("Profile update error:", profileError);
        // Still show success since metadata was updated
      }

      if (token?.data?.session?.access_token) {
        await ensureProfileMutation.mutateAsync({});
      }

      toast.success(
        t("profile.referralCodeSaved") || "Referral code saved successfully!",
      );
      setHasReferredBy(true);
      setCode("");
    } catch (error: unknown) {
      console.error("Failed to save referral code:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : t("profile.failedToSaveReferralCode") ||
            "Failed to save referral code. Please try again.";
      toast.error(errorMessage);
    }
  };

  const loading =
    validateCodeMutation.isPending || ensureProfileMutation.isPending;

  // Show loading state while checking
  if (checking) {
    return (
      <Card className="bg-card border-border">
        <CardContent className="p-4">
          <div className="text-xs text-muted-foreground animate-pulse">
            Checking referral code...
          </div>
        </CardContent>
      </Card>
    );
  }

  if (hasReferredBy) {
    return (
      <Card className="bg-card border-border">
        <CardContent className="p-4">
          <div className="text-xs text-muted-foreground">
            You already have a referral code:{" "}
            {auth?.user?.user_metadata?.referred_by || "from profile"}
          </div>
        </CardContent>
      </Card>
    );
  }

  // console.log(
  //   "ReferralCodeInput: Showing component - checking:",
  //   checking,
  //   "hasReferredBy:",
  //   hasReferredBy,
  //   "auth.user:",
  //   !!auth?.user,
  // );

  return (
    <Card className="bg-card border-border">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
          <CardTitle className="text-sm sm:text-base text-card-foreground">
            {t("profile.influencerCode") || "Influencer Code"}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="referral-code"
              className="text-xs sm:text-sm text-muted-foreground mb-2 block"
            >
              {t("profile.enterInfluencerCode") ||
                "Enter the referral code you received from an influencer"}
            </label>
            <div className="flex gap-2">
              <Input
                id="referral-code"
                name="referralCode"
                type="text"
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder={
                  t("profile.referralCodePlaceholder") ||
                  "Enter code (e.g., ABC12345)"
                }
                className="flex-1 font-mono text-sm sm:text-base"
                maxLength={20}
                disabled={loading}
              />
              <Button
                type="submit"
                disabled={loading || !code.trim()}
                className="shrink-0"
              >
                {loading
                  ? t("profile.saving") || "Saving..."
                  : t("profile.submit") || "Submit"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {t("profile.referralCodeDescription") ||
                "If you received a referral code from an influencer, enter it here to activate your benefits."}
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
