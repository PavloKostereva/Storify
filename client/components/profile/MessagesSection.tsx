import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { ChatPanel } from "@/components/profile/ChatPanel";
import { SupportChatSection } from "@/components/profile/SupportChatSection";

interface MessagesSectionProps {
  currentEmail: string;
  expandTrigger?: number;
}

export function MessagesSection({
  currentEmail,
  expandTrigger,
}: MessagesSectionProps) {
  const { t } = useTranslation();
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  // Expand section when expandTrigger changes
  useEffect(() => {
    if (expandTrigger !== undefined && expandTrigger > 0) {
      setMessagesOpen(true);
    }
  }, [expandTrigger]);

  // Save section states to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("profile_messagesOpen", String(messagesOpen));
    } catch {}
  }, [messagesOpen]);

  useEffect(() => {
    try {
      localStorage.setItem("profile_supportOpen", String(supportOpen));
    } catch {}
  }, [supportOpen]);

  return (
    <>
      <Collapsible open={messagesOpen} onOpenChange={setMessagesOpen}>
        <Card id="messages" className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-card-foreground flex items-center gap-2">
              <MessageSquare className="h-5 w-5" />
              {t("profile.messages")}
            </CardTitle>
            <button
              type="button"
              onClick={() => setMessagesOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md hover:bg-accent text-muted-foreground"
              aria-expanded={messagesOpen}
              aria-controls="messages-content"
            >
              <span>{messagesOpen ? t("profile.hide") : t("common.view")}</span>
              {messagesOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </CardHeader>
          <CollapsibleContent
            id="messages-content"
            forceMount
            className="data-[state=closed]:h-0 data-[state=closed]:opacity-0 data-[state=closed]:pointer-events-none data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden"
            style={{
              ["--radix-accordion-content-height" as string]:
                "var(--radix-collapsible-content-height)",
            }}
          >
            <CardContent>
              <ChatPanel currentEmail={currentEmail} />
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <SupportChatSection
        currentEmail={currentEmail}
        isCollapsed={!supportOpen}
        onToggleCollapsed={() => setSupportOpen(!supportOpen)}
      />
    </>
  );
}
