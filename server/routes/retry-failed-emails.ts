import type { RequestHandler } from "express";
import fs from "fs";
import path from "path";

export const handleRetryFailedEmails: RequestHandler = async (req, res) => {
  try {
    const file = path.join(process.cwd(), "server", "failed-emails.jsonl");

    if (!fs.existsSync(file)) {
      return res.json({
        ok: true,
        emails: [],
        message: "No failed emails file found",
      });
    }

    const content = fs.readFileSync(file, "utf8");
    const lines = content.trim().split("\n").filter(Boolean);

    const emails = lines
      .map((line, index) => {
        try {
          const parsed = JSON.parse(line);
          return { ...parsed, lineNumber: index + 1 };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    // If POST request, try to resend emails
    if (req.method === "POST") {
      const { sendEmail } = await import("../utils/email");
      const results = [];

      for (const email of emails) {
        if (
          !email ||
          !email.to ||
          !Array.isArray(email.to) ||
          email.to.length === 0
        )
          continue;

        try {
          const result = await sendEmail({
            to: email.to,
            subject: email.subject || "No subject",
            message: email.message || "",
            meta: email.meta || {},
          });
          results.push({
            lineNumber: email.lineNumber,
            to: email.to,
            subject: email.subject,
            success: true,
            provider: result.provider,
          });
        } catch (err) {
          results.push({
            lineNumber: email.lineNumber,
            to: email.to,
            subject: email.subject,
            success: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      // Clear the file if all emails were sent successfully
      const allSuccess = results.every((r) => r.success);
      if (allSuccess && results.length > 0) {
        fs.writeFileSync(file, "", "utf8");
      }

      return res.json({
        ok: true,
        attempted: results.length,
        results,
        fileCleared: allSuccess && results.length > 0,
      });
    }

    // GET request - just return the list
    return res.json({
      ok: true,
      count: emails.length,
      emails: emails.map((e) => ({
        at: e?.at,
        to: e?.to,
        subject: e?.subject,
        lineNumber: e?.lineNumber,
      })),
    });
  } catch (e: unknown) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    console.error("Error handling failed emails:", errorMessage);
    return res.status(500).json({ error: errorMessage });
  }
};
