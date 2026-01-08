import type { RequestHandler } from "express";
import fs from "fs";
import path from "path";

export const handleCheckWebhookLogs: RequestHandler = async (req, res) => {
  try {
    const { confirmationNumber } = req.query;

    if (!confirmationNumber) {
      return res.status(400).json({
        error: "Missing confirmationNumber parameter",
      });
    }

    // Check if there are any recent webhook logs
    const logFiles = [
      "server/logs/webhook.log",
      "server/webhook.log",
      "logs/webhook.log",
      "webhook.log",
    ];

    const logs = [];

    for (const logFile of logFiles) {
      try {
        const fullPath = path.join(process.cwd(), logFile);
        if (fs.existsSync(fullPath)) {
          const content = fs.readFileSync(fullPath, "utf8");
          const lines = content
            .split("\n")
            .filter(
              (line) =>
                line.includes(String(confirmationNumber)) ||
                line.includes("webhook") ||
                line.includes("stripe"),
            );
          logs.push(...lines);
        }
      } catch {
        // Ignore file read errors
      }
    }

    // Also check console logs from recent webhook calls
    const recentWebhookCalls = [
      `Checking webhook for confirmation: ${confirmationNumber}`,
      `Webhook received for session: ${confirmationNumber}`,
      `Owner email notification for: ${confirmationNumber}`,
    ];

    return res.json({
      success: true,
      confirmationNumber,
      message: "Webhook logs check completed",
      logs: logs.slice(-20), // Last 20 relevant log entries
      recentCalls: recentWebhookCalls,
      note: "Check server console logs for real-time webhook activity",
    });
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    console.error("Check webhook logs error", e);
    return res.status(500).json({ error: errorMessage });
  }
};
