import { useEffect, useRef } from "react";
import { useChatEnsurer } from "@/hooks/useChatEnsurer";

interface AutoChatEnsurerProps {
  listingId: string;
  ownerEmail: string;
  title?: string;
  bookingId?: string;
}

export function AutoChatEnsurer({
  listingId,
  ownerEmail,
  title,
  bookingId,
}: AutoChatEnsurerProps) {
  const { ensureChatExists } = useChatEnsurer();
  const lastParamsRef = useRef<string>("");

  useEffect(() => {
    // Create a unique key for this combination of params
    const paramsKey = `${listingId}-${ownerEmail}-${title || ""}-${bookingId || ""}`;

    // Only call if params changed (not if ensureChatExists function reference changed)
    if (listingId && ownerEmail && paramsKey !== lastParamsRef.current) {
      lastParamsRef.current = paramsKey;
      ensureChatExists(listingId, ownerEmail, title, bookingId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId, ownerEmail, title, bookingId]);

  return null; // This component doesn't render anything
}
