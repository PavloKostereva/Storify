import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

interface I18nProviderProps {
  children: React.ReactNode;
}

export default function I18nProvider({ children }: I18nProviderProps) {
  const { i18n } = useTranslation();
  const [isReady, setIsReady] = useState(i18n.isInitialized);

  useEffect(() => {
    if (i18n.isInitialized) {
      setIsReady(true);
    } else {
      const handleInitialized = () => {
        setIsReady(true);
      };

      i18n.on("initialized", handleInitialized);

      const timeout = setTimeout(() => {
        if (i18n.isInitialized) {
          setIsReady(true);
        }
      }, 100);

      return () => {
        i18n.off("initialized", handleInitialized);
        clearTimeout(timeout);
      };
    }
  }, [i18n]);

  if (!isReady) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-sm text-muted-foreground">
            Loading translations...
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
