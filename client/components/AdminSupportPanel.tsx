import React, { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  MessageCircle,
  Send,
  RefreshCw,
  ChevronDown,
  Copy,
  Check,
  Image as ImageIcon,
  X,
  CheckCheck,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabase } from "@/lib/supabase";
import { useApiQuery, useApiMutation } from "@/hooks/useApiQuery";
import { createAdminApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/axios";
import type { AxiosError } from "axios";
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

type SupportConversation = {
  id: string;
  subject: string | null;
  last_message_at: string;
  created_at: string;
  messages: Message[];
  messageCount: number;
  unreadCount: number;
  userEmail: string | null;
};

interface AdminSupportPanelProps {
  adminToken: string;
  onBack: () => void;
  showHeader?: boolean;
  onConversationSelect?: (conversationId: string) => void;
  selectedConversationId?: string | null;
  showOnlyChat?: boolean;
  onUnreadCountChange?: (count: number) => void;
  initialSearchEmail?: string | null;
}

export default function AdminSupportPanel({
  adminToken,
  onBack,
  showHeader = true,
  onConversationSelect,
  selectedConversationId: propSelectedConversationId,
  showOnlyChat = false,
  onUnreadCountChange,
  initialSearchEmail,
}: AdminSupportPanelProps) {
  const _supa = getSupabase();
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchEmail, setSearchEmail] = useState("");
  const [readConversations, setReadConversations] = useState<Set<string>>(
    () => {
      try {
        const saved = localStorage.getItem("admin_readSupportConversations");
        return saved ? new Set(JSON.parse(saved)) : new Set();
      } catch {
        return new Set();
      }
    },
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [lastReadMessageId, setLastReadMessageId] = useState<string | null>(
    null,
  );
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const scrollToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop =
        messagesContainerRef.current.scrollHeight;
      setIsAtBottom(true);
      if (messages.length > 0) {
        setLastReadMessageId(messages[messages.length - 1].id);
      }
    }
  };

  const prevIsAtBottomRef = useRef<boolean>(true);

  const checkIfAtBottom = React.useCallback(() => {
    if (messagesContainerRef.current) {
      const container = messagesContainerRef.current;
      const threshold = 100; // pixels from bottom
      const isNearBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight <
        threshold;

      const wasAtBottom = prevIsAtBottomRef.current;
      prevIsAtBottomRef.current = isNearBottom;
      setIsAtBottom(isNearBottom);

      // Update last read message if at bottom
      if (isNearBottom && messages.length > 0) {
        setLastReadMessageId(messages[messages.length - 1].id);
      }
    }
  }, [messages]);

  const hasNewMessages = () => {
    if (messages.length === 0) return false;
    const lastMessage = messages[messages.length - 1];
    return lastMessage.id !== lastReadMessageId;
  };

  const prevMessagesRef = useRef<Message[]>([]);

  useEffect(() => {
    const hasNewMessage = messages.length > prevMessagesRef.current.length;
    const lastMessage = messages[messages.length - 1];
    const prevLastMessage =
      prevMessagesRef.current[prevMessagesRef.current.length - 1];
    const isActuallyNew =
      lastMessage &&
      (!prevLastMessage || lastMessage.id !== prevLastMessage.id);

    if (hasNewMessage && isActuallyNew) {
      // Only auto-scroll if user is already at bottom
      if (isAtBottom) {
        // Use requestAnimationFrame to ensure DOM is updated before scrolling
        requestAnimationFrame(() => {
          setTimeout(() => scrollToBottom(), 0);
          setTimeout(() => scrollToBottom(), 50);
        });
      }
    }

    prevMessagesRef.current = messages;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, isAtBottom]);

  // Set initial last read message when conversation changes
  useEffect(() => {
    if (messages.length > 0 && selectedConvId) {
      const lastMessage = messages[messages.length - 1];
      if (isAtBottom) {
        setLastReadMessageId(lastMessage.id);
      }
    }
  }, [selectedConvId, messages, isAtBottom]);

  // Mark messages as read when user scrolls to bottom
  useEffect(() => {
    if (isAtBottom && selectedConvId && messages.length > 0) {
      // Check if there are any unread messages
      const hasUnreadMessages = messages.some(
        (msg) => msg.sender_email !== "admin@boxbox.com" && !msg.read_at,
      );

      if (hasUnreadMessages) {
        // Mark messages as read after a short delay
        const timer = setTimeout(() => {
          markMessagesReadMutation.mutate({
            conversationId: selectedConvId,
            userEmail: "admin@boxbox.com",
          });
        }, 500);

        return () => clearTimeout(timer);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAtBottom, selectedConvId, messages]);

  // Add scroll listener to check if user is at bottom
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    container.addEventListener("scroll", checkIfAtBottom);
    // Check initial position
    checkIfAtBottom();

    return () => {
      container.removeEventListener("scroll", checkIfAtBottom);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConvId, messages]);

  // Calculate unread messages count from users (not from admin)
  const calculateUnreadCount = useCallback(() => {
    let totalUnread = 0;

    conversations.forEach((conv) => {
      // Count unread messages (from users, not from admin, and not read yet)
      const unreadMessages = conv.messages.filter(
        (msg) => msg.sender_email !== "admin@boxbox.com" && !msg.read_at,
      );

      totalUnread += unreadMessages.length;
    });

    return totalUnread;
  }, [conversations]);

  // Calculate unread count for a specific conversation
  const getUnreadCountForConversation = useCallback(
    (conv: SupportConversation) => {
      return conv.messages.filter(
        (msg) => msg.sender_email !== "admin@boxbox.com" && !msg.read_at,
      ).length;
    },
    [],
  );

  // Update unread count when conversations change
  useEffect(() => {
    if (onUnreadCountChange) {
      const count = calculateUnreadCount();
      onUnreadCountChange(count);
    }
  }, [conversations, calculateUnreadCount, onUnreadCountChange]);

  // React Query for conversations with polling
  const {
    data: conversationsData,
    isLoading: conversationsLoading,
    error: conversationsError,
    refetch: refetchConversations,
  } = useQuery<{ success: boolean; conversations?: SupportConversation[] }>({
    queryKey: ["admin", "support", "conversations", adminToken],
    queryFn: async () => {
      const response = await api.get("/support/conversations", {
        headers: {
          "x-admin-token": adminToken,
          Authorization: `Bearer ${adminToken}`,
        },
      });
      return response.data;
    },
    enabled: !!adminToken,
    refetchInterval: 5000, // Poll every 5 seconds
    retry: 1,
  });

  // Process conversations data
  useEffect(() => {
    if (conversationsData?.success && conversationsData.conversations) {
      // Merge server data with local read_at updates to preserve read status
      setConversations((prevConversations) => {
        const prevMap = new Map(
          prevConversations.map((conv) => [conv.id, conv]),
        );

        return conversationsData.conversations.map(
          (newConv: SupportConversation) => {
            const prevConv = prevMap.get(newConv.id);
            if (prevConv) {
              // Merge messages, preserving read_at from previous state if it exists
              const mergedMessages = newConv.messages.map((newMsg: Message) => {
                const prevMsg = prevConv.messages.find(
                  (m) => m.id === newMsg.id,
                );
                // If message was marked as read locally, preserve that
                if (prevMsg && prevMsg.read_at && !newMsg.read_at) {
                  return { ...newMsg, read_at: prevMsg.read_at };
                }
                return newMsg;
              });
              return { ...newConv, messages: mergedMessages };
            }
            return newConv;
          },
        );
      });

      // Update messages in selected conversation if it exists
      if (selectedConvId) {
        setConversations((currentConversations) => {
          const updatedConv = currentConversations.find(
            (conv: SupportConversation) => conv.id === selectedConvId,
          );
          if (updatedConv) {
            setMessages(updatedConv.messages);
          }
          return currentConversations;
        });
      }

      // Calculate and update unread count
      if (onUnreadCountChange) {
        let tempUnread = 0;
        conversationsData.conversations.forEach((conv: SupportConversation) => {
          const unreadMessages = (conv.messages || []).filter(
            (msg: Message) =>
              msg.sender_email !== "admin@boxbox.com" && !msg.read_at,
          );
          tempUnread += unreadMessages.length;
        });
        onUnreadCountChange(tempUnread);
      }

      // Auto-select conversation by email if initialSearchEmail is provided
      // Note: handleSelectConversation is defined later, so we'll handle this in a separate effect
      if (initialSearchEmail && !selectedConvId) {
        const normalizedSearchEmail = initialSearchEmail.toLowerCase().trim();
        const matchingConv = conversationsData.conversations.find(
          (conv: SupportConversation) => {
            const convEmail = conv.userEmail?.toLowerCase().trim();
            return convEmail === normalizedSearchEmail;
          },
        );

        if (matchingConv) {
          // Use setState directly instead of handleSelectConversation
          setSelectedConvId(matchingConv.id);
          setMessages(matchingConv.messages);
          if (matchingConv.messages.length > 0) {
            setLastReadMessageId(
              matchingConv.messages[matchingConv.messages.length - 1].id,
            );
          }
          const newReadConversations = new Set([
            ...readConversations,
            matchingConv.id,
          ]);
          setReadConversations(newReadConversations);
          try {
            localStorage.setItem(
              "admin_readSupportConversations",
              JSON.stringify([...newReadConversations]),
            );
          } catch {}
          if (onConversationSelect) {
            onConversationSelect(matchingConv.id);
          }
          setSearchEmail(normalizedSearchEmail);
        } else {
          setSearchEmail(normalizedSearchEmail);
        }
      }

      // Update messages for selected conversation
      if (selectedConvId) {
        const selectedConv = conversationsData.conversations.find(
          (c: SupportConversation) => c.id === selectedConvId,
        );
        if (selectedConv) {
          const currentMessageIds = messages.map((m) => m.id).join(",");
          const newMessageIds = selectedConv.messages
            .map((m: Message) => m.id)
            .join(",");

          if (currentMessageIds !== newMessageIds) {
            setMessages(selectedConv.messages);
          }
        }
      }
    }
  }, [
    conversationsData,
    onUnreadCountChange,
    readConversations,
    initialSearchEmail,
    selectedConvId,
    messages,
    onConversationSelect,
  ]);

  // Handle loading state
  useEffect(() => {
    setLoading(conversationsLoading);
  }, [conversationsLoading]);

  // Handle errors
  useEffect(() => {
    if (conversationsError) {
      const error = conversationsError as AxiosError;
      const errorMessage =
        error.response?.status === 401
          ? "Unauthorized: Invalid admin token"
          : error.message || "Failed to load support conversations";
      toast.error(errorMessage);
    }
  }, [conversationsError]);

  const loadConversations = useCallback(
    async (skipMessageUpdate = false) => {
      if (!skipMessageUpdate) {
        setRefreshing(true);
      }
      await refetchConversations();
      setRefreshing(false);
    },
    [refetchConversations],
  );

  // Initial load
  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const sendMessageMutation = useApiMutation<
    { success: boolean; message?: Message; error?: string },
    {
      conversationId: string;
      senderEmail: string;
      content: string;
    }
  >("/send-message", "POST", {
    onSuccess: (data) => {
      if (data.success && data.message) {
        setMessages((prev) => {
          const optimisticId = prev.find((m) => m.id.startsWith("local-"))?.id;
          const updated = optimisticId
            ? prev.filter((m) => m.id !== optimisticId).concat(data.message!)
            : prev.concat(data.message!);
          setLastReadMessageId(data.message.id);
          return updated;
        });

        const newReadConversations = new Set([
          ...readConversations,
          selectedConvId!,
        ]);
        setReadConversations(newReadConversations);
        try {
          localStorage.setItem(
            "admin_readSupportConversations",
            JSON.stringify([...newReadConversations]),
          );
        } catch (error) {
          console.error("Error saving read conversations:", error);
        }

        requestAnimationFrame(() => {
          setTimeout(() => scrollToBottom(), 0);
          setTimeout(() => scrollToBottom(), 100);
          setTimeout(() => scrollToBottom(), 200);
        });
      }
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            "Failed to send message"
          : error.message || "Failed to send message";
      toast.error(errorMessage);
      // Remove optimistic message on error
      setMessages((prev) => prev.filter((m) => !m.id.startsWith("local-")));
    },
  });

  const handleSelectConversation = (conv: SupportConversation) => {
    setSelectedConvId(conv.id);
    setMessages(conv.messages);

    // Reset last read message when selecting new conversation
    if (conv.messages.length > 0) {
      setLastReadMessageId(conv.messages[conv.messages.length - 1].id);
    } else {
      setLastReadMessageId(null);
    }
    setIsAtBottom(true);

    const newReadConversations = new Set([...readConversations, conv.id]);
    setReadConversations(newReadConversations);

    try {
      localStorage.setItem(
        "admin_readSupportConversations",
        JSON.stringify([...newReadConversations]),
      );
    } catch (error) {
      console.error("Error saving read conversations:", error);
    }

    if (onConversationSelect) {
      onConversationSelect(conv.id);
    }

    setTimeout(() => scrollToBottom(), 100);
  };

  const sendMessage = async (e?: React.MouseEvent | React.FormEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    let content = text.trim();

    // If there's an image preview, include it in the message
    if (imagePreview) {
      content = content ? `${content}\n\n${imagePreview}` : imagePreview;
      setImagePreview(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }

    if (!content || !selectedConvId) return;

    setText("");
    const optimistic: Message = {
      id: "local-" + Math.random().toString(36).slice(2),
      conversation_id: selectedConvId,
      sender_email: "admin@boxbox.com",
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    // Scroll to bottom immediately after adding optimistic message
    // Use requestAnimationFrame to ensure DOM is updated
    requestAnimationFrame(() => {
      setTimeout(() => scrollToBottom(), 0);
    });

    sendMessageMutation.mutate({
      conversationId: selectedConvId,
      senderEmail: "admin@boxbox.com",
      content,
    });
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    loadConversations();
  };

  // Group messages by date
  const groupedMessages = React.useMemo(() => {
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

  const copyMessage = React.useCallback(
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

  const handleImageSelect = React.useCallback(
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

  const removeImagePreview = React.useCallback(() => {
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

  // Format message preview for conversation list
  const formatMessagePreview = (content: string): string => {
    if (!content) return "";

    // If content is an image, show short indicator
    if (isImageUrl(content)) {
      // Check if there's text after the image
      if (content.includes("\n\n")) {
        const parts = content.split("\n\n");
        const textPart = parts.find((part) => !isImageUrl(part.trim()));
        if (textPart && textPart.trim()) {
          return `📷 Image: ${textPart.trim().substring(0, 30)}${textPart.length > 30 ? "..." : ""}`;
        }
      }
      return "<Image>";
    }

    // For regular text, truncate if too long
    const maxLength = 50;
    if (content.length > maxLength) {
      return content.substring(0, maxLength) + "...";
    }
    return content;
  };

  const currentSelectedConvId = propSelectedConversationId || selectedConvId;
  const selectedConv = conversations.find(
    (c) => c.id === currentSelectedConvId,
  );

  React.useEffect(() => {
    if (
      propSelectedConversationId &&
      propSelectedConversationId !== selectedConvId
    ) {
      const conv = conversations.find(
        (c) => c.id === propSelectedConversationId,
      );
      if (conv) {
        setSelectedConvId(propSelectedConversationId);
        setMessages(conv.messages);
        setTimeout(() => scrollToBottom(), 100);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propSelectedConversationId, conversations, selectedConvId]);

  // Mark messages as read when admin views them
  const markMessagesReadMutation = useApiMutation<
    { success: boolean; message?: string },
    { conversationId: string; userEmail: string }
  >("/mark-messages-read", "POST", {
    onSuccess: () => {
      // Update local messages state to reflect read status
      const now = new Date().toISOString();
      setMessages((prev) =>
        prev.map((msg) => {
          // Only update messages that are not from admin and don't have read_at yet
          if (msg.sender_email !== "admin@boxbox.com" && !msg.read_at) {
            return { ...msg, read_at: now };
          }
          return msg;
        }),
      );

      // Also update the conversation in the conversations list
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id === selectedConvId) {
            return {
              ...conv,
              messages: conv.messages.map((msg) => {
                if (msg.sender_email !== "admin@boxbox.com" && !msg.read_at) {
                  return { ...msg, read_at: now };
                }
                return msg;
              }),
            };
          }
          return conv;
        }),
      );
    },
  });

  React.useEffect(() => {
    if (selectedConvId && messages.length > 0 && isAtBottom) {
      // Mark messages as read after a short delay when conversation is opened and user is at bottom
      const timer = setTimeout(() => {
        markMessagesReadMutation.mutate({
          conversationId: selectedConvId,
          userEmail: "admin@boxbox.com",
        });
      }, 1000);

      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConvId, messages.length, isAtBottom]);

  return (
    <div className={showHeader ? "container py-6 sm:py-10" : ""}>
      {showHeader && (
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button onClick={onBack} variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Admin
            </Button>
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2">
                <MessageCircle className="h-6 w-6" />
                Support Chats
              </h1>
              <p className="text-sm text-muted-foreground">
                {conversations.length} conversation
                {conversations.length !== 1 ? "s" : ""}
              </p>
            </div>
          </div>
          <Button
            onClick={handleRefresh}
            variant="outline"
            size="sm"
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      )}

      {loading && !refreshing ? (
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading support chats...</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {!showOnlyChat && (
            <Card className="md:col-span-1">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Conversations</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="mb-3">
                  <Input
                    type="text"
                    placeholder="Search by email..."
                    value={searchEmail}
                    onChange={(e) => setSearchEmail(e.target.value)}
                    className="w-full text-sm"
                  />
                </div>
                <div className="space-y-2 max-h-[400px] overflow-auto">
                  {(() => {
                    const filteredConversations = searchEmail
                      ? conversations.filter((conv) =>
                          conv.userEmail
                            ?.toLowerCase()
                            .includes(searchEmail.toLowerCase()),
                        )
                      : conversations;

                    return filteredConversations.length === 0 ? (
                      <div className="text-center text-muted-foreground py-8">
                        <MessageCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p className="text-sm">
                          {searchEmail
                            ? "No conversations found"
                            : "No support conversations yet"}
                        </p>
                      </div>
                    ) : (
                      filteredConversations.map((conv) => (
                        <button
                          key={conv.id}
                          onClick={() => handleSelectConversation(conv)}
                          className={
                            "w-full text-left px-3 py-2 rounded-lg hover:bg-accent transition-colors min-w-0 " +
                            (currentSelectedConvId === conv.id
                              ? "bg-accent text-accent-foreground"
                              : "text-card-foreground")
                          }
                        >
                          <div className="flex items-center justify-between mb-1">
                            <div className="text-sm font-medium break-words flex-1 min-w-0">
                              {conv.userEmail || "Unknown user"}
                            </div>
                            {(() => {
                              const unreadCount =
                                getUnreadCountForConversation(conv);
                              return unreadCount > 0 ? (
                                <Badge
                                  variant="destructive"
                                  className="ml-2 text-xs flex-shrink-0"
                                >
                                  {unreadCount}
                                </Badge>
                              ) : null;
                            })()}
                          </div>
                          <div className="text-xs text-muted-foreground break-words">
                            {conv.messages.length > 0
                              ? formatMessagePreview(
                                  conv.messages[conv.messages.length - 1]
                                    .content,
                                )
                              : "No messages"}
                          </div>
                          <div className="text-[10px] text-muted-foreground mt-1">
                            {new Date(conv.last_message_at).toLocaleString()}
                          </div>
                        </button>
                      ))
                    );
                  })()}
                </div>
              </CardContent>
            </Card>
          )}

          <Card className={showOnlyChat ? "w-full" : "md:col-span-2"}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {selectedConv
                  ? `Chat with ${selectedConv.userEmail || "Unknown user"}`
                  : "Select a conversation"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!selectedConv ? (
                <div className="text-center text-muted-foreground py-16">
                  <MessageCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>Select a conversation to view messages</p>
                </div>
              ) : (
                <>
                  <div className="relative mb-3">
                    <div
                      ref={messagesContainerRef}
                      className="h-96 overflow-auto rounded-md bg-muted p-3 space-y-2"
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
                              const isAdminMessage =
                                m.sender_email === "admin@boxbox.com";
                              return (
                                <div
                                  key={m.id}
                                  className={`group relative max-w-[80%] sm:max-w-[70%] md:max-w-[60%] ${
                                    isAdminMessage ? "ml-auto" : ""
                                  }`}
                                >
                                  <div
                                    className={
                                      "px-3 py-2 rounded-lg text-sm break-words relative " +
                                      (isAdminMessage
                                        ? "bg-primary text-primary-foreground"
                                        : "bg-card text-card-foreground border")
                                    }
                                  >
                                    <div className="font-medium text-xs mb-1 opacity-70">
                                      {isAdminMessage
                                        ? "Admin"
                                        : m.sender_email}
                                    </div>
                                    <div className="pr-6">
                                      {isImageUrl(m.content) ? (
                                        <div className="space-y-2">
                                          <img
                                            src={m.content}
                                            alt="Chat attachment"
                                            className="max-w-full max-h-64 rounded-md object-contain"
                                            onError={(e) => {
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
                                        {isAdminMessage && (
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
                                      onClick={() =>
                                        copyMessage(m.content, m.id)
                                      }
                                      className={`absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-black/10 ${
                                        isAdminMessage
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
                    {!isAtBottom && hasNewMessages() && (
                      <Button
                        onClick={scrollToBottom}
                        size="icon"
                        className="absolute bottom-4 right-4 rounded-full shadow-lg z-10"
                        variant="default"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                    )}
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
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendMessage(e);
                    }}
                    className="flex gap-2"
                  >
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
                      placeholder="Type your reply..."
                      className="flex-1"
                    />
                    <Button
                      type="submit"
                      onClick={(e) => {
                        e.preventDefault();
                        sendMessage(e);
                      }}
                      disabled={!text.trim() && !imagePreview}
                      size="icon"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </form>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
