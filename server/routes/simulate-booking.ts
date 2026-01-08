import type { RequestHandler } from "express";

export const handleSimulateBooking: RequestHandler = async (req, res) => {
  try {
    const { listingId, customerEmail, customerName } = req.body;

    if (!listingId || !customerEmail) {
      return res.status(400).json({
        error: "Missing listingId or customerEmail",
      });
    }

    console.log("=== SIMULATING BOOKING ===", new Date().toISOString());

    // Import and call the webhook handler directly
    const { handleStripeWebhook } = require("./stripe-webhook");

    // Create a mock Stripe event
    const mockEvent = {
      type: "checkout.session.completed",
      id: "evt_sim_" + Date.now(),
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "cs_sim_" + Date.now(),
          amount_total: 1199990, // €1,199.99
          currency: "eur",
          customer_details: {
            email: customerEmail,
          },
          metadata: {
            listingId: listingId,
            title: "Simulated Storage Unit",
            location_text: "Test Location",
            full_name: customerName || "Test Customer",
            phone: "123-456-7890",
            country_city: "Test City, Test Country",
            duration: "30",
            cycle: "monthly",
          },
        },
      },
    };

    // Create mock request and response
    interface MockRequest {
      headers: { "stripe-signature": string };
      body: unknown;
    }
    const mockReq: MockRequest = {
      headers: {
        "stripe-signature": "simulated_signature",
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
          console.log("Simulation response:", { code, data });
          return { code, data };
        },
        send: (data: unknown) => {
          console.log("Simulation response:", { code, data });
          return { code, data };
        },
      }),
    };

    // Call the webhook handler
    await handleStripeWebhook(mockReq, mockRes);

    return res.json({
      success: true,
      message: "Booking simulation completed",
      listingId,
      customerEmail,
      mockEvent: {
        type: mockEvent.type,
        amount: mockEvent.data.object.amount_total,
        email: mockEvent.data.object.customer_details.email,
      },
    });
  } catch (e: unknown) {
    console.error("Simulate booking error", e);
    const errorMessage = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: errorMessage });
  }
};
