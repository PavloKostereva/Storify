import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Phone, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { useApiMutation } from "@/hooks/useApiQuery";

interface PhoneVerificationProps {
  phone: string;
  onVerified: () => void;
  onCancel?: () => void;
}

export function PhoneVerification({
  phone,
  onVerified,
  onCancel,
}: PhoneVerificationProps) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [isCalling, setIsCalling] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [callInitiated, setCallInitiated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Countdown timer
  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  // React Query mutation for initiating phone verification
  const initiateCallMutation = useApiMutation<
    { devCode?: string; error?: string },
    { phone: string }
  >("/verify-phone/initiate", "POST", {
    onSuccess: (data) => {
      // Check if response has content
      if (!data) {
        const errorMessage = t("profile.phoneVerificationCallFailed");
        setError(errorMessage);
        toast.error(errorMessage);
        setIsCalling(false);
        return;
      }

      if (data.error) {
        const errorMessage =
          data.error || t("profile.phoneVerificationCallFailed");
        setError(errorMessage);
        toast.error(errorMessage);
        setIsCalling(false);
        return;
      }

      // Show dev code if available (for testing)
      if (data.devCode) {
        toast.info(`Dev mode: Verification code is ${data.devCode}`, {
          duration: 10000,
        });
      }

      setCallInitiated(true);
      setCountdown(60); // 60 seconds to answer
      toast.success(t("profile.phoneVerificationCallInitiated"));
      setIsCalling(false);
    },
    onError: (err) => {
      const errorMessage =
        err instanceof Error
          ? err.message
          : t("profile.phoneVerificationCallFailed");
      setError(errorMessage);
      toast.error(errorMessage);
      setIsCalling(false);
    },
  });

  // React Query mutation for verifying phone code
  const verifyCodeMutation = useApiMutation<
    { error?: string },
    { phone: string; code: string }
  >("/verify-phone/verify", "POST", {
    onSuccess: (data) => {
      // Check if response has content
      if (!data) {
        const errorMessage = t("profile.phoneVerificationInvalidCode");
        setError(errorMessage);
        toast.error(errorMessage);
        setIsVerifying(false);
        return;
      }

      if (data.error) {
        const errorMessage =
          data.error || t("profile.phoneVerificationInvalidCode");
        setError(errorMessage);
        toast.error(errorMessage);
        setIsVerifying(false);
        return;
      }

      toast.success(t("profile.phoneVerificationSuccess"));
      setIsVerifying(false);
      onVerified();
    },
    onError: (err) => {
      const errorMessage =
        err instanceof Error
          ? err.message
          : t("profile.phoneVerificationInvalidCode");
      setError(errorMessage);
      toast.error(errorMessage);
      setIsVerifying(false);
    },
  });

  const initiateCall = async () => {
    if (!phone || phone.trim().length === 0) {
      setError(t("profile.phoneVerificationEnterPhone"));
      return;
    }

    setIsCalling(true);
    setError(null);
    setCallInitiated(false);

    const token = await auth?.getAccessToken();
    if (!token) {
      const errorMessage = t("profile.phoneVerificationAuthError");
      setError(errorMessage);
      toast.error(errorMessage);
      setIsCalling(false);
      return;
    }

    initiateCallMutation.mutate({ phone: phone.trim() });
  };

  const verifyCode = async () => {
    if (!verificationCode || verificationCode.trim().length === 0) {
      setError(t("profile.phoneVerificationEnterCode"));
      return;
    }

    setIsVerifying(true);
    setError(null);

    const token = await auth?.getAccessToken();
    if (!token) {
      const errorMessage = t("profile.phoneVerificationAuthError");
      setError(errorMessage);
      toast.error(errorMessage);
      setIsVerifying(false);
      return;
    }

    verifyCodeMutation.mutate({
      phone: phone.trim(),
      code: verificationCode.trim(),
    });
  };

  return (
    <div className="space-y-4 pt-2">
      {error && (
        <Alert variant="destructive" className="mb-3">
          <XCircle className="h-4 w-4" />
          <AlertDescription className="text-sm">{error}</AlertDescription>
        </Alert>
      )}

      {!callInitiated ? (
        <div className="space-y-3">
          {!error && (
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 border border-border/50">
              <Phone className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground mb-1">
                  {t("profile.phoneVerificationTitle")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("profile.phoneVerificationDescription")}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              {t("profile.phoneVerificationPhoneNumber")}:{" "}
              <span className="font-medium text-foreground">{phone}</span>
            </p>
            <Button
              onClick={initiateCall}
              disabled={
                isCalling ||
                initiateCallMutation.isPending ||
                !phone ||
                phone.trim().length === 0
              }
              className="w-full"
              size="default"
            >
              {isCalling || initiateCallMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("profile.phoneVerificationCalling")}
                </>
              ) : (
                <>
                  <Phone className="mr-2 h-4 w-4" />
                  {t("profile.phoneVerificationCallMe")}
                </>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
            <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-green-700 dark:text-green-300">
                {t("profile.phoneVerificationCallInProgress")}
                {countdown !== null && countdown > 0 && (
                  <span className="ml-2 font-semibold text-green-600 dark:text-green-400">
                    ({countdown}s)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium text-foreground mb-2 block">
                {t("profile.phoneVerificationEnterDigit")}
              </label>
              <div className="relative">
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={verificationCode}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, "");
                    setVerificationCode(value);
                    setError(null);
                  }}
                  placeholder="0"
                  className="text-center text-3xl font-bold h-16 text-foreground bg-background border-2 focus:border-primary"
                  autoFocus
                />
              </div>
              <p className="text-xs text-muted-foreground mt-2 text-center">
                {t("profile.phoneVerificationEnterDigitHint")}
              </p>
            </div>

            <div className="flex gap-2">
              <Button
                onClick={verifyCode}
                disabled={
                  isVerifying ||
                  verifyCodeMutation.isPending ||
                  !verificationCode ||
                  verificationCode.trim().length === 0
                }
                className="flex-1"
                size="default"
              >
                {isVerifying || verifyCodeMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t("common.loading")}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    {t("profile.phoneVerificationVerify")}
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setCallInitiated(false);
                  setVerificationCode("");
                  setError(null);
                  setCountdown(null);
                  onCancel?.();
                }}
                size="default"
              >
                {t("common.cancel")}
              </Button>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={initiateCall}
              disabled={
                isCalling ||
                initiateCallMutation.isPending ||
                (countdown !== null && countdown > 0)
              }
              className="w-full text-xs text-muted-foreground hover:text-foreground"
            >
              {t("profile.phoneVerificationCallAgain")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
