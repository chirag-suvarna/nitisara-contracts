import "server-only";

import { finishPayPal, startPayPal } from "./paypal";
import { finishRazorpay, startRazorpay } from "./razorpay";
import { finishStripe, startStripe } from "./stripe";

export const sandboxCheckoutProviders = {
  stripe: { start: startStripe, finish: finishStripe },
  razorpay: { start: startRazorpay, finish: finishRazorpay },
  paypal: { start: startPayPal, finish: finishPayPal },
};
