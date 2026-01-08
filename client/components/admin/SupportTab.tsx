import { Button } from "@/components/ui/button";
import { useState } from "react";
import * as React from "react";
import { MessageCircle, Users, ArrowLeft } from "lucide-react";
import AdminSupportPanel from "@/components/AdminSupportPanel";

interface SupportTabProps {
  token: string;
  onUnreadCountChange?: (count: number) => void;
  initialSearchEmail?: string | null;
  onConversationSelected?: () => void;
}

export default function SupportTab({
  token,
  onUnreadCountChange,
  initialSearchEmail,
  onConversationSelected,
}: SupportTabProps) {
  const [activeView, setActiveView] = useState<"conversations" | "chat">(
    "conversations",
  );
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"></div>

      <div className="hidden md:block">
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-8 space-y-4">
            <div className="border rounded-lg p-4 min-h-[400px]">
              <AdminSupportPanel
                adminToken={token}
                onBack={() => {}}
                showHeader={false}
                onUnreadCountChange={onUnreadCountChange}
                initialSearchEmail={initialSearchEmail}
                onConversationSelect={(conversationId) => {
                  setSelectedConversationId(conversationId);
                  if (onConversationSelected) {
                    onConversationSelected();
                  }
                }}
              />
            </div>
          </div>

          <div className="col-span-4 space-y-4">
            <h3 className="text-md font-medium">Support Information</h3>
            <div className="border rounded-lg p-4 space-y-3">
              <div className="text-sm text-muted-foreground">
                <p>
                  Select a conversation from the left panel to view and respond
                  to messages.
                </p>
              </div>
              <div className="text-sm">
                <h4 className="font-medium mb-2">Quick Actions:</h4>
                <ul className="space-y-1 text-muted-foreground text-xs sm:text-sm">
                  <li>• Click on any conversation to view messages</li>
                  <li>• Respond directly to user inquiries</li>
                  <li>• Mark conversations as resolved</li>
                  <li>• View conversation history</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="md:hidden">
        <div className="flex border-b mb-4">
          <button
            onClick={() => setActiveView("conversations")}
            className={`flex-1 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeView === "conversations"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <div className="flex items-center justify-center gap-2">
              <Users className="h-4 w-4" />
              Conversations
            </div>
          </button>
          <button
            onClick={() => setActiveView("chat")}
            className={`flex-1 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeView === "chat"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            disabled={!selectedConversationId}
          >
            <div className="flex items-center justify-center gap-2">
              <MessageCircle className="h-4 w-4" />
              Chat
            </div>
          </button>
        </div>

        {activeView === "conversations" && (
          <div className="space-y-4">
            <div className="border rounded-lg p-4 min-h-[400px]">
              <AdminSupportPanel
                adminToken={token}
                onBack={() => {}}
                showHeader={false}
                onConversationSelect={(conversationId) => {
                  setSelectedConversationId(conversationId);
                  setActiveView("chat");
                  if (onConversationSelected) {
                    onConversationSelected();
                  }
                }}
                onUnreadCountChange={onUnreadCountChange}
                initialSearchEmail={initialSearchEmail}
              />
            </div>
          </div>
        )}

        {activeView === "chat" && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 mb-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveView("conversations")}
                className="flex items-center gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Conversations
              </Button>
              <h3 className="text-md font-medium">Chat Messages</h3>
            </div>

            <div className="border rounded-lg p-4 min-h-[400px]">
              <AdminSupportPanel
                adminToken={token}
                onBack={() => {}}
                showHeader={false}
                selectedConversationId={selectedConversationId}
                showOnlyChat={true}
                onUnreadCountChange={onUnreadCountChange}
                initialSearchEmail={initialSearchEmail}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
