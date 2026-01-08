import { useState, useEffect } from "react";

export function useAdminAuth() {
  const [token, setToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem("admin_token") || "";
    } catch {
      return "";
    }
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return !!sessionStorage.getItem("admin_token");
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get("token");
      if (t && t !== token) {
        setToken(t);
        setIsAuthenticated(true);
        try {
          sessionStorage.setItem("admin_token", t);
        } catch {}
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    const checkAuth = () => {
      try {
        const savedToken = sessionStorage.getItem("admin_token");
        if (savedToken && savedToken !== token) {
          setToken(savedToken);
          setIsAuthenticated(true);
        }
      } catch {}
    };
    checkAuth();
  }, [token]);

  const onLogin = async (newToken: string) => {
    try {
      sessionStorage.setItem("admin_token", newToken);
      setIsAuthenticated(true);
    } catch {}
  };

  const signOut = () => {
    try {
      sessionStorage.removeItem("admin_token");
    } catch {}
    setToken("");
    setIsAuthenticated(false);
  };

  return {
    token,
    setToken,
    isAuthenticated,
    onLogin,
    signOut,
  };
}
