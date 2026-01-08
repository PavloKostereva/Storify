import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from "react";
import { getSupabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  MessageCircle,
  Send,
  ChevronUp,
  ChevronDown,
  Copy,
  Check,
  Image as ImageIcon,
  X,
  CheckCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useApiQuery, useApiMutation } from "@/hooks/useApiQuery";
import {
  formatRelativeTime,
  formatMessageDate,
  formatMessageTime,
  isSameDay,
} from "@/lib/utils";

type Message = {
  id: string;
  conversation_id: string;
  sender_email: string;
  content: string;
  created_at: string;
  read_at?: string | null;
};

export function SupportChatSection({
  currentEmail,
  isCollapsed,
  onToggleCollapsed,
}: {
  currentEmail: string;
  isCollapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const { t } = useTranslation();
  const supa = getSupabase();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(() => {
    // Restore chat open state from localStorage
    try {
      const saved = localStorage.getItem(`supportChatOpen_${currentEmail}`);
      return saved === "true";
    } catch {
      return false;
    }
  });
  // Use external collapsed state if provided, otherwise use internal state
  const [internalCollapsed, setInternalCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(
        `supportChatCollapsed_${currentEmail}`,
      );
      return saved === "true";
    } catch {
      return false;
    }
  });

  const isCollapsedState =
    isCollapsed !== undefined ? isCollapsed : internalCollapsed;
  const toggleCollapsed =
    onToggleCollapsed || (() => setInternalCollapsed(!internalCollapsed));
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const scrollToBottom = useCallback(() => {
    // Scroll only the chat container, not the whole page
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop =
        messagesContainerRef.current.scrollHeight;
    }
  }, []);

  // Group messages by date
  const groupedMessages = useMemo(() => {
    const groups: Array<{ date: string; messages: Message[] }> = [];
    let currentGroup: { date: string; messages: Message[] } | null = null;

    messages.forEach((message) => {
      const messageDate = formatMessageDate(message.created_at);
      if (!currentGroup || currentGroup.date !== messageDate) {
        if (currentGroup) {
          groups.push(currentGroup);
        }
        currentGroup = { date: messageDate, messages: [message] };
      } else {
        currentGroup.messages.push(message);
      }
    });

    if (currentGroup) {
      groups.push(currentGroup);
    }

    return groups;
  }, [messages]);

  const copyMessage = useCallback(
    async (content: string, messageId: string) => {
      try {
        await navigator.clipboard.writeText(content);
        setCopiedMessageId(messageId);
        toast.success("Message copied");
        setTimeout(() => setCopiedMessageId(null), 2000);
      } catch (error) {
        toast.error("Failed to copy message");
      }
    },
    [],
  );

  const handleImageSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (!file.type.startsWith("image/")) {
        toast.error("Please select an image file");
        return;
      }

      const MAX_SIZE = 5 * 1024 * 1024; // 5MB
      if (file.size > MAX_SIZE) {
        toast.error("Image size must be less than 5MB");
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        setImagePreview(result);
      };
      reader.readAsDataURL(file);
    },
    [],
  );

  const removeImagePreview = useCallback(() => {
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const isImageUrl = (text: string): boolean => {
    return (
      /^data:image\//.test(text) || /\.(jpg|jpeg|png|gif|webp)$/i.test(text)
    );
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Mark messages as read when chat is open and user views them
  const markMessagesReadMutation = useApiMutation<
    { success: boolean; message?: string },
    { conversationId: string; userEmail: string }
  >("/mark-messages-read", "POST");

  useEffect(() => {
    if (isChatOpen && conversationId && currentEmail && messages.length > 0) {
      // Mark messages as read after a short delay
      const timer = setTimeout(() => {
        markMessagesReadMutation.mutate({
          conversationId,
          userEmail: currentEmail,
        });
      }, 1000);

      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isChatOpen, conversationId, currentEmail, messages.length]);

  // Save chat open state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        `supportChatOpen_${currentEmail}`,
        String(isChatOpen),
      );
    } catch (error) {
      console.error("Error saving chat state:", error);
    }
  }, [isChatOpen, currentEmail]);

  // Save collapsed state to localStorage (only for internal state)
  useEffect(() => {
    if (isCollapsed === undefined) {
      try {
        localStorage.setItem(
          `supportChatCollapsed_${currentEmail}`,
          String(internalCollapsed),
        );
      } catch {}
    }
  }, [internalCollapsed, currentEmail, isCollapsed]);

  // Check for existing conversation with React Query mutation
  const checkConversationMutation = useApiMutation<
    { success: boolean; conversationId?: string },
    { userEmail: string }
  >("/support/conversation", "POST", {
    onSuccess: (data) => {
      if (data.success && data.conversationId) {
        setConversationId(data.conversationId);
      }
    },
  });

  // Check if support conversation already exists on mount
  useEffect(() => {
    if (!currentEmail || !supa) return;
    checkConversationMutation.mutate({ userEmail: currentEmail });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEmail, supa]);

  // Load messages with React Query and polling
  const {
    data: messagesData,
    isLoading: messagesLoading,
    error: messagesError,
  } = useApiQuery<{
    success: boolean;
    messages?: Message[];
  }>(
    ["support", "messages", conversationId, currentEmail],
    `/support/messages/${conversationId}?userEmail=${encodeURIComponent(currentEmail)}`,
    {
      enabled: !!conversationId && !!currentEmail,
      refetchInterval: 3000, // Poll every 3 seconds
    },
  );

  useEffect(() => {
    if (messagesData?.success && messagesData.messages) {
      setMessages(messagesData.messages);
    }
  }, [messagesData]);

  useEffect(() => {
    setLoading(messagesLoading);
  }, [messagesLoading]);

  useEffect(() => {
    if (messagesError) {
      toast.error("Failed to load messages");
    }
  }, [messagesError]);

  // Send message mutation
  const sendMessageMutation = useApiMutation<
    { success: boolean; message?: Message; error?: string },
    {
      conversationId: string;
      senderEmail: string;
      content: string;
    }
  >("/send-message", "POST", {
    onSuccess: (data, variables) => {
      if (data.success && data.message) {
        // Remove optimistic message and add real one
        setMessages((prev) =>
          prev.filter((m) => !m.id.startsWith("local-")).concat(data.message!),
        );
      } else {
        // Remove optimistic message on error
        setMessages((prev) => prev.filter((m) => !m.id.startsWith("local-")));
        toast.error(data.error || "Failed to send message");
      }
    },
    onError: () => {
      // Remove optimistic message on error
      setMessages((prev) => prev.filter((m) => !m.id.startsWith("local-")));
      toast.error("Failed to send message");
    },
  });

  const sendMessage = useCallback(async () => {
    let content = text.trim();

    // If there's an image preview, include it in the message
    if (imagePreview) {
      content = content ? `${content}\n\n${imagePreview}` : imagePreview;
      setImagePreview(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }

    if (!content || !conversationId) return;

    setText("");
    const optimistic: Message = {
      id: "local-" + Math.random().toString(36).slice(2),
      conversation_id: conversationId,
      sender_email: currentEmail,
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    sendMessageMutation.mutate({
      conversationId,
      senderEmail: currentEmail,
      content,
    });
  }, [text, imagePreview, conversationId, currentEmail, sendMessageMutation]);

  const handleKeyPress = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    },
    [sendMessage],
  );

  if (!isChatOpen) {
    return (
      <Collapsible
        open={!isCollapsedState}
        onOpenChange={() => toggleCollapsed()}
      >
        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-card-foreground flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              {t("profile.support")}
            </CardTitle>
            <button
              type="button"
              onClick={() => toggleCollapsed()}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
              aria-expanded={!isCollapsedState}
              aria-controls="support-content"
            >
              <span>
                {isCollapsedState ? t("common.view") : t("profile.hide")}
              </span>
              {isCollapsedState ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          </CardHeader>
          <CollapsibleContent
            id="support-content"
            forceMount
            className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
            style={
              {
                "--radix-accordion-content-height":
                  "var(--radix-collapsible-content-height)",
              } as React.CSSProperties
            }
          >
            <CardContent>
              <p className="text-sm text-muted-foreground mb-4">
                {t("profile.supportDescription")}
              </p>
              <Button onClick={() => setIsChatOpen(true)} className="w-full">
                <MessageCircle className="h-4 w-4 mr-2" />
                {t("profile.contactSupport")}
              </Button>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    );
  }

  return (
    <Card className="bg-card border-border">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-card-foreground flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            {t("profile.supportChat")}
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsChatOpen(false)}
          >
            {t("common.close")}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
              <p className="text-sm text-muted-foreground">
                {t("common.loading")}...
              </p>
            </div>
          </div>
        ) : (
          <>
            <div
              ref={messagesContainerRef}
              className="h-64 overflow-auto rounded-md bg-muted p-3 space-y-3 mb-3"
            >
              {groupedMessages.length === 0 ? (
                <div className="text-center text-muted-foreground py-8">
                  <p className="text-sm">No messages yet</p>
                </div>
              ) : (
                groupedMessages.map((group) => (
                  <div key={group.date} className="space-y-2">
                    <div className="text-center">
                      <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">
                        {group.date}
                      </span>
                    </div>
                    {group.messages.map((m) => {
                      const isOwnMessage =
                        m.sender_email &&
                        currentEmail &&
                        m.sender_email.toLowerCase() ===
                          currentEmail.toLowerCase();
                      return (
                        <div
                          key={m.id}
                          className={`group relative max-w-[80%] ${
                            isOwnMessage ? "ml-auto" : ""
                          }`}
                        >
                          <div
                            className={
                              "px-3 py-2 rounded-lg text-sm break-words relative " +
                              (isOwnMessage
                                ? "bg-primary text-primary-foreground"
                                : "bg-card text-card-foreground border")
                            }
                          >
                            <div className="pr-6">
                              {isImageUrl(m.content) ? (
                                <div className="space-y-2">
                                  <img
                                    src={m.content}
                                    alt="Chat attachment"
                                    className="max-w-full max-h-64 rounded-md object-contain"
                                    onError={(e) => {
                                      // Fallback to text if image fails to load
                                      const target =
                                        e.target as HTMLImageElement;
                                      target.style.display = "none";
                                      const textDiv =
                                        document.createElement("div");
                                      textDiv.textContent = m.content;
                                      target.parentElement?.appendChild(
                                        textDiv,
                                      );
                                    }}
                                  />
                                  {m.content.includes("\n\n") && (
                                    <div className="mt-2">
                                      {m.content
                                        .split("\n\n")
                                        .slice(1)
                                        .join("\n\n")}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="whitespace-pre-wrap">
                                  {m.content}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center justify-between mt-1.5 gap-2">
                              <div className="text-[10px] opacity-70 flex items-center gap-1.5">
                                <span className="font-medium">
                                  {formatMessageTime(m.created_at)}
                                </span>
                                {isOwnMessage && (
                                  <span
                                    className="ml-0.5"
                                    title={
                                      m.read_at
                                        ? `Read at ${new Date(m.read_at).toLocaleString()}`
                                        : "Sent (not read yet)"
                                    }
                                  >
                                    {m.read_at ? (
                                      <CheckCheck className="h-3 w-3 inline text-primary-foreground" />
                                    ) : (
                                      <Check className="h-3 w-3 inline opacity-60" />
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              onClick={() => copyMessage(m.content, m.id)}
                              className={`absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-black/10 ${
                                isOwnMessage
                                  ? "hover:bg-white/20"
                                  : "hover:bg-black/5"
                              }`}
                              title="Copy message"
                            >
                              {copiedMessageId === m.id ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>
            {imagePreview && (
              <div className="mb-2 relative inline-block">
                <img
                  src={imagePreview}
                  alt="Preview"
                  className="max-w-xs max-h-32 rounded-md object-contain border"
                />
                <button
                  onClick={removeImagePreview}
                  className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1 hover:bg-destructive/90"
                  type="button"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageSelect}
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => fileInputRef.current?.click()}
                type="button"
                title="Attach image"
              >
                <ImageIcon className="h-4 w-4" />
              </Button>
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={t("profile.typeMessage")}
                className="flex-1"
              />
              <Button
                onClick={sendMessage}
                disabled={!text.trim() && !imagePreview}
                size="icon"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
