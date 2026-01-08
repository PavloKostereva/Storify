import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";

export default function AuthCallback() {
  const navigate = useNavigate();
  const supa = getSupabase();

  useEffect(() => {
    const handleCallback = async () => {
      if (!supa) {
        console.error("❌ Supabase client not available");
        navigate("/");
        return;
      }

      try {
        // Supabase automatically handles OAuth callbacks from URL hash/query params
        const { data, error } = await supa.auth.getSession();

        if (error) {
          console.error("❌ Auth callback error:", error);
          toast.error("Authentication failed. Please try again.");

          // Clean URL
          window.history.replaceState({}, document.title, "/");
          navigate("/");
          return;
        }

        if (data.session) {
          // Auto-save referral code from localStorage to user metadata if not already set
          const referralCode = localStorage.getItem("referral_code");
          if (
            referralCode &&
            data.session.user &&
            !data.session.user.user_metadata?.referred_by
          ) {
            try {
              await supa.auth.updateUser({
                data: {
                  ...data.session.user.user_metadata,
                  referred_by: referralCode.toUpperCase(),
                },
              });
              // Wait for metadata to be saved
              await new Promise((resolve) => setTimeout(resolve, 1000));
              // Clear referral code from localStorage after saving
              localStorage.removeItem("referral_code");
            } catch (e) {
              console.error("Failed to save referral code:", e);
            }
          }

          toast.success("Successfully signed in!");

          // Check if there's a saved redirect path (e.g., from claim page)
          const savedRedirectPath = localStorage.getItem("auth_redirect_path");
          if (
            savedRedirectPath &&
            savedRedirectPath !== "/" &&
            savedRedirectPath !== "/auth/v1/callback"
          ) {
            localStorage.removeItem("auth_redirect_path");
            // Clean URL parameters
            window.history.replaceState({}, document.title, savedRedirectPath);
            navigate(savedRedirectPath);
            return;
          }

          // Clean URL parameters
          window.history.replaceState({}, document.title, "/");

          // Redirect to home or profile
          navigate("/");
        } else {
          console.warn("⚠️ No session found after callback");
          navigate("/");
        }
      } catch (err: unknown) {
        console.error("❌ Auth callback exception:", err);
        toast.error("Authentication error occurred");
        navigate("/");
      }
    };

    handleCallback();
  }, [supa, navigate]);

  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center space-y-4">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
        <p className="text-muted-foreground">Completing authentication...</p>
      </div>
    </div>
  );
}
