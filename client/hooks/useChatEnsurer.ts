import { useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { useApiMutation } from "@/hooks/useApiQuery";

export function useChatEnsurer() {
  const auth = useAuth();

  const ensureChatMutation = useApiMutation<
    { ok: boolean },
    {
      buyerEmail: string;
      ownerEmail: string;
      listingId: string;
      bookingId?: string;
      title?: string;
    }
  >("/ensure/chat-exists", "POST", {
    retry: false, // Disable retry to prevent infinite loops
    onError: (error) => {
      // Silently handle errors - chat creation failures are not critical
      // They'll be retried on next page load if needed
      console.warn("Chat ensure error (non-critical):", error);
    },
  });

  const ensureChatExists = useCallback(
    async (
      listingId: string,
      ownerEmail: string,
      title?: string,
      bookingId?: string,
    ) => {
      if (!auth?.user?.email || !ownerEmail) return;

      ensureChatMutation.mutate({
        buyerEmail: auth.user.email,
        ownerEmail,
        listingId,
        bookingId,
        title,
      });
    },
    [auth?.user?.email, ensureChatMutation],
  );

  return { ensureChatExists };
}
