import { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { getSupabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { Facebook, Linkedin } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { useApiMutation } from "@/hooks/useApiQuery";
import type { AxiosError } from "axios";

interface ImportMetaEnv {
  VITE_PUBLIC_SITE_URL?: string;
}

interface ImportMeta {
  env?: ImportMetaEnv;
}

interface OAuthQueryParams {
  scope?: string;
  auth_type?: string;
  response_type?: string;
  access_type?: string;
  [key: string]: unknown;
}

interface SignUpOptions {
  email: string;
  password: string;
  options?: {
    data?: {
      referred_by?: string;
      [key: string]: unknown;
    };
  };
}

interface SupabaseAuthResponse {
  data?: {
    user?: User | null;
    session?: unknown | null;
  } | null;
  error?: {
    message?: string;
    [key: string]: unknown;
  } | null;
}

export default function AuthModal() {
  const { openAuth, setOpenAuth, user } = useAuth();
  const [method, setMethod] = useState<"magic" | "password">("magic");
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [needsEmail, setNeedsEmail] = useState(false);
  const [facebookUser, setFacebookUser] = useState<User | null>(null);

  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const refCode = urlParams.get("ref");
      if (refCode) {
        localStorage.setItem("referral_code", refCode.toUpperCase());
      }
    } catch (e) {
      console.error("Failed to capture referral code:", e);
    }
  }, []);

  const supa = getSupabase();
  const validateEmail = (e: string) => !!(e && e.includes("@"));

  const signInWithOAuth = async (
    provider: "google" | "facebook" | "linkedin_oidc",
  ) => {
    if (!supa) return toast.error("Authentication not configured");
    setLoading(true);
    try {
      // Get the proper site URL - prioritize localhost for local development
      const currentOrigin =
        typeof window !== "undefined" ? window.location.origin : undefined;
      const isLocal =
        typeof window !== "undefined" &&
        (window.location.hostname === "localhost" ||
          window.location.hostname === "127.0.0.1" ||
          window.location.hostname === "" ||
          window.location.port === "8080");

      // For local development, ALWAYS use localhost, ignore env variables
      const siteUrl = isLocal
        ? currentOrigin || "http://localhost:8080" // Force localhost
        : ((import.meta as unknown as ImportMeta).env?.VITE_PUBLIC_SITE_URL as
            | string
            | undefined) ||
          currentOrigin ||
          "https://appboxbox.com";

      // Save current pathname to return after auth (for claim pages)
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "/";
      if (
        currentPath &&
        currentPath !== "/" &&
        currentPath !== "/auth/v1/callback"
      ) {
        localStorage.setItem("auth_redirect_path", currentPath);
        // console.log("💾 Saved redirect path:", currentPath);
      }

      // Add callback path to redirect URL
      const redirectUrl = `${siteUrl}/auth/v1/callback`;

      // console.log("🔍 OAuth Debug:", {
      //   hostname:
      //     typeof window !== "undefined" ? window.location.hostname : "N/A",
      //   origin: currentOrigin,
      //   isLocal,
      //   envSiteUrl: (import.meta as unknown as ImportMeta).env?.VITE_PUBLIC_SITE_URL,
      //   finalRedirectUrl: redirectUrl,
      //   savedRedirectPath: currentPath,
      // });

      // Get referral code from localStorage if available (will be saved after OAuth callback)
      const _referralCode = localStorage.getItem("referral_code");
      const baseQueryParams: { [key: string]: string } | undefined =
        provider === "facebook"
          ? {
              scope: "email,public_profile",
              auth_type: "rerequest",
              response_type: "code",
            }
          : provider === "google"
            ? {
                access_type: "online",
              }
            : undefined;

      // Add referral code to OAuth state if available
      // Note: We'll store it in user metadata after OAuth callback
      const oauthOptions = {
        redirectTo: redirectUrl,
        queryParams: baseQueryParams,
      };

      // console.log("🔍 OAuth options:", oauthOptions);

      const { error } = await supa.auth.signInWithOAuth({
        provider,
        options: oauthOptions,
      });

      // console.log("🔍 OAuth result:", { error });

      if (error) {
        console.error("❌ OAuth error:", error);
        console.error("❌ Full error object:", JSON.stringify(error, null, 2));
        toast.error(error.message || `Failed to sign in with ${provider}`);
      } else {
        // console.log("✅ OAuth initiated successfully for provider:", provider);
        if (provider === "facebook") {
          // console.log(
          //   "📧 Facebook OAuth initiated with scope: email,public_profile",
          // );
        }
      }
    } catch (e: unknown) {
      console.error("❌ OAuth exception:", e);
      const errorMessage = e instanceof Error ? e.message : "OAuth error";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleAuthCallback = async () => {
      if (!supa) return;

      const urlParams = new URLSearchParams(window.location.search);
      const error = urlParams.get("error");
      const errorDescription = urlParams.get("error_description");

      if (
        error === "server_error" &&
        errorDescription?.includes(
          "Error getting user email from external provider",
        )
      ) {
        const errorData = {
          error,
          errorDescription,
          timestamp: new Date().toISOString(),
          url: window.location.href,
        };

        // console.log(
        //   "🔍 OAuth error detected - user email not available from provider",
        //   errorData,
        // );

        localStorage.setItem("facebook_oauth_error", JSON.stringify(errorData));

        toast.error(
          "Facebook login failed - email not available. Please try again or use email/password.",
        );

        window.history.replaceState(
          {},
          document.title,
          window.location.pathname,
        );
        return;
      }

      const {
        data: { session },
        error: sessionError,
      } = await supa.auth.getSession();

      const sessionData = {
        hasSession: !!session,
        hasUser: !!session?.user,
        userEmail: session?.user?.email,
        userMetadata: session?.user?.user_metadata,
        appMetadata: session?.user?.app_metadata,
        provider: session?.user?.app_metadata?.provider,
        providers: session?.user?.app_metadata?.providers,
        sessionError,
        timestamp: new Date().toISOString(),
      };

      // console.log("🔍 Session data:", sessionData);

      if (session?.user?.user_metadata) {
        const allKeys = Object.keys(session.user.user_metadata);

        allKeys.forEach((key) => {
          if (key.toLowerCase().includes("email")) {
            // console.log(
            //   `🔍 Found email-related field ${key}:`,
            //   session.user.user_metadata[key],
            // );
          }
        });

        const potentialEmailFields = [
          "email_address",
          "user_email",
          "contact_email",
          "primary_email",
        ];
        potentialEmailFields.forEach((field) => {
          if (session.user.user_metadata[field]) {
            // console.log(
            //   `🔍 Found potential email in ${field}:`,
            //   session.user.user_metadata[field],
            // );
          }
        });
      }

      localStorage.setItem("facebook_auth_debug", JSON.stringify(sessionData));

      const hasEmail = !!(
        session?.user?.email || session?.user?.user_metadata?.email
      );
      const _userEmail =
        session?.user?.email || session?.user?.user_metadata?.email;

      // console.log("🔍 Email check:", {
      //   userEmail: session?.user?.email,
      //   metadataEmail: session?.user?.user_metadata?.email,
      //   hasEmail,
      //   finalEmail: userEmail,
      // });

      const providerRaw = (session?.user?.app_metadata?.provider ||
        "") as string;
      const _providerLabel =
        providerRaw === "google"
          ? "Google"
          : providerRaw === "facebook"
            ? "Facebook"
            : providerRaw === "linkedin" || providerRaw === "linkedin_oidc"
              ? "LinkedIn"
              : "your account";

      if (session?.user && !hasEmail) {
        // console.log(
        //   "🔍 User logged in but no email found, showing email input",
        // );
        // console.log(
        //   "⚠️ Facebook may not provide email due to privacy settings or app permissions",
        // );
        // console.log(
        //   "💡 This is common - Facebook requires explicit user consent for email access",
        // );
        // console.log(
        //   "📧 Facebook user_metadata contains:",
        //   Object.keys(session.user.user_metadata),
        // );
        // console.log("🔍 Available fields:", session.user.user_metadata);

        if (providerRaw === "facebook") {
          setFacebookUser(session.user);
          setNeedsEmail(true);
          setOpenAuth(true);
          setMethod("password"); // Switch to password method to show email input
          toast.info(
            "Facebook login successful! Please provide your email to complete registration.",
          );
        } else {
          // For non-Facebook providers without email (edge case), do not show success toast
        }
      } else if (session?.user && hasEmail) {
        // console.log("✅ User logged in with email:", userEmail);

        // Auto-save referral code from localStorage to user metadata if not already set
        const referralCode = localStorage.getItem("referral_code");
        if (referralCode && !session.user.user_metadata?.referred_by) {
          try {
            await supa.auth.updateUser({
              data: {
                ...session.user.user_metadata,
                referred_by: referralCode.toUpperCase(),
              },
            });

            localStorage.removeItem("referral_code");
          } catch (e) {
            console.error("Failed to save referral code:", e);
          }
        }

        // Do not show success toast on login
        setNeedsEmail(false);
        setFacebookUser(null);
      }
    };

    handleAuthCallback();
  }, [supa, setOpenAuth]);

  const updateUserEmail = async () => {
    if (!supa) return toast.error("Authentication not configured");
    if (!validateEmail(email)) return toast.error("Provide a valid email");
    setLoading(true);

    try {
      // Get referral code from localStorage if available
      const referralCode = localStorage.getItem("referral_code");
      const userMetadata: Record<string, unknown> = {
        ...facebookUser?.user_metadata,
        email: email, // Also set email in user_metadata
        email_provided_manually: true,
      };
      if (referralCode) {
        userMetadata.referred_by = referralCode.toUpperCase();
      }

      const { error } = await supa.auth.updateUser({
        email: email,
        data: userMetadata,
      });

      if (error) {
        console.error("❌ Error updating user email:", error);
        toast.error(error.message || "Failed to update email");
      } else {
        // console.log("✅ Email updated successfully:", email);

        const referralCode = localStorage.getItem("referral_code");
        if (referralCode) {
          try {
            await supa.auth.updateUser({
              data: {
                ...userMetadata,
                referred_by: referralCode.toUpperCase(),
              },
            });
            localStorage.removeItem("referral_code");
          } catch (e) {
            console.error("Failed to save referral code:", e);
          }
        }

        toast.success("Email updated successfully! Registration completed.");
        setOpenAuth(false);
        setEmail("");
        setNeedsEmail(false);
        setFacebookUser(null);
        setMethod("magic");
        setIsRegister(false);
      }
    } catch (e: unknown) {
      console.error("❌ Exception updating user email:", e);
      const errorMessage =
        e instanceof Error ? e.message : "Failed to update email";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const _showDebugLogs = () => {
    const sessionData = localStorage.getItem("facebook_auth_debug");
    const errorData = localStorage.getItem("facebook_oauth_error");

    // console.log("🔍 Debug logs from localStorage:");
    // console.log(
    //   "Session data:",
    //   sessionData ? JSON.parse(sessionData) : "No session data",
    // );
    // console.log(
    //   "Error data:",
    //   errorData ? JSON.parse(errorData) : "No error data",
    // );

    alert(`Debug info logged to console. Check browser console for details.
    
Session: ${sessionData ? "Available" : "Not available"}
Error: ${errorData ? "Available" : "Not available"}`);
  };

  const sendMagicLinkMutation = useApiMutation<
    { ok: boolean; error?: string },
    {
      email: string;
      redirectTo: string;
      referralCode: string | null;
    }
  >("/magic-link/send", "POST", {
    onSuccess: (data) => {
      if (data.ok) {
        const referralCode = localStorage.getItem("referral_code");
        if (referralCode) {
        }
        toast.success(
          "Check your email for a sign-in link (valid for 3-4 uses)",
        );
        setOpenAuth(false);
      } else {
        toast.error(data.error || "Failed to send magic link");
      }
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            "Failed to send magic link"
          : error.message || "Failed to send magic link";
      toast.error(errorMessage);
    },
  });

  const sendMagicLink = async () => {
    if (!supa) return toast.error("Authentication not configured");
    if (!validateEmail(email)) return toast.error("Provide a valid email");

    // Save current pathname to return after auth (for claim pages)
    const currentPath =
      typeof window !== "undefined" ? window.location.pathname : "/";
    if (
      currentPath &&
      currentPath !== "/" &&
      currentPath !== "/auth/v1/callback"
    ) {
      localStorage.setItem("auth_redirect_path", currentPath);
      // console.log("💾 Saved redirect path for magic link:", currentPath);
    }

    // Get referral code from localStorage if available
    const referralCode = localStorage.getItem("referral_code");

    // Get the proper site URL for redirect
    const currentOrigin =
      typeof window !== "undefined" ? window.location.origin : undefined;
    const isLocal =
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "" ||
        window.location.port === "8080");

    const siteUrl = isLocal
      ? currentOrigin || "http://localhost:8080"
      : ((import.meta as unknown as ImportMeta).env?.VITE_PUBLIC_SITE_URL as
          | string
          | undefined) ||
        currentOrigin ||
        "https://appboxbox.com";

    // Always use callback URL - AuthCallback will check localStorage for redirect path
    const redirectTo = `${siteUrl}/auth/v1/callback`;

    setLoading(true);
    sendMagicLinkMutation.mutate(
      {
        email,
        redirectTo,
        referralCode: referralCode || null,
      },
      {
        onSettled: () => {
          setLoading(false);
        },
      },
    );
  };

  const signWithPassword = async () => {
    if (!supa) return toast.error("Authentication not configured");
    if (!validateEmail(email)) return toast.error("Provide a valid email");
    if (!password || password.length < 6)
      return toast.error("Password must be at least 6 characters");
    if (isRegister && password !== confirm)
      return toast.error("Passwords do not match");
    setLoading(true);
    try {
      // Save current pathname to return after auth (for claim pages)
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "/";
      if (
        currentPath &&
        currentPath !== "/" &&
        currentPath !== "/auth/v1/callback"
      ) {
        localStorage.setItem("auth_redirect_path", currentPath);
        // console.log("💾 Saved redirect path for password auth:", currentPath);
      }
      if (isRegister) {
        // Get referral code from localStorage if available
        const referralCode = localStorage.getItem("referral_code");
        const signUpOptions: SignUpOptions = {
          email,
          password,
        };
        if (referralCode) {
          signUpOptions.options = {
            data: { referred_by: referralCode.toUpperCase() },
          };
          // console.log(
          //   "📝 Adding referral code to signup:",
          //   referralCode.toUpperCase(),
          // );
        }

        const resp = await supa.auth.signUp(signUpOptions);
        const signUpResponse = resp as SupabaseAuthResponse;
        if (signUpResponse.error) {
          toast.error(signUpResponse.error.message || "Registration failed");
        } else {
          // console.log("📝 Sign up successful, user metadata:", {
          //   hasMetadata: !!signUpResponse.data?.user?.user_metadata,
          //   referred_by: signUpResponse.data?.user?.user_metadata?.referred_by,
          //   fullMetadata: signUpResponse.data?.user?.user_metadata,
          // });
          // Don't clear referral code yet - keep it in localStorage in case metadata update fails
          // Do not show success toast
          setOpenAuth(false);
        }
      } else {
        const resp = await supa.auth.signInWithPassword({ email, password });
        const signInResponse = resp as SupabaseAuthResponse;
        if (signInResponse.error) {
          toast.error(signInResponse.error.message || "Sign in failed");
        } else {
          // Do not show success toast
          setOpenAuth(false);
        }
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : "Auth error";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // Check if we're on a claim page - don't allow closing modal without auth
  const isClaimPage = useMemo(() => {
    if (typeof window === "undefined") return false;
    return window.location.pathname.startsWith("/claim/");
  }, []);

  const handleOpenChange = (open: boolean) => {
    // On claim pages, prevent closing modal if user is not authenticated
    if (isClaimPage && !open && !user) {
      // Don't allow closing - user must authenticate first
      return;
    }
    setOpenAuth(open);
    if (!open) {
      // Reset Facebook email state when closing modal
      setNeedsEmail(false);
      setFacebookUser(null);
    }
  };

  return (
    <Dialog open={openAuth} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-w-md"
        hideCloseButton={isClaimPage && !user}
        overlayVariant={isClaimPage && !user ? "lighter" : "default"}
        // On claim pages, disable backdrop click to close
        onInteractOutside={(e) => {
          if (isClaimPage && !user) {
            e.preventDefault();
          }
        }}
        onEscapeKeyDown={(e) => {
          if (isClaimPage && !user) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {needsEmail
              ? "Complete Facebook Registration"
              : isClaimPage
                ? "Sign in to Claim Your Listing"
                : "Sign in or sign up"}
          </DialogTitle>
          <DialogDescription>
            {needsEmail
              ? "Facebook login was successful! Please provide your email to complete registration."
              : isClaimPage
                ? "Please sign in or create an account to claim your listing."
                : "Select how you want to authenticate."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {needsEmail ? (
            // Special UI for Facebook users who need to provide email
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg">
                <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
                  <Facebook className="w-4 h-4 text-green-600" />
                </div>
                <div>
                  <p className="text-sm font-medium text-green-800">
                    Facebook Login Successful
                  </p>
                  <p className="text-xs text-green-600">
                    {facebookUser?.user_metadata?.full_name || "User"} is logged
                    in
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="auth-email-facebook"
                  className="text-sm font-medium"
                >
                  Email Address
                </label>
                <Input
                  id="auth-email-facebook"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>
                    Facebook didn&apos;t provide your email address. This is
                    normal - Facebook requires explicit permission for email
                    access.
                  </p>
                  <p>
                    We need your email to complete registration and send you
                    important updates about your listings.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setOpenAuth(false);
                      setNeedsEmail(false);
                      setFacebookUser(null);
                      setEmail("");
                      setMethod("magic");
                      setIsRegister(false);
                      if (supa) {
                        supa.auth.signOut();
                      }
                    }}
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={updateUserEmail}
                    disabled={loading || !validateEmail(email)}
                    className="flex-1"
                  >
                    {loading ? "Completing..." : "Complete"}
                  </Button>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    // Try Facebook login again
                    setNeedsEmail(false);
                    setFacebookUser(null);
                    setEmail("");
                    setMethod("magic");
                    setIsRegister(false);
                    signInWithOAuth("facebook");
                  }}
                  className="w-full text-xs"
                >
                  Try Facebook login again
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Social Login Options at the Top */}
              <div className="space-y-3">
                <div className="text-sm font-medium text-center text-muted-foreground mb-3">
                  Sign in with:
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="outline"
                    className="flex items-center justify-center gap-2 h-9 px-2"
                    onClick={() => signInWithOAuth("google")}
                    disabled={loading}
                    size="sm"
                  >
                    <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
                      <svg className="w-4 h-4" viewBox="0 0 24 24">
                        <path
                          fill="currentColor"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="currentColor"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="currentColor"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="currentColor"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    </div>
                    <span className="text-xs">Google</span>
                  </Button>

                  <Button
                    variant="outline"
                    className="flex items-center justify-center gap-2 h-9 px-2"
                    onClick={() => signInWithOAuth("facebook")}
                    disabled={loading}
                    size="sm"
                  >
                    <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
                      <Facebook className="w-4 h-4" />
                    </div>
                    <span className="text-xs">Facebook</span>
                  </Button>

                  <Button
                    variant="outline"
                    className="flex items-center justify-center gap-2 h-9 px-2"
                    onClick={() => signInWithOAuth("linkedin_oidc")}
                    disabled={loading}
                    size="sm"
                  >
                    <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
                      <Linkedin className="w-4 h-4" />
                    </div>
                    <span className="text-xs">LinkedIn</span>
                  </Button>
                </div>
              </div>

              {/* Divider */}
              <div className="relative mt-4">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">
                    or
                  </span>
                </div>
              </div>

              {/* Sign in with email section */}
              <div className="space-y-3 pt-2">
                <div className="text-sm font-medium text-muted-foreground">
                  Sign in with email
                </div>

                {/* Email/Password Toggle */}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={method === "magic" ? "default" : "outline"}
                    className="w-full text-sm"
                    onClick={() => setMethod("magic")}
                  >
                    Magic link
                  </Button>
                  <Button
                    type="button"
                    variant={method === "password" ? "default" : "outline"}
                    className="w-full text-sm"
                    onClick={() => setMethod("password")}
                  >
                    Password
                  </Button>
                </div>

                {/* Email Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="auth-email"
                    className="text-sm font-medium sr-only"
                  >
                    Email Address
                  </label>
                  <Input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                {/* Magic Link or Password Form */}
                {method === "magic" ? (
                  <div className="flex justify-end">
                    <Button
                      onClick={sendMagicLink}
                      disabled={loading}
                      className="bg-primary hover:bg-primary/90"
                    >
                      {loading ? "Sending…" : "Send sign-in link"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">
                        {isRegister ? "Create account" : "Sign in"}
                      </span>
                      <button
                        type="button"
                        className="text-sm text-primary hover:text-primary/80 underline"
                        onClick={() => setIsRegister((s) => !s)}
                      >
                        {isRegister ? "Switch to sign in" : "Create an account"}
                      </button>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="auth-password"
                        className="text-sm font-medium sr-only"
                      >
                        Password
                      </label>
                      <Input
                        id="auth-password"
                        name="password"
                        type="password"
                        autoComplete={
                          isRegister ? "new-password" : "current-password"
                        }
                        placeholder="Password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>

                    {isRegister && (
                      <div className="space-y-2">
                        <label
                          htmlFor="auth-confirm-password"
                          className="text-sm font-medium sr-only"
                        >
                          Confirm password
                        </label>
                        <Input
                          id="auth-confirm-password"
                          name="confirmPassword"
                          type="password"
                          autoComplete="new-password"
                          placeholder="Confirm password"
                          value={confirm}
                          onChange={(e) => setConfirm(e.target.value)}
                        />
                      </div>
                    )}

                    <div className="flex justify-end">
                      <Button
                        onClick={signWithPassword}
                        disabled={loading}
                        className="bg-primary hover:bg-primary/90"
                      >
                        {loading
                          ? isRegister
                            ? "Registering…"
                            : "Signing in…"
                          : isRegister
                            ? "Register"
                            : "Sign in"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
