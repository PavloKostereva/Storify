import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { getSupabase } from "@/lib/supabase";
import type { User, Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";

type AuthContextType = {
  user: User | null;
  session: Session | null;
  signOut: () => Promise<void>;
  openAuth: boolean;
  setOpenAuth: (v: boolean) => void;
  getAccessToken: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [openAuth, setOpenAuth] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    const supa = getSupabase();
    if (!supa) return;

    let mounted = true;
    (async () => {
      try {
        const { data } = await supa.auth.getSession();
        if (!mounted) return;
        setSession(data.session ?? null);
        setUser(data.session?.user ?? null);
      } catch {
        // ignore
      }
    })();

    const { data: sub } = supa.auth.onAuthStateChange((event, sess) => {
      setSession(sess ?? null);
      setUser(sess?.user ?? null);
      try {
        if (sess?.user && sess?.access_token) {
          // close any open auth modal when signed in
          setOpenAuth(false);

          // Ensure profile exists
          (async () => {
            try {
              const token = sess?.access_token;
              if (!token) return;

              // First, try to save referral code to user metadata if it exists in localStorage
              const referralCode = localStorage.getItem("referral_code");
              if (
                referralCode &&
                sess?.user &&
                !sess.user.user_metadata?.referred_by
              ) {
                try {
                  const currentSupabase = getSupabase();
                  if (currentSupabase) {
                    await currentSupabase.auth.updateUser({
                      data: {
                        ...sess.user.user_metadata,
                        referred_by: referralCode.toUpperCase(),
                      },
                    });
                    // console.log("📝 Referral code saved to user metadata in AuthContext:", referralCode);
                    localStorage.removeItem("referral_code");
                  }
                } catch (e) {
                  console.error(
                    "Failed to save referral code in AuthContext:",
                    e,
                  );
                }
              }

              // Wait a bit to ensure user metadata is updated
              await new Promise((resolve) => setTimeout(resolve, 500));

              // Ensure profile exists (this will read referred_by from user_metadata)
              // Use queryClient to make API call with React Query
              if (token) {
                try {
                  const cached = queryClient.getQueryData([
                    "ensure-profile",
                    token,
                  ]);
                  if (cached) {
                    return;
                  }

                  await queryClient.fetchQuery({
                    queryKey: ["ensure-profile", token],
                    queryFn: async () => {
                      try {
                        const response = await api.post(
                          "/ensure-profile",
                          {},
                          {
                            headers: { Authorization: `Bearer ${token}` },
                          },
                        );
                        return response.data;
                      } catch (error) {
                        const axiosError = error as {
                          response?: { status?: number };
                          name?: string;
                        };
                        if (
                          axiosError.name === "CancelledError" ||
                          axiosError.response?.status === 401
                        ) {
                          return {};
                        }
                        throw error;
                      }
                    },
                    staleTime: Infinity,
                    retry: false,
                  });
                } catch (error) {
                  const err = error as { name?: string };
                  if (err.name === "CancelledError") {
                    return;
                  }
                }
              }

              // Tie existing listings (by email) to this account across browsers
              try {
                await queryClient.fetchQuery({
                  queryKey: ["listings-claim", token],
                  queryFn: async () => {
                    const response = await api.post(
                      "/listings/claim",
                      {},
                      {
                        headers: { Authorization: `Bearer ${token}` },
                      },
                    );
                    return response.data;
                  },
                  staleTime: Infinity, // Only run once per token
                });
              } catch (error) {
                console.error("Error claiming listings:", error);
              }
            } catch (error) {
              console.error("Error in auth callback:", error);
            }
          })();
        }
      } catch {}
    });

    return () => {
      mounted = false;
      try {
        sub?.subscription.unsubscribe();
      } catch {}
    };
  }, []);

  const signOut = useCallback(async () => {
    const supa = getSupabase();
    if (!supa) return;
    try {
      await supa.auth.signOut();
    } catch {
      // ignore
    }
    setUser(null);
    setSession(null);
    // Reset any auth modal state when signing out
    setOpenAuth(false);
  }, []);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const supa = getSupabase();
    if (!supa) return null;
    try {
      const { data } = await supa.auth.getSession();
      return data.session?.access_token || null;
    } catch {
      return null;
    }
  }, []);

  const value: AuthContextType = {
    user,
    session,
    signOut,
    openAuth,
    setOpenAuth,
    getAccessToken,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
