import { Link, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertCircle, Lightbulb } from "lucide-react";

export default function ClaimInvalid() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  return (
    <div className="w-full min-h-screen flex items-start justify-center pt-12 sm:pt-16 lg:pt-20 px-4 sm:px-6">
      <Card className="w-full max-w-lg sm:max-w-xl lg:max-w-2xl border-primary/20 shadow-xl">
        <CardHeader className="pb-4 sm:pb-6">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-destructive/10 dark:bg-destructive/20 flex-shrink-0">
              <AlertCircle className="h-6 w-6 sm:h-7 sm:w-7 text-destructive" />
            </div>
            <CardTitle className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground">
              Invalid Claim Link
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 sm:space-y-5">
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            This link is invalid or has expired. The claim token may be
            incorrect, or the listing may no longer be available.
          </p>

          {token && (
            <div className="bg-muted/50 dark:bg-muted/30 p-3 sm:p-4 rounded-lg border border-border/50">
              <p className="text-xs sm:text-sm font-semibold mb-1.5 sm:mb-2 text-foreground">
                Token used:
              </p>
              <p className="text-xs sm:text-sm font-mono text-muted-foreground break-all bg-background/50 dark:bg-background/30 p-2 rounded border border-border/30">
                {token}
              </p>
            </div>
          )}

          <div className="bg-accent/50 dark:bg-accent/20 p-4 sm:p-5 rounded-lg border border-primary/10">
            <div className="flex items-start gap-2 sm:gap-3 mb-2 sm:mb-3">
              <Lightbulb className="h-4 w-4 sm:h-5 sm:w-5 text-primary flex-shrink-0 mt-0.5" />
              <p className="text-sm sm:text-base font-semibold text-foreground">
                How to use claim links:
              </p>
            </div>
            <div className="text-xs sm:text-sm text-muted-foreground space-y-2 pl-6 sm:pl-8">
              <p>
                Use the format:{" "}
                <code className="font-mono bg-background/80 dark:bg-background/40 px-1.5 py-0.5 rounded text-foreground border border-border/50">
                  /claim/YOUR-TOKEN-HERE
                </code>
              </p>
              <p>
                Example:{" "}
                <code className="font-mono bg-background/80 dark:bg-background/40 px-1.5 py-0.5 rounded text-foreground border border-border/50">
                  /claim/test-token-123
                </code>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 pt-2 flex-wrap">
            <Button
              asChild
              className="w-full sm:flex-1 h-11 sm:h-12 text-sm sm:text-base font-semibold bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary shadow-lg"
              size="lg"
            >
              <Link to="/">Return to Home</Link>
            </Button>
            {token && (
              <Button
                variant="outline"
                onClick={() => (window.location.href = `/claim/${token}`)}
                className="w-full sm:flex-1 h-11 sm:h-12 text-sm sm:text-base font-semibold border-2 hover:bg-primary/5 hover:border-primary transition-all"
                size="lg"
              >
                Try Direct Link
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => window.location.reload()}
              className="w-full sm:flex-1 h-11 sm:h-12 text-sm sm:text-base font-semibold border-2 hover:bg-primary/5 hover:border-primary transition-all"
              size="lg"
            >
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
