import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock } from "lucide-react";

export default function ClaimExpired() {
  return (
    <div className="w-full min-h-screen flex items-start justify-center pt-12 sm:pt-16 lg:pt-20 px-4 sm:px-6">
      <Card className="w-full max-w-lg sm:max-w-xl lg:max-w-2xl border-primary/20 shadow-xl">
        <CardHeader className="pb-4 sm:pb-6">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-orange-100 dark:bg-orange-900/30 flex-shrink-0">
              <Clock className="h-6 w-6 sm:h-7 sm:w-7 text-orange-600 dark:text-orange-400" />
            </div>
            <CardTitle className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground">
              Claim Link Expired
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 sm:space-y-6">
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            This claim link has expired. Claim links are only valid for a
            limited time. Please contact support if you believe this is an
            error.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 pt-2">
            <Button
              asChild
              className="w-full sm:flex-1 h-11 sm:h-12 text-sm sm:text-base font-semibold bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary shadow-lg"
              size="lg"
            >
              <Link to="/">Return to Home</Link>
            </Button>
            <Button
              variant="outline"
              asChild
              className="w-full sm:flex-1 h-11 sm:h-12 text-sm sm:text-base font-semibold border-2 hover:bg-primary/5 hover:border-primary transition-all"
              size="lg"
            >
              <Link to="/support">Contact Support</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
