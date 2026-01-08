import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import { getSupabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslation } from "react-i18next";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useApiMutation, useApiQuery } from "@/hooks/useApiQuery";

interface ConversationHint {
  booking_id?: string | null;
  listing_id?: string | null;
}

export type Conversation = {
  id: string;
  subject: string | null;
  last_message_at: string;
  booking_id?: string | null;
  listing_id?: string | null;
  messages?: Message[];
  messageCount?: number;
  owner_email?: string;
  other_participant_email?: string | null;
  listing_title?: string | null;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_email: string;
  content: string;
  created_at: string;
};

export function ChatPanel({ currentEmail }: { currentEmail: string }) {
  const { t } = useTranslation();
  const supa = getSupabase();
  const [convos, setConvos] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [readConversations, setReadConversations] = useState<Set<string>>(
    () => {
      // Load read conversations from localStorage on component mount
      try {
        const saved = localStorage.getItem("readConversations");
        return saved ? new Set(JSON.parse(saved)) : new Set();
      } catch {
        return new Set();
      }
    },
  );
  const listRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<ConversationHint | null>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  const canChat = useMemo(() => {
    return !!supa && !!currentEmail && typeof currentEmail === "string";
  }, [supa, currentEmail]);

  const {
    data: conversationsData,
    isLoading: conversationsLoading,
    refetch: refetchConversations,
  } = useApiQuery<{
    success: boolean;
    conversations?: Conversation[];
  }>(["conversations", currentEmail], "/conversations", {
    enabled: canChat,
    retry: 1,
    staleTime: 5000, // 5 seconds
    refetchOnWindowFocus: false,
  });

  // Update conversations state when data changes
  useEffect(() => {
    if (conversationsData?.success && conversationsData.conversations) {
      // Debug: log conversations to see what data we're getting
      console.log(
        "[ChatPanel] Conversations data:",
        conversationsData.conversations.map((c: Conversation) => ({
          id: c.id,
          subject: c.subject,
          other_participant_email: c.other_participant_email,
          owner_email: c.owner_email,
          messageCount: c.messageCount,
        })),
      );
      setConvos(conversationsData.conversations);

      // Update read conversations state based on current conversations
      // If a conversation has no messages or all messages are from current user, mark as read
      const newReadConversations = new Set(readConversations);
      conversationsData.conversations.forEach((conv: Conversation) => {
        if (conv.messages && conv.messages.length > 0) {
          const hasUnreadMessages = conv.messages.some(
            (msg) =>
              msg.sender_email &&
              msg.sender_email.toLowerCase() !== currentEmail.toLowerCase(),
          );
          if (!hasUnreadMessages) {
            newReadConversations.add(conv.id);
          }
        }
      });

      if (newReadConversations.size !== readConversations.size) {
        setReadConversations(newReadConversations);
        try {
          localStorage.setItem(
            "readConversations",
            JSON.stringify([...newReadConversations]),
          );
        } catch (e) {
          console.error("Error saving read conversations to localStorage:", e);
        }
      }
    }
  }, [conversationsData, currentEmail, readConversations]);

  // Helper function to refresh conversations (for backward compatibility)
  const refreshConversations = useCallback(async () => {
    const result = await refetchConversations();
    if (result.data?.success && result.data.conversations) {
      return result.data.conversations;
    }
    return null;
  }, [refetchConversations]);

  // Mark messages as read mutation
  const markReadMutation = useApiMutation<
    { ok: boolean },
    { conversationId: string; userEmail: string }
  >("/mark-messages-read", "POST");

  // Send message mutation
  const sendMessageMutation = useApiMutation<
    { success: boolean; message?: Message; error?: string },
    {
      conversationId: string;
      senderEmail: string;
      content: string;
    }
  >("/send-message", "POST", {
    onSuccess: async (data) => {
      if (data.success && data.message) {
        // Remove optimistic message and add real one
        setMessages((prev) =>
          prev.filter((m) => !m.id.startsWith("local-")).concat(data.message!),
        );

        // Update conversations list to reflect the new message
        const updatedConversations = await refreshConversations();

        // Update messages if we have the updated conversation
        if (updatedConversations) {
          const updatedConv = updatedConversations.find(
            (conv) => conv.id === selected,
          );
          if (updatedConv && updatedConv.messages) {
            setMessages(updatedConv.messages);
          }
        }

        // Update conversations list
        setConvos(updatedConversations);
      } else {
        // Remove optimistic message on error
        setMessages((prev) => prev.filter((m) => !m.id.startsWith("local-")));
      }
    },
    onError: () => {
      // Remove optimistic message on error
      setMessages((prev) => prev.filter((m) => !m.id.startsWith("local-")));
    },
  });

  const markConversationAsRead = useCallback(
    async (conversationId: string) => {
      try {
        markReadMutation.mutate({
          conversationId,
          userEmail: currentEmail,
        });

        const newReadConversations = new Set([
          ...readConversations,
          conversationId,
        ]);
        setReadConversations(newReadConversations);

        // Save to localStorage
        try {
          localStorage.setItem(
            "readConversations",
            JSON.stringify([...newReadConversations]),
          );
        } catch (e) {
          console.error("Error saving read conversations to localStorage:", e);
        }
      } catch (error) {
        console.error("Error marking conversation as read:", error);
      }
    },
    [markReadMutation, currentEmail, readConversations],
  );

  // Clear read conversations when email changes (user logout/login)
  useEffect(() => {
    if (!currentEmail) {
      setReadConversations(new Set());
      try {
        localStorage.removeItem("readConversations");
      } catch (e) {
        console.error(
          "Error clearing read conversations from localStorage:",
          e,
        );
      }
    }
  }, [currentEmail]);

  useEffect(() => {
    if (!canChat) {
      return;
    }
    let sub: RealtimeChannel | null = null;
    (async () => {
      try {
        await refreshConversations();
      } catch (err) {
        console.error("Exception loading conversations:", err);
      }

      try {
        const raw = localStorage.getItem("open_conversation_hint");
        hintRef.current = raw ? JSON.parse(raw) : null;
      } catch {
        hintRef.current = null;
      }

      const tryAutoSelect = (rows: Conversation[]) => {
        if (selected) return false;
        let target: Conversation | undefined;
        const hint = hintRef.current;
        if (hint && Array.isArray(rows)) {
          if (hint.booking_id) {
            target = rows.find((c) => c.booking_id === hint.booking_id);
          }
          if (!target && hint?.listing_id) {
            target = rows.find((c) => c.listing_id === hint.listing_id);
          }
        }
        if (!target && rows && rows.length) target = rows[0];
        if (target) {
          setSelected(target.id);
          try {
            localStorage.removeItem("open_conversation_hint");
          } catch {}
          hintRef.current = null;
          return true;
        }
        return false;
      };
      tryAutoSelect(convos || []);

      // Short polling to catch newly created conversation after webhook/claim
      try {
        if (!selected && hintRef.current && !pollTimerRef.current) {
          let attempts = 0;
          pollTimerRef.current = setInterval(async () => {
            attempts++;
            try {
              const conversations = await refreshConversations();
              if (conversations && tryAutoSelect(conversations)) {
                clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
            } catch {}
            if (attempts >= 15 && pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          }, 1500);
        }
      } catch {}

      sub = supa!
        .channel("convos")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages" },
          async (payload) => {
            const m = payload.new as Message;
            // Ensure the conversation exists locally
            let added = false;
            setConvos((prev) => {
              const exists = prev.find((c) => c.id === m.conversation_id);
              if (exists) {
                return prev
                  .map((c) =>
                    c.id === m.conversation_id
                      ? { ...c, last_message_at: m.created_at }
                      : c,
                  )
                  .sort(
                    (a, b) =>
                      new Date(b.last_message_at).getTime() -
                      new Date(a.last_message_at).getTime(),
                  );
              }
              added = true;
              return prev;
            });
            if (added) {
              try {
                // Reload conversations from API
                const conversations = await refreshConversations();
                if (conversations) {
                  // Auto-select if hint matches
                  const hint = hintRef.current;
                  if (hint) {
                    const matchingConv = conversations.find(
                      (conv: Conversation) =>
                        (hint.booking_id &&
                          conv.booking_id === hint.booking_id) ||
                        (hint.listing_id &&
                          conv.listing_id === hint.listing_id),
                    );
                    if (matchingConv && !selected) {
                      setSelected(matchingConv.id);
                      try {
                        localStorage.removeItem("open_conversation_hint");
                      } catch {}
                      hintRef.current = null;
                    }
                  }
                }
              } catch {}
            }
            if (selected === m.conversation_id) {
              setMessages((prev) => [...prev, m]);
              setTimeout(() => listRef.current?.scrollTo(0, 9e9), 0);
            } else {
              // If this is a new message in a different conversation, mark it as unread
              const newReadConversations = new Set(readConversations);
              newReadConversations.delete(m.conversation_id);
              setReadConversations(newReadConversations);

              // Save to localStorage
              try {
                localStorage.setItem(
                  "readConversations",
                  JSON.stringify([...newReadConversations]),
                );
              } catch (e) {
                console.error(
                  "Error saving read conversations to localStorage:",
                  e,
                );
              }
            }
          },
        )
        .subscribe();
    })();
    return () => {
      try {
        if (sub) supa!.removeChannel(sub);
      } catch {}
      try {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canChat, supa, selected]);

  useEffect(() => {
    if (!selected) return;
    (async () => {
      // Find the selected conversation and get its messages
      const selectedConv = convos.find((conv) => conv.id === selected);
      if (selectedConv && selectedConv.messages) {
        setMessages(selectedConv.messages);
        setTimeout(() => listRef.current?.scrollTo(0, 9e9), 0);

        // Mark conversation as read when user views it
        if (!readConversations.has(selected)) {
          markConversationAsRead(selected);
        }
      } else {
        // Fallback: load messages directly from Supabase
        if (supa) {
          const { data, error } = await supa
            .from("messages")
            .select("*")
            .eq("conversation_id", selected)
            .order("created_at", { ascending: true });
          if (!error && data) setMessages(data as Message[]);
          setTimeout(() => listRef.current?.scrollTo(0, 9e9), 0);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, convos, supa]);

  const send = () => {
    const content = text.trim();
    if (!content || !selected) return;

    setText("");
    const optimistic: Message = {
      id: "local-" + Math.random().toString(36).slice(2),
      conversation_id: selected,
      sender_email: currentEmail,
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    sendMessageMutation.mutate({
      conversationId: selected,
      senderEmail: currentEmail,
      content,
    });
  };

  if (!canChat) {
    return (
      <div className="text-sm text-muted-foreground">
        Sign in to view your conversations.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 overflow-hidden">
      <div className="rounded-xl border border-border bg-card p-3 md:col-span-1 overflow-hidden">
        <div className="text-xs sm:text-sm text-card-foreground mb-2">
          {t("profile.conversations")}
        </div>
        <div className="space-y-1 max-h-80 overflow-auto">
          {convos.map((c) => {
            // Get other participant email - try from API first, then from messages
            let displayEmail = c.other_participant_email;

            // Fallback: if not from API, try to get from messages
            if (!displayEmail && c.messages && c.messages.length > 0) {
              const uniqueSenders = Array.from(
                new Set(
                  c.messages
                    .map((m) => m.sender_email)
                    .filter((email): email is string => !!email),
                ),
              );
              const otherSender = uniqueSenders.find(
                (email) => email.toLowerCase() !== currentEmail.toLowerCase(),
              );
              if (otherSender) {
                displayEmail = otherSender;
              }
            }

            // Fallback: use owner_email if user is not the owner
            if (!displayEmail && c.owner_email) {
              if (c.owner_email.toLowerCase() !== currentEmail.toLowerCase()) {
                displayEmail = c.owner_email;
              }
            }

            // Get listing title and email for display
            const listingTitle = c.listing_title || c.subject || null;
            const displayTitle = listingTitle || "Booking conversation";

            return (
              <button
                key={c.id}
                onClick={() => setSelected(c.id)}
                className={
                  "w-full text-left px-2 sm:px-3 py-2 rounded-lg hover:bg-accent overflow-hidden " +
                  (selected === c.id
                    ? "bg-accent text-accent-foreground"
                    : "text-card-foreground")
                }
              >
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm truncate flex items-center gap-1.5">
                    <span>{displayTitle}</span>
                    {c.messageCount > 0 && !readConversations.has(c.id) && (
                      <span className="text-[10px] sm:text-xs bg-primary text-primary-foreground px-1 sm:px-1.5 py-0.5 rounded-full shrink-0">
                        {c.messageCount}
                      </span>
                    )}
                  </div>
                  {displayEmail && (
                    <div className="text-[10px] sm:text-xs text-muted-foreground truncate">
                      {displayEmail}
                    </div>
                  )}
                  <div className="text-[10px] sm:text-xs text-muted-foreground truncate">
                    {new Date(c.last_message_at).toLocaleString()}
                  </div>
                </div>
              </button>
            );
          })}
          {!convos.length && (
            <div className="text-xs text-muted-foreground">
              {t("profile.noConversationsYet")}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-3 md:col-span-2 overflow-hidden">
        <div className="text-xs sm:text-sm text-card-foreground mb-2">
          {t("profile.messages")}
        </div>
        <div
          ref={listRef}
          className="h-64 overflow-auto rounded-md bg-muted p-2 sm:p-3 space-y-2"
        >
          {messages
            .filter((m) => m && m.id)
            .map((m) => (
              <div
                key={m.id}
                className={
                  "max-w-[85%] sm:max-w-[80%] px-2 sm:px-3 py-2 rounded-lg text-xs sm:text-sm break-words " +
                  (m.sender_email &&
                  currentEmail &&
                  m.sender_email.toLowerCase() === currentEmail.toLowerCase()
                    ? "bg-primary text-primary-foreground ml-auto"
                    : "bg-muted text-muted-foreground")
                }
              >
                {m.content}
                <div className="text-[9px] sm:text-[10px] opacity-70 mt-1">
                  {m.created_at
                    ? new Date(m.created_at).toLocaleTimeString()
                    : ""}
                </div>
              </div>
            ))}
          {!messages.length && (
            <div className="text-xs text-muted-foreground">
              {t("profile.selectConversation")}
            </div>
          )}
        </div>
        <div className="mt-2 flex gap-2 flex-wrap sm:flex-nowrap">
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("profile.typeMessage")}
            className="flex-1 min-w-0 text-xs sm:text-sm"
          />
          <Button
            onClick={send}
            disabled={!text.trim() || !selected}
            className="text-xs sm:text-sm shrink-0"
          >
            {t("profile.send")}
          </Button>
        </div>
      </div>
    </div>
  );
}
