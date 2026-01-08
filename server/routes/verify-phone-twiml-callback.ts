import type { RequestHandler } from "express";
import { verificationCodes } from "./verify-phone-initiate";

export const handleVerifyPhoneTwimlCallback: RequestHandler = async (
  req,
  res,
) => {
  try {
    const digit = req.body.Digits as string;
    const called = req.body.Called as string;
    const caller = req.body.Caller as string;

    // Find the verification code for this phone number
    let foundUserId: string | null = null;
    for (const [userId, stored] of verificationCodes.entries()) {
      if (stored.phone === called || stored.phone === caller) {
        foundUserId = userId;
        break;
      }
    }

    if (!foundUserId || !digit) {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="alice" language="en-US">
        Invalid input. Goodbye.
    </Say>
    <Hangup/>
</Response>`;
      res.type("text/xml");
      return res.send(twiml);
    }

    const stored = verificationCodes.get(foundUserId);
    if (!stored || stored.code !== digit) {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="alice" language="en-US">
        The digit you pressed does not match. Goodbye.
    </Say>
    <Hangup/>
</Response>`;
      res.type("text/xml");
      return res.send(twiml);
    }

    // Verification successful - mark it in the stored data
    stored.verified = true;

    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="alice" language="en-US">
        Thank you! Your phone number has been verified successfully. Goodbye.
    </Say>
    <Hangup/>
</Response>`;

    res.type("text/xml");
    res.send(twiml);
  } catch (e: unknown) {
    console.error("Twiml callback error:", e);
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="alice" language="en-US">
        An error occurred. Goodbye.
    </Say>
    <Hangup/>
</Response>`;
    res.type("text/xml");
    res.send(twiml);
  }
};
