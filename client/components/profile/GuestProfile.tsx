import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Facebook, Linkedin, Mail } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";

interface ImportMetaEnv {
  VITE_PUBLIC_SITE_URL?: string;
}

interface ImportMeta {
  env: ImportMetaEnv;
}

export function GuestProfile() {
  // State for the combined sign-up form (for non-authenticated users)
  const [userTypes, setUserTypes] = useState<string[]>([]);
  const [agree, setAgree] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showEmailSignIn, setShowEmailSignIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    password: "",
    confirmPassword: "",
    notes: "",
  });

  const supa = getSupabase();

  const signInWithOAuth = async (
    provider: "google" | "facebook" | "linkedin_oidc",
  ) => {
    if (!supa) return toast.error("Authentication not configured");
    setLoading(true);
    try {
      const oauthOptions = {
        redirectTo:
          ((import.meta as unknown as ImportMeta).env?.VITE_PUBLIC_SITE_URL as
            | string
            | undefined) ||
          (typeof window !== "undefined" ? window.location.origin : undefined),
        queryParams:
          provider === "facebook"
            ? {
                scope: "email,public_profile",
                auth_type: "rerequest",
                response_type: "code",
              }
            : provider === "google"
              ? {
                  access_type: "offline",
                  prompt: "consent",
                }
              : undefined,
      };

      const { error } = await supa.auth.signInWithOAuth({
        provider,
        options: oauthOptions,
      });

      if (error) {
        toast.error(error.message || `Failed to sign in with ${provider}`);
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : "OAuth error";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const signInWithEmail = async () => {
    if (!supa) return toast.error("Authentication not configured");
    if (!email) return toast.error("Please enter your email");
    setLoading(true);

    try {
      // Send magic link to email
      const { error } = await supa.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo:
            ((import.meta as unknown as ImportMeta).env
              ?.VITE_PUBLIC_SITE_URL as string | undefined) ||
            (typeof window !== "undefined"
              ? window.location.origin
              : undefined),
        },
      });

      if (error) {
        toast.error(error.message || "Failed to send magic link");
      } else {
        toast.success("Check your email for a sign-in link");
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : "Auth error";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const signInWithPassword = async () => {
    if (!supa) return toast.error("Authentication not configured");
    if (!email) return toast.error("Please enter your email");
    if (!password) return toast.error("Please enter your password");
    setLoading(true);

    try {
      const { error } = await supa.auth.signInWithPassword({ email, password });

      if (error) {
        toast.error(error.message || "Sign in failed");
      } else {
        toast.success("Signed in successfully");
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : "Auth error";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const isFormValid = useMemo(() => {
    const { firstName, lastName, phone, email, password, confirmPassword } =
      formData;

    const allFieldsFilled =
      firstName.trim() &&
      lastName.trim() &&
      phone.trim() &&
      email.trim() &&
      password.trim() &&
      confirmPassword.trim();

    const passwordsMatch = password === confirmPassword;

    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    const passwordValid = password.length >= 6;

    return (
      allFieldsFilled && passwordsMatch && emailValid && passwordValid && agree
    );
  }, [formData, agree]);

  const getValidationErrors = () => {
    if (!formSubmitted) return [];

    const { firstName, lastName, phone, email, password, confirmPassword } =
      formData;
    const errors = [];

    if (!firstName.trim()) errors.push("First name is required");
    if (!lastName.trim()) errors.push("Last name is required");
    if (!phone.trim()) errors.push("Phone number is required");
    if (!email.trim()) errors.push("Email is required");
    if (!password.trim()) errors.push("Password is required");
    if (!confirmPassword.trim()) errors.push("Confirm password is required");

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push("Please enter a valid email address");
    }

    if (password && password.length < 6) {
      errors.push("Password must be at least 6 characters");
    }

    if (password && confirmPassword && password !== confirmPassword) {
      errors.push("Passwords do not match");
    }

    if (!agree) {
      errors.push("You must agree to the terms and conditions");
    }

    return errors;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/10 to-primary/5"></div>
        <div className="relative container mx-auto px-4 py-16 sm:py-24">
          <div className="text-center mb-16">
            <h1 className="text-4xl sm:text-6xl font-bold text-foreground mb-6">
              Welcome to{" "}
              <span className="bg-gradient-to-r from-primary to-primary/80 bg-clip-text text-transparent">
                BoxBox
              </span>
            </h1>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              The smartest way to find and manage storage space. Join thousands
              of users who trust BoxBox for their storage needs.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-12 items-start max-w-7xl mx-auto">
            {/* Left: How it works */}
            <div className="space-y-8">
              <div className="text-center lg:text-left">
                <h2 className="text-3xl font-bold text-foreground mb-4">
                  How BoxBox Works
                </h2>
                <p className="text-muted-foreground text-lg">
                  Get started in just 3 simple steps
                </p>
              </div>

              <div className="space-y-6">
                {/* Step 1 */}
                <div className="flex gap-4 group">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-primary-foreground font-bold text-lg group-hover:scale-110 transition-transform">
                      1
                    </div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-xl font-semibold text-foreground mb-2">
                      Find a Space
                    </h3>
                    <p className="text-muted-foreground leading-relaxed">
                      Type your address, compare sizes & prices from trusted
                      storage providers near you. Live availability, clear fees.
                    </p>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex gap-4 group">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-primary-foreground font-bold text-lg group-hover:scale-110 transition-transform">
                      2
                    </div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-xl font-semibold text-foreground mb-2">
                      Book in Seconds
                    </h3>
                    <p className="text-muted-foreground leading-relaxed">
                      Pick your move-in date, checkout online, add
                      transport/insurance if you want. Instant confirmation.
                    </p>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex gap-4 group">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-primary-foreground font-bold text-lg group-hover:scale-110 transition-transform">
                      3
                    </div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-xl font-semibold text-foreground mb-2">
                      Move in & Manage
                    </h3>
                    <p className="text-muted-foreground leading-relaxed">
                      Get access details, move your stuff, and manage billing or
                      extensions from your dashboard. 24/7 support.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-card border border-border rounded-2xl p-6">
                <p className="text-muted-foreground text-sm">
                  <span className="font-semibold text-foreground">
                    For facility owners:
                  </span>{" "}
                  Connect your inventory, set pricing & rules, get paid monthly.
                </p>
              </div>
            </div>

            {/* Right: Sign up form */}
            <div className="bg-card border border-border rounded-3xl p-8 shadow-2xl">
              {/* Social Login Options at the top */}
              <div className="space-y-4 mb-8">
                <div className="text-center">
                  <div className="text-sm font-medium text-muted-foreground mb-3">
                    Sign in with:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className="flex items-center justify-center gap-2 h-9 px-2"
                      onClick={() => signInWithOAuth("google")}
                      disabled={loading}
                      type="button"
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
                      type="button"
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
                      type="button"
                      size="sm"
                    >
                      <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
                        <Linkedin className="w-4 h-4" />
                      </div>
                      <span className="text-xs">LinkedIn</span>
                    </Button>

                    <Button
                      variant="outline"
                      className="flex items-center justify-center gap-2 h-9 px-2"
                      onClick={() => setShowEmailSignIn(!showEmailSignIn)}
                      disabled={loading}
                      type="button"
                      size="sm"
                    >
                      <div className="w-4 h-4 flex items-center justify-center flex-shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <span className="text-xs">Email</span>
                    </Button>
                  </div>
                </div>

                {/* Email sign in form */}
                {showEmailSignIn && (
                  <div className="space-y-3 pt-2 border-t">
                    <div className="text-sm font-medium text-muted-foreground">
                      Sign in with email
                    </div>
                    <Input
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      type="email"
                    />
                    <Input
                      placeholder="Password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button
                        onClick={signInWithEmail}
                        disabled={loading}
                        className="flex-1 bg-primary hover:bg-primary/90"
                      >
                        {loading ? "Sending…" : "Send magic link"}
                      </Button>
                      <Button
                        onClick={signInWithPassword}
                        disabled={loading}
                        variant="outline"
                        className="flex-1"
                      >
                        {loading ? "Signing in…" : "Sign in"}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Divider */}
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">
                      or
                    </span>
                  </div>
                </div>

                {/* "Create your account" heading */}
                <div className="text-center">
                  <h3 className="text-2xl font-bold text-card-foreground mb-2">
                    Create Your Account
                  </h3>
                  <p className="text-muted-foreground">
                    Join BoxBox today and start your storage journey
                  </p>
                </div>
              </div>

              <form
                className="space-y-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  setFormSubmitted(true);
                  if (isFormValid) {
                    // eslint-disable-next-line no-console
                    console.log("Form submitted:", formData);
                  }
                }}
              >
                {/* Name fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label
                      htmlFor="first"
                      className="text-card-foreground font-medium"
                    >
                      First Name
                    </Label>
                    <Input
                      id="first"
                      placeholder="Jane"
                      className="mt-2"
                      value={formData.firstName}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          firstName: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor="last"
                      className="text-card-foreground font-medium"
                    >
                      Last Name
                    </Label>
                    <Input
                      id="last"
                      placeholder="Doe"
                      className="mt-2"
                      value={formData.lastName}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          lastName: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Contact fields */}
                <div>
                  <Label
                    htmlFor="phone"
                    className="text-card-foreground font-medium"
                  >
                    Phone Number
                  </Label>
                  <Input
                    id="phone"
                    placeholder="(+49) 123 4567"
                    className="mt-2"
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        phone: e.target.value,
                      }))
                    }
                  />
                </div>

                <div>
                  <Label
                    htmlFor="email"
                    className="text-card-foreground font-medium"
                  >
                    Email Address
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    className="mt-2"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        email: e.target.value,
                      }))
                    }
                  />
                </div>

                {/* Password fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label
                      htmlFor="pass"
                      className="text-card-foreground font-medium"
                    >
                      Password
                    </Label>
                    <Input
                      id="pass"
                      type="password"
                      placeholder="••••••••"
                      className="mt-2"
                      value={formData.password}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          password: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor="confirm"
                      className="text-card-foreground font-medium"
                    >
                      Confirm Password
                    </Label>
                    <Input
                      id="confirm"
                      type="password"
                      placeholder="••••••••"
                      className="mt-2"
                      value={formData.confirmPassword}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          confirmPassword: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* User type selection */}
                <div>
                  <Label className="text-card-foreground font-medium">
                    I am a... (optional)
                  </Label>
                  <div className="grid grid-cols-2 gap-3 mt-3">
                    {[
                      { id: "renter", label: "Renter" },
                      { id: "home-owner", label: "Home Owner" },
                      { id: "facility", label: "Storage Facility" },
                      { id: "fleet", label: "Fleet / Transport" },
                    ].map((type) => (
                      <label
                        key={type.id}
                        className="flex items-center gap-3 p-3 rounded-xl bg-muted/50 border border-border hover:bg-accent transition-colors cursor-pointer"
                      >
                        <Checkbox
                          id={type.id}
                          checked={userTypes.includes(type.id)}
                          onCheckedChange={(v) =>
                            setUserTypes((prev) =>
                              v
                                ? Array.from(new Set([...prev, type.id]))
                                : prev.filter((x) => x !== type.id),
                            )
                          }
                        />
                        <span className="text-card-foreground text-sm font-medium">
                          {type.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <Label
                    htmlFor="notes"
                    className="text-card-foreground font-medium"
                  >
                    Additional Notes (optional)
                  </Label>
                  <Textarea
                    id="notes"
                    placeholder="Anything we should know about your storage needs?"
                    className="mt-2"
                    rows={3}
                    value={formData.notes}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        notes: e.target.value,
                      }))
                    }
                  />
                </div>

                {/* Terms and submit */}
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={agree}
                      onCheckedChange={(v) => setAgree(!!v)}
                      id="agree"
                      className="mt-1"
                    />
                    <label
                      htmlFor="agree"
                      className="text-sm text-muted-foreground leading-relaxed"
                    >
                      I agree to the{" "}
                      <a
                        href="/terms"
                        className="text-primary hover:text-primary/80 underline"
                      >
                        Terms of Service
                      </a>{" "}
                      and{" "}
                      <a
                        href="/terms"
                        className="text-primary hover:text-primary/80 underline"
                      >
                        Privacy Policy
                      </a>
                    </label>
                  </div>

                  <Button
                    type="submit"
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold py-3 rounded-xl transition-all duration-200 transform hover:scale-105 disabled:opacity-50 disabled:transform-none"
                  >
                    Create Account
                  </Button>

                  {/* Validation errors - only show after form submission attempt */}
                  {formSubmitted && !isFormValid && (
                    <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3">
                      <p className="text-destructive text-sm font-medium mb-2">
                        Please complete the following:
                      </p>
                      <ul className="text-destructive text-xs space-y-1">
                        {getValidationErrors()
                          .slice(0, 3)
                          .map((error, index) => (
                            <li key={index} className="flex items-center gap-2">
                              <span className="w-1 h-1 bg-destructive rounded-full"></span>
                              {error}
                            </li>
                          ))}
                        {getValidationErrors().length > 3 && (
                          <li className="text-muted-foreground">
                            ...and {getValidationErrors().length - 3} more
                          </li>
                        )}
                      </ul>
                    </div>
                  )}
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
