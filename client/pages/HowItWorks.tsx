import { useAuth } from "@/context/AuthContext";
import { useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { GuestProfile } from "@/components/profile/GuestProfile";

export default function HowItWorks() {
  const auth = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof window !== "undefined" && auth && auth.user) {
      const timer = setTimeout(() => {
        navigate("/profile", { replace: true });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [auth, navigate]);
  return <GuestProfile />;
}
