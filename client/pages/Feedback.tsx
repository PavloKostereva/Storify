import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { Loader2, Star } from "lucide-react";
import { useApiMutation } from "@/hooks/useApiQuery";
import type { AxiosError } from "axios";

export default function Feedback() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const [improvements, setImprovements] = useState("");
  const [features, setFeatures] = useState("");
  const [rating, setRating] = useState<number | null>(null);

  const feedbackMutation = useApiMutation<
    { ok: boolean },
    {
      userEmail: string;
      rating: number | null;
      improvements: string | null;
      features: string | null;
      userId: string;
    }
  >("/feedback", "POST", {
    onSuccess: () => {
      toast.success(t("feedback.submitSuccess"));
      setImprovements("");
      setFeatures("");
      setRating(null);
      setTimeout(() => {
        navigate("/");
      }, 1500);
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            t("feedback.submitError")
          : error.message || t("feedback.submitError");
      toast.error(errorMessage);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!auth?.user) {
      toast.error(t("feedback.notLoggedIn"));
      return;
    }

    if (!improvements.trim() && !features.trim() && !rating) {
      toast.error(t("feedback.emptyFields"));
      return;
    }

    const userEmail =
      auth.user.email ||
      auth.user.user_metadata?.email ||
      auth.user.user_metadata?.full_name ||
      "";

    feedbackMutation.mutate({
      userEmail,
      rating: rating || null,
      improvements: improvements.trim() || null,
      features: features.trim() || null,
      userId: auth.user.id,
    });
  };

  // Redirect if not logged in
  if (!auth?.user) {
    return (
      <div className="container py-6 sm:py-10 overflow-x-hidden">
        <div className="mx-auto max-w-2xl px-2 sm:px-4">
          <Card className="bg-card/90 overflow-hidden">
            <CardHeader className="p-4 sm:p-6">
              <CardTitle className="text-xl sm:text-2xl">
                {t("feedback.title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 sm:space-y-5 text-xs sm:text-sm p-4 sm:p-6">
              <p>{t("feedback.loginRequired")}</p>
              <Link to="/">
                <Button variant="outline" className="text-xs sm:text-sm">
                  {t("feedback.backToHome")}
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-6 sm:py-10 overflow-x-hidden">
      <div className="mx-auto max-w-2xl px-2 sm:px-4">
        <Card className="bg-card/90 overflow-hidden">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-xl sm:text-2xl">
              {t("feedback.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 sm:space-y-5 text-xs sm:text-sm p-4 sm:p-6">
            <p className="text-muted-foreground">{t("feedback.description")}</p>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="rating">
                  {t("feedback.ratingLabel")} {rating && `(${rating}/10)`}
                </Label>
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-0.5 sm:gap-1 flex-wrap justify-center sm:justify-start">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRating(value)}
                        className="focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded p-0.5 sm:p-1"
                        aria-label={`${t("feedback.rating")} ${value}`}
                      >
                        <Star
                          className={`h-4 w-4 sm:h-5 sm:w-5 md:h-6 md:w-6 transition-colors ${
                            rating && value <= rating
                              ? "fill-yellow-400 text-yellow-400"
                              : "fill-gray-200 text-gray-300 hover:fill-gray-300 hover:text-gray-400"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <Input
                      id="rating"
                      type="number"
                      min="1"
                      max="10"
                      value={rating || ""}
                      onChange={(e) => {
                        const val = e.target.value
                          ? parseInt(e.target.value, 10)
                          : null;
                        if (val !== null && val >= 1 && val <= 10) {
                          setRating(val);
                        } else if (val === null || val === 0) {
                          setRating(null);
                        }
                      }}
                      placeholder="1-10"
                      className="w-20 sm:w-24 text-sm"
                    />
                    <span className="text-sm text-muted-foreground">/ 10</span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground text-center sm:text-left">
                  {t("feedback.ratingHint")}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="improvements">
                  {t("feedback.improvementsLabel")}
                </Label>
                <Textarea
                  id="improvements"
                  placeholder={t("feedback.improvementsPlaceholder")}
                  value={improvements}
                  onChange={(e) => setImprovements(e.target.value)}
                  rows={5}
                  className="resize-none"
                />
                <p className="text-xs text-muted-foreground">
                  {t("feedback.improvementsHint")}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="features">{t("feedback.featuresLabel")}</Label>
                <Textarea
                  id="features"
                  placeholder={t("feedback.featuresPlaceholder")}
                  value={features}
                  onChange={(e) => setFeatures(e.target.value)}
                  rows={5}
                  className="resize-none"
                />
                <p className="text-xs text-muted-foreground">
                  {t("feedback.featuresHint")}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 pt-2">
                <Link to="/">
                  <Button
                    type="button"
                    variant="outline"
                    className="text-xs sm:text-sm w-full sm:w-auto"
                    disabled={feedbackMutation.isPending}
                  >
                    {t("feedback.cancel")}
                  </Button>
                </Link>
                <Button
                  type="submit"
                  className="text-xs sm:text-sm w-full sm:w-auto"
                  disabled={
                    feedbackMutation.isPending ||
                    (!improvements.trim() && !features.trim() && !rating)
                  }
                >
                  {feedbackMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {t("feedback.submitting")}
                    </>
                  ) : (
                    t("feedback.submit")
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
