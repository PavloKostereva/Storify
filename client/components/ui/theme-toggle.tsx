import { Moon, Star } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  const toggleTheme = () => {
    setTheme(theme === "light" ? "dark" : "light");
  };

  return (
    <button
      onClick={toggleTheme}
      className={cn(
        "relative inline-flex h-8 w-16 items-center rounded-full border border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
        theme === "dark"
          ? "bg-gray-900 shadow-lg"
          : "bg-gradient-to-r from-gray-300 via-gray-100 to-gray-300 shadow-lg",
      )}
      role="switch"
      aria-checked={theme === "dark"}
      aria-label="Toggle theme"
    >
      <span
        className={cn(
          "pointer-events-none inline-block h-6 w-6 transform rounded-full shadow-lg ring-0 transition-transform duration-200 ease-in-out",
          theme === "dark"
            ? "translate-x-1 bg-white"
            : "translate-x-9 bg-black",
        )}
      />
      <div className="absolute inset-0 flex items-center justify-between px-1.5">
        <div
          className={cn(
            "flex items-center justify-center",
            theme === "light" ? "opacity-100" : "opacity-0",
          )}
        >
          <svg
            className="h-3.5 w-3.5 text-gray-600"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            <path d="M8.5 8.5l1.5 1.5M14 14l1.5 1.5M8.5 15.5l1.5-1.5M14 10l1.5-1.5" />
            <path d="M15.5 8.5l-1.5 1.5M10 14l-1.5 1.5M15.5 15.5l-1.5-1.5M10 10l-1.5-1.5" />
            <path d="M18.5 6.5l-1 1M7 17l-1 1M18.5 17.5l-1-1M7 7l-1-1" />
            <path d="M17.5 18.5l1-1M6 7l1-1M17.5 6.5l1 1M6 17l1 1" />
          </svg>
        </div>
        <div
          className={cn(
            "flex items-center justify-center",
            theme === "dark" ? "opacity-100" : "opacity-0",
          )}
        >
          <div className="flex items-center gap-0.5">
            <Moon className="h-3.5 w-3.5 text-white" />
            <div className="flex flex-col gap-0.5">
              <Star className="h-1.5 w-1.5 text-white fill-white" />
              <Star className="h-1 w-1 text-white fill-white" />
            </div>
          </div>
        </div>
      </div>
    </button>
  );
}
