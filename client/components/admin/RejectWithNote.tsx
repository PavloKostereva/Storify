import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { fetchApi } from "@/hooks/useAdminData";

interface RejectWithNoteProps {
  id: string;
  token: string;
  onDone: () => void;
  disabled?: boolean;
}

export default function RejectWithNote({
  id,
  token,
  onDone,
  disabled,
}: RejectWithNoteProps) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Button
        size="sm"
        variant="destructive"
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        Reject
      </Button>
      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-background rounded-md p-4 w-[420px] shadow-lg">
            <div className="font-medium mb-2">Reject listing</div>
            <div className="text-xs text-muted-foreground mb-2">
              Optionally include a note with the reason.
            </div>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Reason"
              className="min-h-[80px]"
            />
            <div className="mt-3 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    // Handle listing rejection (ghost claims are now in listings table)
                    const resp = await fetchApi(
                      `/api/admin/listings/${encodeURIComponent(id)}`,
                      {
                        method: "PATCH",
                        headers: {
                          "Content-Type": "application/json",
                          "x-admin-token": token,
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                          status: "rejected",
                          moderation_note: note || undefined,
                        }),
                      },
                    );
                    const js = await resp.json().catch(() => ({}));
                    if (!resp.ok || js.ok === false)
                      throw new Error(js?.error || resp.statusText);
                    toast.success("Rejected");
                    setOpen(false);
                    onDone();
                  } catch (e: unknown) {
                    const error = e instanceof Error ? e : new Error(String(e));
                    toast.error(error.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Reject
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
