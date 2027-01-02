import crypto from 'crypto';
import { env } from '../config/env.js';

export function isRazorpayConfigured(): boolean {
  return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

export function isRazorpayWebhookSecretConfigured(): boolean {
  const s = env.PAYMENT_WEBHOOK_SECRET;
  return Boolean(s && s !== 'dev-webhook-secret' && !s.startsWith('your-'));
}

function getBasicAuthHeader(): string {
  return Buffer.from(
    `${env.RAZORPAY_KEY_ID.trim()}:${env.RAZORPAY_KEY_SECRET.trim()}`
  ).toString('base64');
}

function safeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export interface CreateRazorpayOrderInput {
  amountINR: number;
  receipt: string;
  notes?: Record<string, string>;
}

export async function createRazorpayOrder(input: CreateRazorpayOrderInput) {
  if (!isRazorpayConfigured()) {
    throw new Error(
      'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your backend environment.'
    );
  }

  const amountPaise = Math.round(input.amountINR * 100);
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${getBasicAuthHeader()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes ?? {},
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    if (response.status === 401) {
      throw new Error(
        'Razorpay authentication failed (401). Please verify that RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET match the same active Razorpay key pair and redeploy.'
      );
    }
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText}`);
  }

  return response.json();
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  if (!env.RAZORPAY_KEY_SECRET || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeHexEqual(expected, signature);
}

export interface CreateRazorpayRefundInput {
  paymentId: string;
  amountINR: number;
  receipt: string;
  notes?: Record<string, string>;
}

export async function createRazorpayRefund(input: CreateRazorpayRefundInput) {
  if (!isRazorpayConfigured()) {
    throw new Error(
      'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your backend environment.'
    );
  }

  const amountPaise = Math.round(input.amountINR * 100);
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.paymentId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${getBasicAuthHeader()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        speed: 'normal',
        receipt: input.receipt,
        notes: input.notes ?? {},
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay refund failed (${response.status}): ${errText}`);
  }

  return response.json();
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret?: string
): boolean {
  const secret = webhookSecret || env.PAYMENT_WEBHOOK_SECRET || env.RAZORPAY_KEY_SECRET;
  if (!secret || !signature || !rawBody) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeHexEqual(expected, signature);
}

export interface RazorpayPaymentEntity {
  id: string;
  order_id?: string;
  status: string;
  amount?: number;
  currency?: string;
  captured?: boolean;
  error_code?: string | null;
  error_description?: string | null;
  error_reason?: string | null;
  created_at?: number;
  method?: string;
}

export async function fetchRazorpayOrderPayments(orderId: string): Promise<RazorpayPaymentEntity[]> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured on the server.');
  }
  const response = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`,
    {
      method: 'GET',
      headers: {
        Authorization: `Basic ${getBasicAuthHeader()}`,
      },
    }
  );
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay order payments fetch failed (${response.status}): ${errText}`);
  }
  const json = (await response.json()) as { items?: RazorpayPaymentEntity[] };
  return Array.isArray(json.items) ? json.items : [];
}

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPaymentEntity> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured on the server.');
  }
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Basic ${getBasicAuthHeader()}`,
      },
    }
  );
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay payment fetch failed (${response.status}): ${errText}`);
  }
  return (await response.json()) as RazorpayPaymentEntity;
}

export interface ResolvedRazorpayOrderState {
  status: 'paid' | 'failed' | 'refunded' | 'created';
  gatewayStatus: string;
  paymentId?: string;
  paidAt?: Date;
  failureCode?: string;
  failureReason?: string;
}

/**
 * Resolves the authoritative status of a Razorpay order from its payment attempts.
 * Priority: refunded > captured (paid) > failed > created (pending).
 */
export async function resolveRazorpayOrderStatus(
  orderId: string
): Promise<ResolvedRazorpayOrderState> {
  const attempts = await fetchRazorpayOrderPayments(orderId);
  if (attempts.length === 0) {
    return { status: 'created', gatewayStatus: 'no_attempts' };
  }

  // Sort newest first by created_at
  const sorted = [...attempts].sort((a, b) => (b.created_at ?? 0) - (a.created_at ?? 0));

  const refunded = sorted.find((p) => p.status === 'refunded');
  if (refunded) {
    return {
      status: 'refunded',
      gatewayStatus: refunded.status,
      paymentId: refunded.id,
      paidAt: refunded.created_at ? new Date(refunded.created_at * 1000) : undefined,
    };
  }

  const captured = sorted.find((p) => p.status === 'captured' || p.captured === true);
  if (captured) {
    return {
      status: 'paid',
      gatewayStatus: captured.status,
      paymentId: captured.id,
      paidAt: captured.created_at ? new Date(captured.created_at * 1000) : undefined,
    };
  }

  const authorized = sorted.find((p) => p.status === 'authorized');
  if (authorized) {
    return {
      status: 'created',
      gatewayStatus: 'authorized',
      paymentId: authorized.id,
    };
  }

  const latestFailed = sorted.find((p) => p.status === 'failed');
  if (latestFailed) {
    return {
      status: 'failed',
      gatewayStatus: latestFailed.status,
      paymentId: latestFailed.id,
      failureCode: latestFailed.error_code || undefined,
      failureReason:
        latestFailed.error_description || latestFailed.error_reason || 'Payment failed at gateway',
    };
  }

  return {
    status: 'created',
    gatewayStatus: sorted[0].status || 'created',
    paymentId: sorted[0].id,
  };
}
