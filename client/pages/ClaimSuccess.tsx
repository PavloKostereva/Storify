import { useParams, Link } from "react-router-dom";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, Mail, CheckCircle2, AlertCircle } from "lucide-react";

export default function ClaimSuccess() {
  const { claimId } = useParams<{ claimId: string }>();

  return (
    <div className="container py-4 sm:py-6 max-w-2xl mx-auto px-4">
      <Card className="border-primary/20 shadow-lg">
        <CardHeader className="space-y-2 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <Clock className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <CardTitle className="text-xl text-foreground">
                Application Submitted for Review
              </CardTitle>
              <CardDescription className="mt-0.5 text-sm">
                Your application is pending administrator approval
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* What's Next Section */}
          <div className="rounded-lg border border-primary/10 bg-accent/50 p-3.5">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              What&apos;s next?
            </h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                <span>Your application is pending administrator review</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                <span>
                  We will review your application and publish it after approval
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                <span>
                  After approval, your listing will appear in the general list
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                <span>
                  You will be able to view it in the &quot;My Listings&quot;
                  section with &quot;Approved&quot; status
                </span>
              </li>
            </ul>
          </div>

          {/* Application ID */}
          {claimId && claimId !== "unknown" && (
            <div className="rounded-lg border bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Application ID:
                </span>
                <code className="rounded-md bg-muted px-2 py-1 text-[10px] font-mono text-muted-foreground break-all">
                  {claimId}
                </code>
              </div>
            </div>
          )}

          {/* Important Notice */}
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="flex-1 space-y-1">
                <p className="text-xs font-semibold text-foreground">
                  Important
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Please wait for the administrator to approve your application.
                  After approval, your listing will appear in the general list
                  and in the &quot;My Listings&quot; section with
                  &quot;Approved&quot; status.
                </p>
              </div>
            </div>
          </div>

          {/* Email Notice */}
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <Mail className="h-3.5 w-3.5 text-primary" />
            </div>
            <p className="text-xs text-muted-foreground">
              Check your email for confirmation
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <Button asChild className="flex-1" size="default">
              <Link to="/">Return to Home</Link>
            </Button>
            <Button variant="outline" asChild className="flex-1" size="default">
              <Link to="/user">My Listings</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
