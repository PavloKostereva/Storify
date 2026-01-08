interface StripeInstance {
  redirectToCheckout: (options: { sessionId: string }) => Promise<void>;
  // Add other Stripe methods as needed
}

interface WindowWithStripe extends Window {
  Stripe?: (key: string) => StripeInstance;
}

interface HTMLScriptElementWithReadyState extends HTMLScriptElement {
  readyState?: string;
}

export async function getStripe(): Promise<StripeInstance> {
  const key =
    (import.meta.env && (import.meta.env.VITE_STRIPE_PUBLISHABLE as string)) ||
    (process.env && (process.env.VITE_STRIPE_PUBLISHABLE as string));
  if (!key)
    throw new Error("Missing VITE_STRIPE_PUBLISHABLE environment variable");

  const windowWithStripe = window as unknown as WindowWithStripe;

  // If Stripe already available, instantiate immediately
  if (windowWithStripe.Stripe) return windowWithStripe.Stripe(key);

  // Try to find existing script
  const existing = document.querySelector(
    'script[src="https://js.stripe.com/v3/"]',
  ) as HTMLScriptElement | null;
  if (existing) {
    // If script already loaded but Stripe not available, wait for load event
    return await new Promise<StripeInstance>((resolve, reject) => {
      const onLoad = () => {
        if (windowWithStripe.Stripe) resolve(windowWithStripe.Stripe(key));
        else
          reject(
            new Error("Stripe.js loaded but window.Stripe is not available"),
          );
      };
      const onError = () => reject(new Error("Failed to load Stripe.js"));
      existing.addEventListener("load", onLoad);
      existing.addEventListener("error", onError);
      // In case the script has already finished loading
      const existingWithState =
        existing as unknown as HTMLScriptElementWithReadyState;
      if (
        existingWithState.readyState === "complete" ||
        existingWithState.readyState === "loaded"
      ) {
        setTimeout(onLoad, 0);
      }
    });
  }

  // Otherwise, inject script and wait
  return await new Promise<StripeInstance>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js.stripe.com/v3/";
    s.async = true;
    s.onload = () => {
      if (windowWithStripe.Stripe) resolve(windowWithStripe.Stripe(key));
      else
        reject(
          new Error("Stripe.js loaded but window.Stripe is not available"),
        );
    };
    s.onerror = () => reject(new Error("Failed to load Stripe.js"));
    document.head.appendChild(s);
  });
}
