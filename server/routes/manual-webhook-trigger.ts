import type { RequestHandler } from "express";

export const handleManualWebhookTrigger: RequestHandler = async (req, res) => {
  try {
    const { confirmationNumber, listingId, customerEmail, customerName } =
      req.body;

    if (!confirmationNumber) {
      return res.status(400).json({
        error: "Missing confirmationNumber",
      });
    }

    console.log("=== MANUAL WEBHOOK TRIGGER ===", new Date().toISOString());
    console.log("Confirmation:", confirmationNumber);

    // Import and call the webhook handler directly
    const { handleStripeWebhook } = require("./stripe-webhook");

    // Create a mock Stripe event for the real booking
    const mockEvent = {
      type: "checkout.session.completed",
      id: "evt_manual_" + Date.now(),
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "cs_" + confirmationNumber.toLowerCase(),
          amount_total: 278750, // $2,787.50 from your email
          currency: "usd",
          customer_details: {
            email: customerEmail || "olehoharenko@gmail.com",
          },
          metadata: {
            listingId: listingId || "ce37b43b-9df7-4ab4-be61-344e050c691a", // Default to known listing
            title: "oioi", // From your email
            location_text: "oioi",
            full_name: customerName || "Customer",
            phone: "123-456-7890",
            country_city: "Test City, Test Country",
            duration: "30", // 1 monthly = 30 days
            cycle: "monthly",
          },
        },
      },
    };

    console.log("Mock event created:", {
      confirmationNumber,
      listingId: mockEvent.data.object.metadata.listingId,
      customerEmail: mockEvent.data.object.customer_details.email,
      amount: mockEvent.data.object.amount_total,
    });

    // Create mock request and response
    interface MockRequest {
      headers: { "stripe-signature": string };
      body: unknown;
    }
    const mockReq: MockRequest = {
      headers: {
        "stripe-signature": "manual_trigger",
      },
      body: mockEvent,
    };

    interface MockResponse {
      status: (code: number) => {
        json: (data: unknown) => { code: number; data: unknown };
        send: (data: unknown) => { code: number; data: unknown };
      };
    }
    const mockRes: MockResponse = {
      status: (code: number) => ({
        json: (data: unknown) => {
          console.log("Manual webhook response:", { code, data });
          return { code, data };
        },
        send: (data: unknown) => {
          console.log("Manual webhook response:", { code, data });
          return { code, data };
        },
      }),
    };

    // Call the webhook handler
    await handleStripeWebhook(mockReq, mockRes);

    return res.json({
      success: true,
      message: "Manual webhook trigger completed",
      confirmationNumber,
      mockEvent: {
        type: mockEvent.type,
        amount: mockEvent.data.object.amount_total,
        email: mockEvent.data.object.customer_details.email,
        listingId: mockEvent.data.object.metadata.listingId,
      },
    });
  } catch (e: unknown) {
    console.error("Manual webhook trigger error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
