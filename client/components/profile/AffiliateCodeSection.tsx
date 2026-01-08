import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Facebook,
  Instagram,
  Send,
  MessageCircle,
  Mail,
  Share2,
  Link as LinkIcon,
  Gift,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { useAuth } from "@/context/AuthContext";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";

export function AffiliateCodeSection() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [affiliateCode, setAffiliateCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);
  const [sectionOpen, setSectionOpen] = useState(false);

  // Save section state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("profile_affiliateCodeOpen", String(sectionOpen));
    } catch {}
  }, [sectionOpen]);

  // Load affiliate code from profile
  useEffect(() => {
    const load = async () => {
      const supa = getSupabase();
      if (!supa || !auth?.user) return;
      try {
        const { data } = await supa
          .from("profiles")
          .select("affiliate_code")
          .eq("id", auth.user.id)
          .single();
        if (data?.affiliate_code) {
          setAffiliateCode(data.affiliate_code);
        }
      } catch {}
    };
    load();
  }, [auth?.user?.id, auth?.user]);

  // Generate affiliate code if user doesn't have one
  useEffect(() => {
    const generateAffiliateCode = async () => {
      const supa = getSupabase();
      if (!supa || !auth?.user || affiliateCode) return;

      try {
        const { data } = await supa
          .from("profiles")
          .select("affiliate_code")
          .eq("id", auth.user.id)
          .single();

        if (!data?.affiliate_code) {
          // Generate unique code based on user ID (first 8 chars) + random suffix
          const userIdPrefix = auth.user.id.substring(0, 8).toUpperCase();
          const randomSuffix = Math.random()
            .toString(36)
            .substring(2, 6)
            .toUpperCase();
          const generatedCode = `${userIdPrefix}${randomSuffix}`;

          // Save it to profile
          await supa
            .from("profiles")
            .update({ affiliate_code: generatedCode })
            .eq("id", auth.user.id);

          setAffiliateCode(generatedCode);
        }
      } catch (e) {
        console.error("Failed to generate affiliate code:", e);
      }
    };

    generateAffiliateCode();
  }, [auth?.user?.id, auth?.user, affiliateCode]);

  // Generate affiliate link
  const getAffiliateLink = () => {
    if (!affiliateCode) return "";

    // Get the proper site URL - prioritize production URL
    const currentOrigin =
      typeof window !== "undefined" ? window.location.origin : undefined;
    const isLocal =
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "" ||
        window.location.port === "8080");

    // For local development, use localhost; otherwise use production URL
    interface ImportMetaEnv {
      VITE_PUBLIC_SITE_URL?: string;
    }
    interface ImportMeta {
      env: ImportMetaEnv;
    }
    const siteUrl = isLocal
      ? currentOrigin || "http://localhost:8080"
      : ((import.meta as unknown as ImportMeta).env?.VITE_PUBLIC_SITE_URL as
          | string
          | undefined) ||
        currentOrigin ||
        "https://appboxbox.com";

    return `${siteUrl}?ref=${affiliateCode}`;
  };

  // Share functions
  const shareToFacebook = () => {
    const link = getAffiliateLink();
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`;
    window.open(url, "_blank", "width=600,height=400");
  };

  const shareToInstagram = () => {
    const _link = getAffiliateLink();
    // Instagram doesn't support direct web sharing, so we'll copy the link and show a message
    copyLink();
    toast.info(t("profile.instagramShareInstruction"));
  };

  const shareToTelegram = () => {
    const link = getAffiliateLink();
    const text = t("profile.shareMessage");
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "width=600,height=400");
  };

  const shareToWhatsApp = () => {
    const link = getAffiliateLink();
    const text = t("profile.shareMessage");
    const url = `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`;
    window.open(url, "_blank");
  };

  const shareViaEmail = () => {
    const link = getAffiliateLink();
    const subject = t("profile.shareEmailSubject");
    const body = t("profile.shareEmailBody").replace("{link}", link);
    const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = url;
  };

  const shareViaNative = async () => {
    const link = getAffiliateLink();
    if (navigator.share) {
      try {
        await navigator.share({
          title: t("profile.shareTitle"),
          text: t("profile.shareMessage"),
          url: link,
        });
        toast.success(t("profile.shareSuccess"));
      } catch (e: unknown) {
        const error = e as { name?: string };
        if (error.name !== "AbortError") {
          console.error("Share failed:", e);
        }
      }
    } else {
      // Fallback to copy
      copyLink();
    }
  };

  const copyCode = async () => {
    if (!affiliateCode) return;
    try {
      await navigator.clipboard.writeText(affiliateCode);
      setCopied(true);
      setCopiedType("code");
      toast.success(
        t("profile.affiliateCodeCopied") || "Code copied to clipboard!",
      );
      setTimeout(() => {
        setCopied(false);
        setCopiedType(null);
      }, 2000);
    } catch {
      toast.error(t("profile.failedToCopy"));
    }
  };

  const copyLink = async () => {
    const link = getAffiliateLink();
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setCopiedType("link");
      toast.success(
        t("profile.affiliateLinkCopied") || "Link copied to clipboard!",
      );
      setTimeout(() => {
        setCopied(false);
        setCopiedType(null);
      }, 2000);
    } catch {
      toast.error(t("profile.failedToCopy"));
    }
  };

  return (
    <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
      <Card className="bg-card border-border">
        <CardHeader className="flex flex-row items-center justify-between gap-2 sm:gap-4">
          <CardTitle className="text-card-foreground flex items-center gap-2">
            <Gift className="h-5 w-5" />
            {t("profile.affiliateCode")}
          </CardTitle>
          <button
            type="button"
            onClick={() => setSectionOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
            aria-expanded={sectionOpen}
            aria-controls="affiliate-code-content"
          >
            <span>{sectionOpen ? t("profile.hide") : t("common.view")}</span>
            {sectionOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </CardHeader>
        <CollapsibleContent
          id="affiliate-code-content"
          forceMount
          className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
          style={{
            ["--radix-accordion-content-height" as string]:
              "var(--radix-collapsible-content-height)",
          }}
        >
          <CardContent className="px-3 sm:px-4 md:px-6 pb-4 sm:pb-5 md:pb-6">
            <div className="space-y-3 sm:space-y-3 md:space-y-4">
              <div>
                <label className="text-xs sm:text-sm md:text-sm text-muted-foreground mb-2 sm:mb-2 md:mb-1.5 block">
                  {t("profile.yourAffiliateCode")}
                </label>
                <div className="flex flex-col sm:flex-row gap-2 md:gap-2 mb-3 sm:mb-2 md:mb-2">
                  <Input
                    value={affiliateCode}
                    readOnly
                    className="bg-muted cursor-not-allowed text-muted-foreground font-mono text-sm sm:text-sm md:text-base px-3 sm:px-3 md:px-4 py-2.5 sm:py-2.5 md:py-2 h-auto sm:h-10 md:h-10 flex-1"
                    placeholder={t("profile.affiliateCodePlaceholder")}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={copyCode}
                      title={t("profile.copyAffiliateCode") || "Copy code"}
                      className={`w-full sm:w-10 md:w-10 sm:h-10 md:h-10 sm:flex-shrink-0 md:flex-shrink-0 h-10 min-w-[44px] touch-manipulation ${
                        copied && copiedType === "code"
                          ? "bg-green-500/10 border-green-500/50"
                          : ""
                      }`}
                    >
                      {copied && copiedType === "code" ? (
                        <Check className="h-4 w-4 md:h-4 md:w-4 text-green-500" />
                      ) : (
                        <Copy className="h-4 w-4 md:h-4 md:w-4" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={copyLink}
                      title={t("profile.copyAffiliateLink") || "Copy link"}
                      className={`w-full sm:w-10 md:w-10 sm:h-10 md:h-10 sm:flex-shrink-0 md:flex-shrink-0 h-10 min-w-[44px] touch-manipulation ${
                        copied && copiedType === "link"
                          ? "bg-green-500/10 border-green-500/50"
                          : ""
                      }`}
                    >
                      {copied && copiedType === "link" ? (
                        <Check className="h-4 w-4 md:h-4 md:w-4 text-green-500" />
                      ) : (
                        <LinkIcon className="h-4 w-4 md:h-4 md:w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <p className="text-xs sm:text-xs md:text-sm text-muted-foreground mb-3 sm:mb-2 md:mb-2">
                  {t("profile.shareThisCode")}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:flex md:flex-nowrap gap-2 md:gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={shareViaNative}
                    className="text-xs md:text-xs py-2.5 md:py-2 h-auto md:h-9 touch-manipulation min-h-[44px] md:min-h-0 w-full md:w-auto md:flex-shrink-0 justify-center whitespace-nowrap"
                  >
                    <Share2 className="h-4 w-4 md:h-3.5 md:w-3.5 mr-1.5 md:mr-1.5" />
                    {t("profile.share")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={shareToFacebook}
                    className="text-xs md:text-xs py-2.5 md:py-2 h-auto md:h-9 touch-manipulation min-h-[44px] md:min-h-0 w-full md:w-auto md:flex-shrink-0 justify-center whitespace-nowrap"
                  >
                    <Facebook className="h-4 w-4 md:h-3.5 md:w-3.5 mr-1.5 md:mr-1.5" />
                    Facebook
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={shareToInstagram}
                    className="text-xs md:text-xs py-2.5 md:py-2 h-auto md:h-9 touch-manipulation min-h-[44px] md:min-h-0 w-full md:w-auto md:flex-shrink-0 justify-center whitespace-nowrap"
                  >
                    <Instagram className="h-4 w-4 md:h-3.5 md:w-3.5 mr-1.5 md:mr-1.5" />
                    Instagram
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={shareToTelegram}
                    className="text-xs md:text-xs py-2.5 md:py-2 h-auto md:h-9 touch-manipulation min-h-[44px] md:min-h-0 w-full md:w-auto md:flex-shrink-0 justify-center whitespace-nowrap"
                  >
                    <Send className="h-4 w-4 md:h-3.5 md:w-3.5 mr-1.5 md:mr-1.5" />
                    Telegram
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={shareToWhatsApp}
                    className="text-xs md:text-xs py-2.5 md:py-2 h-auto md:h-9 touch-manipulation min-h-[44px] md:min-h-0 w-full md:w-auto md:flex-shrink-0 justify-center whitespace-nowrap"
                  >
                    <MessageCircle className="h-4 w-4 md:h-3.5 md:w-3.5 mr-1.5 md:mr-1.5" />
                    WhatsApp
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={shareViaEmail}
                    className="text-xs md:text-xs py-2.5 md:py-2 h-auto md:h-9 touch-manipulation min-h-[44px] md:min-h-0 w-full md:w-auto md:flex-shrink-0 justify-center whitespace-nowrap"
                  >
                    <Mail className="h-4 w-4 md:h-3.5 md:w-3.5 mr-1.5 md:mr-1.5" />
                    {t("profile.email")}
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
