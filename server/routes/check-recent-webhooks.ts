import type { RequestHandler } from "express";

export const handleCheckRecentWebhooks: RequestHandler = async (req, res) => {
  try {
    // This endpoint will help us check if webhooks are being received
    // We'll check the server console logs and also provide guidance

    const webhookInfo = {
      message: "Webhook diagnostics",
      timestamp: new Date().toISOString(),
      environment: {
        hasStripeSecret: !!process.env.STRIPE_SECRET,
        hasWebhookSecret: !!process.env.STRIPE_WEBHOOK_SECRET,
        nodeEnv: process.env.NODE_ENV || "development",
      },
      guidance: [
        "1. Check server console for '=== STRIPE WEBHOOK CALLED ===' messages",
        "2. Verify Stripe webhook URL is set to: https://your-domain.com/api/stripe-webhook",
        "3. Ensure webhook events include 'checkout.session.completed'",
        "4. Check Stripe Dashboard > Webhooks for delivery attempts and errors",
      ],
      testCommands: [
        "curl -X POST http://localhost:8080/api/test-webhook -H 'Content-Type: application/json' -d '{\"confirmationNumber\":\"TEST\"}'",
        "curl -X POST http://localhost:8080/api/test-owner-email -H 'Content-Type: application/json' -d '{\"listingId\":\"ce37b43b-9df7-4ab4-be61-344e050c691a\"}'",
      ],
    };

    return res.json(webhookInfo);
  } catch (e: unknown) {
    console.error("Check recent webhooks error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
