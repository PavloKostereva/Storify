import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { getSupabase } from "@/lib/supabase";
import { toast } from "sonner";
import { useApiMutation } from "@/hooks/useApiQuery";

function isValidIban(input: string): boolean {
  const iban = input.replace(/\s+/g, "").toUpperCase();
  if (iban.length < 15 || iban.length > 34) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0n;
  for (const ch of rearranged) {
    const digits = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) {
      remainder = (remainder * 10n + BigInt(d)) % 97n;
    }
  }
  return remainder === 1n;
}

function OrangeProgress({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const hueStart = 35; // orange
  const hueEnd = 150; // green
  const hue = hueStart + ((hueEnd - hueStart) * pct) / 100;
  const color = `hsl(${hue} 90% 50%)`;
  const darker = `hsl(${hue} 90% 40%)`;
  const glow = `0 0 18px ${color}`;
  const running = pct < 100;
  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-1 text-xs text-muted-foreground">
        <span>{running ? "Running" : "Complete"}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
      <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
        <div
          className={"h-full rounded-full " + (running ? "animate-pulse" : "")}
          style={{
            width: `${pct}%`,
            background: `linear-gradient(90deg, ${color}, ${darker})`,
            boxShadow: glow,
          }}
        />
      </div>
    </div>
  );
}

export function PaymentsDialogs() {
  const [openIBAN, setOpenIBAN] = useState(false);
  const [openVerify, setOpenVerify] = useState(false);
  const [iban, setIban] = useState("");
  const [valid, setValid] = useState(false);
  const [progress, setProgress] = useState(12);
  const [submitting, setSubmitting] = useState(false);

  // React Query mutation for saving IBAN
  const saveIbanMutation = useApiMutation<
    { ok: boolean; message?: string; error?: string },
    { iban: string }
  >("/save-iban", "POST", {
    onSuccess: (data) => {
      if (data.ok) {
        toast.success(data.message || "IBAN saved successfully");
        setOpenIBAN(false);
        setOpenVerify(true);
        setSubmitting(false);
      } else {
        toast.error(data.error || "Failed to save IBAN");
        setSubmitting(false);
      }
    },
    onError: (error) => {
      console.error("Error saving IBAN:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Failed to save IBAN";
      toast.error(errorMessage);
      setSubmitting(false);
    },
  });

  useEffect(() => {
    const maybeOpen = () => {
      try {
        if (
          typeof window !== "undefined" &&
          window.location.hash === "#payments"
        ) {
          setOpenIBAN(true);
        }
      } catch {}
    };
    maybeOpen();
    const onHash = () => maybeOpen();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const v = isValidIban(iban);
    setValid(v);
  }, [iban]);

  useEffect(() => {
    if (!openVerify) return;
    setProgress(12);
    let raf: number | undefined;
    let start: number | undefined;
    const run = (ts: number) => {
      if (!start) start = ts;
      const elapsed = ts - start;
      const pct = Math.min(100, 12 + (elapsed / 4000) * 88);
      setProgress(pct);
      if (pct < 100) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [openVerify]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || submitting || saveIbanMutation.isPending) return;

    const supa = getSupabase();
    if (!supa) {
      toast.error("Database not configured");
      return;
    }

    // Get auth token to verify user is signed in
    const session = (await supa.auth.getSession()).data.session;
    const token = session?.access_token;

    if (!token) {
      toast.error("Please sign in to save your IBAN");
      return;
    }

    setSubmitting(true);
    saveIbanMutation.mutate({ iban });
  };

  const done = Math.round(progress) >= 100;

  return (
    <>
      <Dialog open={openIBAN} onOpenChange={setOpenIBAN}>
        <DialogContent className="max-w-md bg-card text-card-foreground border border-border">
          <DialogHeader>
            <DialogTitle>Payments</DialogTitle>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-3">
            <div>
              <label htmlFor="iban" className="text-xs text-muted-foreground">
                IBAN
              </label>
              <Input
                id="iban"
                inputMode="text"
                autoComplete="off"
                placeholder="DE89 3704 0044 0532 0130 00"
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
              />
              <div className="mt-1 text-xs min-h-4">
                {!iban ? (
                  <span className="text-muted-foreground">
                    Enter your IBAN to start verification.
                  </span>
                ) : valid ? (
                  <span className="text-emerald-400">IBAN looks valid.</span>
                ) : (
                  <span className="text-rose-400">Invalid IBAN format.</span>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpenIBAN(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!valid || submitting || saveIbanMutation.isPending}
              >
                {submitting || saveIbanMutation.isPending
                  ? "Submitting..."
                  : "Submit"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={openVerify} onOpenChange={setOpenVerify}>
        <DialogContent className="max-w-md bg-card text-card-foreground border border-border">
          <DialogHeader>
            <DialogTitle>
              {done ? "Verification complete" : "Verification in progress"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <OrangeProgress value={progress} />
            <div
              role="status"
              aria-live="polite"
              className="text-sm text-muted-foreground"
            >
              {done
                ? "Verification finished. You can now upload your first listing."
                : "Our representative will be in contact with you to complete the verification process."}
            </div>
            {done && (
              <div className="pt-1">
                <Button asChild className="w-full">
                  <a href="/user">Upload a listing</a>
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
