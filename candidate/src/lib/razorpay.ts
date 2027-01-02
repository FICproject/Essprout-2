declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on?: (event: string, handler: (response: Record<string, any>) => void) => void;
    };
  }
}

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export interface RazorpayFailurePayload {
  code?: string;
  description?: string;
  reason?: string;
  paymentId?: string;
  orderId?: string;
}

export interface RazorpayCheckoutOptions {
  keyId: string;
  orderId: string;
  amountPaise: number;
  name?: string;
  description: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  onSuccess: (response: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void | Promise<void>;
  onFailure?: (failure: RazorpayFailurePayload) => void | Promise<void>;
  onDismiss?: () => void;
}

export async function openRazorpayCheckout(options: RazorpayCheckoutOptions) {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Could not load Razorpay Checkout. Please check your internet connection.');
  }

  const rzp = new window.Razorpay({
    key: options.keyId,
    amount: options.amountPaise,
    currency: 'INR',
    name: options.name || 'ESSPROUT',
    description: options.description,
    order_id: options.orderId,
    prefill: options.prefill,
    theme: { color: '#079B55' },
    handler: options.onSuccess,
    modal: {
      ondismiss: options.onDismiss,
    },
  });

  if (typeof rzp.on === 'function' && options.onFailure) {
    rzp.on('payment.failed', (resp) => {
      const err = resp?.error ?? {};
      const meta = err?.metadata ?? {};
      void options.onFailure?.({
        code: err.code ? String(err.code) : undefined,
        description: err.description ? String(err.description) : undefined,
        reason: err.reason ? String(err.reason) : undefined,
        paymentId: meta.payment_id ? String(meta.payment_id) : undefined,
        orderId: meta.order_id ? String(meta.order_id) : options.orderId,
      });
    });
  }

  rzp.open();
}
