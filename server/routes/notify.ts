import type { RequestHandler } from "express";
import fs from "fs";
import path from "path";

export const handleNotify: RequestHandler = async (req, res) => {
  try {
    const { userEmail, ownerEmail, subject, message, meta } = req.body as {
      userEmail: string;
      ownerEmail?: string | null;
      subject: string;
      message: string;
      meta?: Record<string, unknown>;
    };

    const email = String(userEmail || "").trim();
    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !subject ||
      !message
    ) {
      return res.status(400).json({ error: "Missing or invalid fields" });
    }

    const recipients = [email];
    if (ownerEmail) recipients.push(ownerEmail);

    const { sendEmail } = await import("../utils/email");
    try {
      console.log("Attempting to send email via /api/notify:", {
        recipients,
        subject,
        hasMessage: !!message,
      });
      const result = await sendEmail({
        to: recipients,
        subject,
        message,
        meta,
      });
      console.log("Email sent successfully via /api/notify:", result);
      return res.json({ ok: true, provider: result.provider });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Failed to send email via /api/notify:", {
        error: msg,
        recipients,
        subject,
      });
      // Fallback: store locally if no email delivery configured or SendGrid credits exceeded
      if (
        msg.includes("No email delivery configured") ||
        msg.includes("Maximum credits exceeded")
      ) {
        try {
          const record = {
            at: new Date().toISOString(),
            email,
            subject,
            message,
            meta: meta || {},
            error: msg,
            ip:
              (req.headers["x-forwarded-for"] as string) ||
              req.socket.remoteAddress ||
              null,
          };
          const dir = path.join(process.cwd(), "server");
          const file = path.join(dir, "notify-signups.jsonl");
          fs.appendFileSync(file, JSON.stringify(record) + "\n", {
            encoding: "utf8",
          });
          console.log("Email saved locally as fallback:", email);
          return res.json({ ok: true, provider: "local-fallback" });
        } catch (writeErr) {
          console.error("Failed to save email locally:", writeErr);
          return res.status(502).json({ error: String(writeErr) });
        }
      }
      return res.status(502).json({ error: msg });
    }
  } catch {
    res.status(500).json({ error: "Unhandled error" });
  }
};
