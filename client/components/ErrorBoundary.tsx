import React from "react";
import { Button } from "@/components/ui/button";

type State = { hasError: boolean; error?: Error };
type Props = { children: React.ReactNode; resetKey?: string };

export default class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    try {
      console.error("ErrorBoundary caught:", error, info);
    } catch {}
  }

  componentDidUpdate(prevProps: Props) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: undefined });
    }
  }

  reset = () => {
    this.setState({ hasError: false, error: undefined });
    try {
      window.history.pushState({}, "", window.location.pathname);
      window.location.reload();
    } catch (e) {
      console.error("Reset failed:", e);
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="container py-8 sm:py-12 overflow-x-hidden">
          <div className="rounded-lg border bg-card p-4 sm:p-6 mx-2 sm:mx-auto max-w-2xl">
            <h2 className="text-base sm:text-lg font-semibold">
              Something went wrong
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              An unexpected error occurred while loading this page. You can try
              reloading or go back to the listings.
            </p>
            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <Button
                variant="default"
                onClick={() => {
                  window.location.reload();
                }}
                className="text-xs sm:text-sm w-full sm:w-auto"
              >
                Reload Page
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  window.location.href = "/";
                }}
                className="text-xs sm:text-sm w-full sm:w-auto"
              >
                Go to Home
              </Button>
            </div>
            <details className="mt-3 text-[10px] sm:text-xs text-muted-foreground">
              <summary className="cursor-pointer hover:text-foreground">
                Technical details
              </summary>
              <pre className="mt-2 whitespace-pre-wrap overflow-auto max-h-40 text-[9px] sm:text-[10px]">
                {String(this.state.error)}
              </pre>
            </details>
          </div>
        </div>
      );
    }

    return this.props.children as React.ReactElement;
  }
}
