export async function sendEmail(opts: {
  to: string[] | string;
  subject: string;
  message: string;
  meta?: Record<string, unknown>;
}) {
  const toList = Array.isArray(opts.to)
    ? opts.to.filter(Boolean)
    : [opts.to].filter(Boolean);
  if (!toList.length) throw new Error("No recipients provided");

  const subj = String(opts.subject || "");
  const bodyText = String(opts.message || "");

  const sgKey = process.env.SENDGRID_API_KEY;
  const fromEmail =
    process.env.SENDGRID_FROM ||
    process.env.EMAIL_FROM ||
    process.env.SENDER_EMAIL;

  console.log("Email configuration check:", {
    hasSgKey: !!sgKey,
    hasFromEmail: !!fromEmail,
    fromEmail: fromEmail || "NOT SET",
    sgKeyPrefix: sgKey ? `${sgKey.substring(0, 5)}...` : "NOT SET",
  });

  if (sgKey && fromEmail) {
    interface SendGridPayload {
      personalizations: Array<{ to: Array<{ email: string }> }>;
      from: { email: string };
      subject: string;
      content: Array<{ type: string; value: string }>;
    }
    const payload: SendGridPayload = {
      personalizations: [{ to: toList.map((e) => ({ email: e })) }],
      from: { email: fromEmail },
      subject: subj,
      content: [{ type: "text/plain", value: bodyText }],
    };
    const resp = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sgKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const text = await resp.text();
      let errorMessage = `SendGrid request failed: ${resp.status}`;

      try {
        const errorData = JSON.parse(text);
        console.error("SendGrid API error response:", errorData);
        if (errorData.errors && errorData.errors.length > 0) {
          const firstError = errorData.errors[0];
          if (firstError.message === "Maximum credits exceeded") {
            errorMessage =
              "SendGrid: Maximum credits exceeded. Your SendGrid account has reached its daily/monthly email limit. Please upgrade your plan or wait until the limit resets. Check your SendGrid dashboard for more details.";
          } else {
            errorMessage = `SendGrid error: ${firstError.message}`;
          }
        } else {
          errorMessage += ` ${text}`;
        }
      } catch {
        errorMessage += ` ${text}`;
      }

      console.error("SendGrid email send failed:", {
        status: resp.status,
        error: errorMessage,
        recipients: toList,
      });

      // If SendGrid credits exceeded, try webhook or save locally
      const isCreditsExceeded = errorMessage.includes(
        "Maximum credits exceeded",
      );
      if (isCreditsExceeded) {
        const webhook = process.env.NOTIFY_WEBHOOK_URL;
        if (webhook) {
          console.log("SendGrid credits exceeded, trying webhook fallback...");
          try {
            const webhookResp = await fetch(webhook, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                subject: subj,
                message: bodyText,
                to: toList,
                meta: opts.meta || {},
                sendgridError: errorMessage,
              }),
            });
            if (webhookResp.ok) {
              console.log("Email sent via webhook fallback");
              return { ok: true, provider: "webhook-fallback" } as const;
            }
          } catch (webhookErr) {
            console.error("Webhook fallback also failed:", webhookErr);
          }
        }

        // Save locally as last resort
        try {
          const fs = await import("fs");
          const path = await import("path");
          const record = {
            at: new Date().toISOString(),
            to: toList,
            subject: subj,
            message: bodyText,
            meta: opts.meta || {},
            error: "SendGrid credits exceeded",
          };
          const dir = path.join(process.cwd(), "server");
          const file = path.join(dir, "failed-emails.jsonl");
          fs.appendFileSync(file, JSON.stringify(record) + "\n", {
            encoding: "utf8",
          });
          console.log(
            "Email saved locally due to SendGrid credits exceeded:",
            toList,
          );
          return { ok: true, provider: "local-fallback" } as const;
        } catch (localErr) {
          console.error("Failed to save email locally:", localErr);
        }
      }

      throw new Error(errorMessage);
    }
    console.log("SendGrid email sent successfully to:", toList);
    return { ok: true, provider: "sendgrid" } as const;
  }

  const webhook = process.env.NOTIFY_WEBHOOK_URL;
  if (webhook) {
    const resp = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: subj,
        message: bodyText,
        to: toList,
        meta: opts.meta || {},
      }),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Webhook failed: ${resp.status} ${text}`);
    }
    return { ok: true, provider: "webhook" } as const;
  }

  throw new Error(
    "No email delivery configured: set SENDGRID_API_KEY and SENDGRID_FROM (or EMAIL_FROM) or NOTIFY_WEBHOOK_URL",
  );
}
