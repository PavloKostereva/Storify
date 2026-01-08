import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

export type Message = {
  id: string;
  conversation_id: string;
  sender_email: string;
  content: string;
  created_at: string;
};

export type Conversation = {
  id: string;
  subject: string | null;
  last_message_at: string;
  booking_id?: string | null;
  listing_id?: string | null;
  messages?: Message[];
  owner_email?: string;
};

interface AdminChatPanelProps {
  listingId: string | null;
  adminToken: string;
  onBack: () => void;
}

export default function AdminChatPanel({
  listingId,
  adminToken,
  onBack,
}: AdminChatPanelProps) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  // React Query for fetching admin conversation
  const {
    data: conversationData,
    isLoading: loading,
    error: queryError,
  } = useQuery<{
    success: boolean;
    conversation?: Conversation;
    messages?: Message[];
    error?: string;
  }>({
    queryKey: ["admin", "conversation", listingId, adminToken],
    queryFn: async () => {
      if (!listingId || !adminToken) {
        throw new Error("Missing listingId or adminToken");
      }

      const response = await fetch(`/api/admin/conversation/${listingId}`, {
        headers: {
          "x-admin-token": adminToken,
          Authorization: `Bearer ${adminToken}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      const data = await response.json();
      if (!data.success) {
        throw new Error(data.error || "Failed to load conversation");
      }

      return data;
    },
    enabled: !!listingId && !!adminToken,
    retry: 1,
    staleTime: 10000, // 10 seconds
  });

  // Update state when data changes
  useEffect(() => {
    if (conversationData?.success && conversationData.conversation) {
      setConversation(conversationData.conversation);
      setMessages(conversationData.messages || []);
    } else if (!conversationData && !loading) {
      setConversation(null);
      setMessages([]);
    }
  }, [conversationData, loading]);

  const error =
    queryError instanceof Error
      ? queryError.message
      : queryError
        ? "Failed to load conversation"
        : null;

  if (loading) {
    return (
      <div className="container py-10 max-w-4xl">
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading conversation...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container py-10 max-w-4xl">
        <div className="text-center">
          <div className="text-destructive mb-4">
            <MessageCircle className="h-12 w-12 mx-auto mb-2" />
            <h2 className="text-xl font-semibold">Error Loading Chat</h2>
            <p className="text-sm text-muted-foreground mt-2">{error}</p>
          </div>
          <Button onClick={onBack} variant="outline">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Admin
          </Button>
        </div>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="container py-10 max-w-4xl">
        <div className="text-center">
          <div className="text-muted-foreground mb-4">
            <MessageCircle className="h-12 w-12 mx-auto mb-2" />
            <h2 className="text-xl font-semibold">No Conversation Found</h2>
            <p className="text-sm text-muted-foreground mt-2">
              No conversation exists for this listing yet.
            </p>
          </div>
          <Button onClick={onBack} variant="outline">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Admin
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-10 max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Button onClick={onBack} variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Admin
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Chat View</h1>
            <p className="text-sm text-muted-foreground">
              {conversation.subject || "Booking conversation"}
            </p>
          </div>
        </div>
        <div className="text-sm text-muted-foreground">
          {messages.length} message{messages.length !== 1 ? "s" : ""}
        </div>
      </div>

      {/* Chat Messages */}
      <div className="rounded-xl border border-border bg-card">
        <div className="p-4 border-b">
          <h3 className="font-medium">Conversation Messages</h3>
          <p className="text-sm text-muted-foreground">
            Listing ID: {listingId}
          </p>
        </div>

        <div className="p-4 max-h-96 overflow-y-auto">
          {messages.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              <MessageCircle className="h-8 w-8 mx-auto mb-2" />
              <p>No messages in this conversation yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((message) => (
                <div key={message.id} className="flex flex-col space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-medium">{message.sender_email}</span>
                    <span>{new Date(message.created_at).toLocaleString()}</span>
                  </div>
                  <div className="bg-muted rounded-lg p-3 text-sm">
                    {message.content}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Info Panel */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border p-4">
          <h4 className="font-medium mb-2">Conversation Details</h4>
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>
              <strong>ID:</strong> {conversation.id}
            </p>
            <p>
              <strong>Subject:</strong> {conversation.subject || "N/A"}
            </p>
            <p>
              <strong>Last Message:</strong>{" "}
              {new Date(conversation.last_message_at).toLocaleString()}
            </p>
            {conversation.booking_id && (
              <p>
                <strong>Booking ID:</strong> {conversation.booking_id}
              </p>
            )}
            {conversation.owner_email && (
              <p>
                <strong>Owner Email:</strong> {conversation.owner_email}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-lg border p-4">
          <h4 className="font-medium mb-2">Admin Note</h4>
          <p className="text-sm text-muted-foreground">
            This is a read-only view of the conversation. You cannot send
            messages or modify the chat.
          </p>
        </div>
      </div>
    </div>
  );
}
