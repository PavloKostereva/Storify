import { useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <div className="container py-12 sm:py-24 overflow-x-hidden">
      <div className="mx-auto max-w-md text-center px-4">
        <h1 className="text-3xl sm:text-4xl font-bold mb-2">404</h1>
        <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6">
          Oops! Page not found
        </p>
        <a
          href="/"
          className="text-sm sm:text-base text-primary underline underline-offset-4"
        >
          Return to Home
        </a>
      </div>
    </div>
  );
};

export default NotFound;
