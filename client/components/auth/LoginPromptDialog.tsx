import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Heart } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface LoginPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LoginPromptDialog({
  open,
  onOpenChange,
}: LoginPromptDialogProps) {
  const { actualTheme } = useTheme();
  const [isAnimating, setIsAnimating] = useState(false);
  const auth = useAuth();

  const isDark = actualTheme === "dark";

  const handleLogin = () => {
    setIsAnimating(true);
    setTimeout(() => {
      try {
        auth?.setOpenAuth(true);
      } catch {}
      onOpenChange(false);
      setIsAnimating(false);
    }, 200);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-8 text-center z-[9999] bg-background border border-border">
        <DialogHeader>
          {/* Success Icon */}
          <div
            className={`mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full ${isDark ? "bg-gray-100" : "bg-gray-200"}`}
          >
            <Heart
              className={`h-8 w-8 ${isDark ? "text-gray-600" : "text-gray-700"}`}
            />
          </div>

          <DialogTitle
            className={`text-2xl font-bold mb-2 ${isDark ? "text-white" : "text-gray-900"}`}
          >
            Sign In Required
          </DialogTitle>

          <DialogDescription
            className={`mb-8 ${isDark ? "text-gray-300" : "text-gray-600"}`}
          >
            Please sign in to save your favorite storage units.
          </DialogDescription>
        </DialogHeader>

        {/* Action Button */}
        <Button
          onClick={handleLogin}
          className="w-full bg-purple-600 hover:bg-purple-700 text-white font-semibold py-3 px-6 rounded-lg shadow-lg transition-colors"
          disabled={isAnimating}
        >
          {isAnimating ? "Redirecting..." : "Sign In"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
