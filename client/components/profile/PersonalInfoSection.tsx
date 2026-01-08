import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, User, Pencil, Ban } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useAuth } from "@/context/AuthContext";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";
import { PhoneVerification } from "./PhoneVerification";

interface ProfileData {
  full_name?: string;
  phone?: string;
  phone_verified?: boolean;
  country_city?: string;
  address?: string;
  bio?: string;
  [key: string]: unknown;
}

interface PersonalInfoSectionProps {
  fullName: string;
  setFullName: (name: string) => void;
  phone: string;
  setPhone: (phone: string) => void;
  location: string;
  setLocation: (location: string) => void;
  bio: string;
  setBio: (bio: string) => void;
  loading: boolean;
  setLoading: (loading: boolean) => void;
  expandTrigger?: number;
}

export function PersonalInfoSection({
  fullName,
  setFullName,
  phone,
  setPhone,
  location,
  setLocation,
  bio,
  setBio,
  loading,
  setLoading,
  expandTrigger,
}: PersonalInfoSectionProps) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [showVerification, setShowVerification] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [personalOpen, setPersonalOpen] = useState(false);

  // Expand section when expandTrigger changes
  useEffect(() => {
    if (expandTrigger !== undefined && expandTrigger > 0) {
      setPersonalOpen(true);
    }
  }, [expandTrigger]);

  // Edit states for each field
  const [editingFullName, setEditingFullName] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [editingLocation, setEditingLocation] = useState(false);
  const [editingBio, setEditingBio] = useState(false);

  // Save section state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("profile_personalOpen", String(personalOpen));
    } catch {}
  }, [personalOpen]);

  // Load profile data
  useEffect(() => {
    const load = async () => {
      const supa = getSupabase();
      if (!supa || !auth?.user) return;
      setLoading(true);
      try {
        const { data } = await supa
          .from("profiles")
          .select("*")
          .eq("id", auth.user.id)
          .single();
        if (data) {
          // Use profile data, but fallback to auth user metadata if not available
          const profile = data as ProfileData;
          const profileName = profile.full_name || "";
          const authName =
            auth?.user?.user_metadata?.full_name ||
            auth?.user?.user_metadata?.name ||
            auth?.user?.user_metadata?.display_name ||
            "";

          setFullName(profileName || authName);
          setPhone(profile.phone || "");
          setPhoneVerified(profile.phone_verified || false);
          setLocation(profile.country_city || profile.address || "");
          setBio(profile.bio || "");
        } else {
          // If no profile exists, try to get name from auth metadata
          const authName =
            auth?.user?.user_metadata?.full_name ||
            auth?.user?.user_metadata?.name ||
            auth?.user?.user_metadata?.display_name ||
            "";
          if (authName) {
            setFullName(authName);
          }
        }
      } catch {}
      setLoading(false);
    };
    load();
  }, [
    auth?.user?.id,
    auth?.user,
    setFullName,
    setPhone,
    setLocation,
    setBio,
    setLoading,
  ]);

  const save = async () => {
    const supa = getSupabase();
    if (!supa || !auth?.user) return;
    setLoading(true);
    try {
      const attempt: ProfileData = {
        id: auth.user.id,
        email: auth.user.email,
        full_name: fullName,
        phone,
        country_city: location,
        address: location,
        bio,
        updated_at: new Date().toISOString(),
      };
      for (let i = 0; i < 5; i++) {
        const { error } = await supa
          .from("profiles")
          .upsert(attempt, { onConflict: "id" });
        if (!error) break;
        const msg = String(error.message || "");
        const m = msg.match(/Could not find the '(.+?)' column/);
        if (m && m[1]) {
          delete attempt[m[1]];
          continue;
        }
        throw error;
      }
      toast.success("Profile saved");
    } catch (e: unknown) {
      const errorMessage =
        e instanceof Error ? e.message : "Failed to save profile";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Collapsible open={personalOpen} onOpenChange={setPersonalOpen}>
      <Card id="personal-info" className="bg-card border-border">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-card-foreground flex items-center gap-2">
            <User className="h-5 w-5" />
            {t("profile.personalInfo")}
          </CardTitle>
          <button
            type="button"
            onClick={() => setPersonalOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
            aria-expanded={personalOpen}
            aria-controls="personal-info-content"
          >
            <span>{personalOpen ? t("profile.hide") : t("common.view")}</span>
            {personalOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </CardHeader>
        <CollapsibleContent
          id="personal-info-content"
          forceMount
          className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
          style={{
            ["--radix-accordion-content-height" as string]:
              "var(--radix-collapsible-content-height)",
          }}
        >
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-fullName"
                  className="text-xs text-muted-foreground"
                >
                  {t("profile.fullName")}
                </label>
                <div className="relative">
                  <Input
                    id="profile-fullName"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    onBlur={() => setEditingFullName(false)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setEditingFullName(false);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder={t("placeholders.janeDoe")}
                    disabled={!editingFullName && !!fullName}
                    className={`pr-8 ${!editingFullName && fullName ? "bg-muted" : ""}`}
                  />
                  {fullName && (
                    <button
                      type="button"
                      onClick={() => setEditingFullName(!editingFullName)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-accent rounded"
                      title={
                        editingFullName ? t("common.cancel") : t("common.edit")
                      }
                    >
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label
                  htmlFor="profile-email"
                  className="text-xs text-muted-foreground"
                >
                  {t("profile.email")}
                </label>
                <div className="relative">
                  <Input
                    id="profile-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={auth?.user?.email || ""}
                    readOnly
                    disabled
                    className="bg-muted cursor-not-allowed text-muted-foreground pr-8"
                    title={t("profile.emailCannotBeChanged")}
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 p-1">
                    <Ban className="h-4 w-4 text-muted-foreground" />
                  </div>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="profile-phone"
                    className="text-xs text-muted-foreground"
                  >
                    {t("profile.phone")}
                  </label>
                  {phoneVerified && (
                    <span className="text-xs text-green-600 dark:text-green-400 flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-green-600 dark:bg-green-400"></span>
                      {t("profile.phoneVerified")}
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Input
                      id="profile-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      onBlur={() => setEditingPhone(false)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          setEditingPhone(false);
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      placeholder={t("placeholders.phoneNumber")}
                      disabled={(!editingPhone && !!phone) || showVerification}
                      className={`pr-8 ${!editingPhone && phone ? "bg-muted" : ""}`}
                    />
                    {phone && !showVerification && (
                      <button
                        type="button"
                        onClick={() => setEditingPhone(!editingPhone)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-accent rounded"
                        title={
                          editingPhone ? t("common.cancel") : t("common.edit")
                        }
                      >
                        <Pencil className="h-4 w-4 text-muted-foreground" />
                      </button>
                    )}
                  </div>
                  {phone && phone.trim().length > 0 && !phoneVerified && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowVerification(true)}
                      disabled={showVerification}
                    >
                      {t("profile.verifyPhone")}
                    </Button>
                  )}
                </div>
                {showVerification && (
                  <div className="mt-4 pt-4 border-t border-border/50">
                    <PhoneVerification
                      phone={phone}
                      onVerified={async () => {
                        setShowVerification(false);
                        setPhoneVerified(true);
                        // Reload profile data
                        const supa = getSupabase();
                        if (supa && auth?.user) {
                          try {
                            const { data } = await supa
                              .from("profiles")
                              .select("*")
                              .eq("id", auth.user.id)
                              .single();
                            if (data) {
                              const profile = data as ProfileData;
                              setPhone(profile.phone || "");
                              setPhoneVerified(profile.phone_verified || false);
                            }
                          } catch {}
                        }
                        toast.success(t("profile.phoneVerifiedSuccess"));
                      }}
                      onCancel={() => setShowVerification(false)}
                    />
                  </div>
                )}
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="profile-location"
                  className="text-xs text-muted-foreground"
                >
                  {t("profile.location")}
                </label>
                <div className="relative">
                  <Input
                    id="profile-location"
                    name="location"
                    type="text"
                    autoComplete="address-level2"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    onBlur={() => setEditingLocation(false)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setEditingLocation(false);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder={t("placeholders.cityCountry")}
                    disabled={!editingLocation && !!location}
                    className={`pr-8 ${!editingLocation && location ? "bg-muted" : ""}`}
                  />
                  {location && (
                    <button
                      type="button"
                      onClick={() => setEditingLocation(!editingLocation)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-accent rounded"
                      title={
                        editingLocation ? t("common.cancel") : t("common.edit")
                      }
                    >
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="profile-bio"
                    className="text-xs text-muted-foreground"
                  >
                    {t("profile.aboutYou")}
                  </label>
                  {editingBio && (
                    <span className="text-xs text-muted-foreground">
                      {bio.length}/1000
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Textarea
                    id="profile-bio"
                    name="bio"
                    autoComplete="off"
                    value={bio}
                    onChange={(e) => {
                      if (e.target.value.length <= 1000) {
                        setBio(e.target.value);
                      }
                    }}
                    onBlur={() => setEditingBio(false)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                        setEditingBio(false);
                        (e.target as HTMLTextAreaElement).blur();
                      }
                    }}
                    maxLength={1000}
                    placeholder={t("placeholders.shortBio")}
                    disabled={!editingBio && !!bio}
                    className={`pr-8 ${!editingBio && bio ? "bg-muted" : ""}`}
                  />
                  {bio && (
                    <button
                      type="button"
                      onClick={() => setEditingBio(!editingBio)}
                      className="absolute right-2 top-2 p-1 hover:bg-accent rounded"
                      title={editingBio ? t("common.cancel") : t("common.edit")}
                    >
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <label className="text-xs text-muted-foreground">
                    {t("profile.language")}
                  </label>
                  <LanguageSwitcher />
                </div>
                <Button onClick={save} disabled={loading}>
                  {loading ? t("common.loading") : t("profile.saveChanges")}
                </Button>
              </div>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
