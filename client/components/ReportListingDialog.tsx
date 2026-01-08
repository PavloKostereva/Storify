import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useMutation } from "@tanstack/react-query";
import type { Listing } from "@/stores/useListingsStore";
import { useAuth } from "@/context/AuthContext";

interface ReportListingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listing: Listing;
}

const REPORT_REASONS = [
  "Inappropriate content",
  "Spam or fake listing",
  "Incorrect information",
  "Duplicate listing",
  "Violates terms of service",
  "Misleading photos or description",
  "Price is incorrect or misleading",
  "Location or address is wrong",
  "Storage size (sqm) is inaccurate",
  "Features or amenities are false",
  "Contact information is invalid",
  "Listing is no longer available",
  "Owner is unresponsive or unprofessional",
  "Safety or security concerns",
  "Access restrictions not clearly stated",
  "Hidden fees or charges",
  "Booking terms are unclear or unfair",
  "Property condition is misrepresented",
  "Insurance or liability issues",
  "Violates local regulations",
  "Copyright or trademark infringement",
  "Harassment or discrimination",
  "Other",
] as const;

export function ReportListingDialog({
  open,
  onOpenChange,
  listing,
}: ReportListingDialogProps) {
  const { user } = useAuth();
  const [reason, setReason] = useState<string>("");
  const [details, setDetails] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const reportMutation = useMutation({
    mutationFn: async (data: {
      listingId: string;
      reason: string;
      details?: string;
      userEmail?: string;
      userId?: string;
    }) => {
      try {
        const response = await fetch("/api/report-listing", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(data),
        });

        const result = await response.json().catch(() => {
          throw new Error("Failed to parse server response");
        });

        if (!response.ok) {
          throw new Error(result.error || "Failed to submit report");
        }

        return result;
      } catch (error) {
        if (error instanceof Error) {
          throw error;
        }
        throw new Error("Unknown error occurred");
      }
    },
    onSuccess: () => {
      toast.success("Report submitted successfully");
      setReason("");
      setDetails("");
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to submit report");
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!reason) {
      toast.error("Please select a reason for reporting");
      return;
    }

    setIsSubmitting(true);
    try {
      await reportMutation.mutateAsync({
        listingId: listing.id,
        reason,
        details: details.trim() || undefined,
        userEmail: user?.email || undefined,
        userId: user?.id || undefined,
      });
    } catch (error) {
      // Error is handled by mutation onError
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isSubmitting) {
      setReason("");
      setDetails("");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Report Listing</DialogTitle>
          <DialogDescription>
            Help us maintain quality by reporting problematic listings.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reason">
              Reason for reporting <span className="text-destructive">*</span>
            </Label>
            <Select
              value={reason}
              onValueChange={setReason}
              disabled={isSubmitting}
            >
              <SelectTrigger id="reason" className="w-full">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent
                className="max-h-[300px] overflow-y-auto z-[10003]"
                position="popper"
              >
                {REPORT_REASONS.map((r) => (
                  <SelectItem
                    key={r}
                    value={r}
                    className="cursor-pointer whitespace-normal break-words"
                  >
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="details">
              Additional details{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="details"
              placeholder="Please provide more details about the issue..."
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              disabled={isSubmitting}
              rows={4}
              className="resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || !reason}>
              {isSubmitting ? "Submitting..." : "Submit Report"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
