import type { RequestHandler } from "express";

export const handleVerifyPhoneTwiml: RequestHandler = async (req, res) => {
  try {
    const digit = req.query.digit as string;

    if (!digit || digit.length !== 1) {
      return res.status(400).send("Invalid digit parameter");
    }

    // Generate TwiML response
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="alice" language="en-US">
        Hello! This is a verification call from BoxBox. Please press the digit ${digit} on your phone to verify your phone number.
    </Say>
    <Gather numDigits="1" action="${process.env.APP_URL || process.env.VITE_APP_URL || "http://localhost:8080"}/api/verify-phone/twiml-callback" method="POST" timeout="10">
        <Say voice="alice" language="en-US">
            Please press the digit ${digit} now.
        </Say>
    </Gather>
    <Say voice="alice" language="en-US">
        We did not receive your input. Goodbye.
    </Say>
    <Hangup/>
</Response>`;

    res.type("text/xml");
    res.send(twiml);
  } catch (e: unknown) {
    console.error("Twiml generation error:", e);
    res.status(500).send("Error generating TwiML");
  }
};
