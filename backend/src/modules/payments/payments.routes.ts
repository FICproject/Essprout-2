import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { paymentVerifySchema } from '@essprout/schemas';
import { CAREER_SERVICE_CATALOG } from '@essprout/constants';
import { PERMISSIONS } from '@essprout/permissions';
import { Payment } from '../../database/models/Payment.js';
import { JobModel } from '../../database/models/Job.js';
import { CandidateProfile } from '../../database/models/CandidateProfile.js';
import { PlacementModel } from '../../database/models/OfferPlacement.js';
import {
  EmployerInvoiceModel,
  RefundModel,
  ServiceCatalogueModel,
  WebhookEventModel,
} from '../../database/models/Finance.js';
import {
  CareerServiceOrder,
  Subscription,
  SubscriptionPlan,
} from '../../database/models/Subscription.js';
import { env } from '../../config/env.js';
import {
  createCloudinaryUploadSignature,
  isCloudinaryConfigured,
  uploadToCloudinary,
} from '../../services/cloudinary.service.js';
import {
  createRazorpayOrder,
  isRazorpayConfigured,
  isRazorpayWebhookSecretConfigured,
  resolveRazorpayOrderStatus,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../../services/razorpay.service.js';
import {
  authenticate,
  authorizeRoles,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.js';
import type { RequestWithId } from '../../middleware/requestId.middleware.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { reconcileSubscriptionsCredits } from '../../services/quota.service.js';

export const paymentsRouter = Router();

paymentsRouter.get('/plans', async (req, res, next) => {
  try {
    const audience = req.query.audience;
    const category = req.query.category;
    const filter: Record<string, unknown> = {
      isActive: true,
      $or: [{ status: 'published' }, { status: { $exists: false } }],
      displayOnPricingPage: { $ne: false },
    };
    if (audience === 'candidate' || audience === 'employer') {
      filter.audience = audience;
    }
    if (typeof category === 'string' && category !== 'all') {
      filter.category = category;
    }
    const items = await SubscriptionPlan.find(filter)
      .sort({ displayOrder: 1, basePriceINR: 1, priceMonthlyINR: 1 })
      .lean();
    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({
      success: true,
      message: 'Subscription plans fetched',
      data: items,
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get('/razorpay/config', (_req, res) => {
  res.json({
    success: true,
    message: 'Razorpay configuration status',
    data: {
      configured: isRazorpayConfigured(),
      keyId: env.RAZORPAY_KEY_ID || null,
    },
  });
});

paymentsRouter.post('/razorpay/registration-order', async (req, res, next) => {
  try {
    if (!isRazorpayConfigured()) {
      res.status(503).json({ success: false, message: 'Razorpay is not configured on the server.' });
      return;
    }
    const planCode = typeof req.body?.planCode === 'string' ? req.body.planCode.trim() : '';
    const plan = planCode
      ? await SubscriptionPlan.findOne({ code: planCode, isActive: true }).lean()
      : null;
    if (!plan) {
      res.status(404).json({ success: false, message: 'Selected subscription plan not found.' });
      return;
    }
    const base = Number((plan as any).basePriceINR ?? (plan as any).priceMonthlyINR ?? 0);
    const gst = (plan as any).gstApplicable
      ? Number((plan as any).gstAmountINR ?? Math.round((base * Number((plan as any).gstPercent ?? 18)) / 100))
      : 0;
    const total = Number((plan as any).totalPriceINR ?? base + gst);
    if (total <= 0) {
      res.status(400).json({ success: false, message: 'Free plans do not require payment.' });
      return;
    }
    const order = await createRazorpayOrder({
      amountINR: total,
      receipt: `emp_reg_${Date.now()}`.slice(0, 40),
      notes: {
        planCode,
        companyName: String(req.body?.companyName || '').slice(0, 60),
        email: String(req.body?.email || '').slice(0, 60),
      },
    });
    res.json({ success: true, message: 'Registration order created', data: order });
  } catch (err) {
    next(err);
  }
});

async function resolvePlanDetails(input: {
  planId?: string;
  planCode?: string;
  planName?: string;
  validityDays?: number;
}) {
  let planDoc = null;
  if (input.planId) {
    try {
      planDoc = await SubscriptionPlan.findById(input.planId).lean();
    } catch {
      planDoc = null;
    }
  }
  if (!planDoc && input.planCode) {
    try {
      planDoc = await SubscriptionPlan.findOne({ code: input.planCode }).lean();
    } catch {
      planDoc = null;
    }
  }
  return {
    planDoc,
    planId: planDoc?._id,
    planCode: planDoc?.code ?? input.planCode,
    planName: planDoc?.name ?? input.planName,
    validityDays: input.validityDays ?? planDoc?.validityDays,
  };
}

function inferPaymentPurpose(
  role: string,
  explicit?: 'candidate_premium' | 'company_subscription' | 'hot_job' | 'featured_job' | 'career_service',
  serviceType?: string
) {
  if (explicit) return explicit;
  if (serviceType) return 'career_service';
  if (role === 'candidate') return 'candidate_premium';
  return 'company_subscription';
}

const razorpayOrderSchema = z.object({
  amountINR: z.number().positive(),
  receipt: z.string().min(1).max(40).optional(),
  notes: z.record(z.string()).optional(),
  purpose: z
    .enum([
      'candidate_premium',
      'company_subscription',
      'hot_job',
      'featured_job',
      'career_service',
    ])
    .optional(),
  companyId: z.string().optional(),
  planId: z.string().optional(),
  planCode: z.string().optional(),
  planName: z.string().optional(),
  billingCycle: z.enum(['monthly', 'yearly', 'one_time', 'trial']).optional(),
  validityDays: z.number().int().positive().optional(),
  serviceType: z.string().optional(),
  termsAccepted: z.boolean().optional(),
  idempotencyKey: z.string().optional(),
});

paymentsRouter.post('/razorpay/order', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = razorpayOrderSchema.parse(req.body);
    const purpose = inferPaymentPurpose(req.user!.role, parsed.purpose, parsed.serviceType);

    if (purpose === 'career_service' && parsed.termsAccepted === false) {
      res.status(400).json({ success: false, message: 'Terms acceptance is required for career services' });
      return;
    }

    if (parsed.idempotencyKey) {
      const existing = await Payment.findOne({ idempotencyKey: parsed.idempotencyKey }).lean();
      if (existing) {
        res.status(200).json({
          success: true,
          message: 'Existing Razorpay order returned (idempotent)',
          data: {
            id: existing.razorpayOrderId,
            amount: Math.round(existing.amountINR * 100),
            currency: existing.currency,
            receipt: existing.invoiceNumber,
            paymentId: existing._id,
            invoiceNumber: existing.invoiceNumber,
          },
        });
        return;
      }
    }

    const planCodeFromNotes = parsed.planCode ?? parsed.notes?.planCode;
    const planDetails = await resolvePlanDetails({
      planId: parsed.planId,
      planCode: planCodeFromNotes,
      planName: parsed.planName ?? parsed.notes?.planName,
      validityDays: parsed.validityDays,
    });

    // Server-side price validation when ordering a known plan (prevents client price tampering)
    let authoritativeAmountINR = parsed.amountINR;
    if (planDetails.planDoc && purpose !== 'hot_job' && purpose !== 'career_service') {
      const pDoc = planDetails.planDoc as unknown as {
        basePriceINR?: number;
        priceMonthlyINR?: number;
        gstApplicable?: boolean;
        gstPercent?: number;
        gstAmountINR?: number;
        totalPriceINR?: number;
      };
      const base = Number(pDoc.basePriceINR ?? pDoc.priceMonthlyINR ?? 0);
      const gst = pDoc.gstApplicable
        ? Number(pDoc.gstAmountINR ?? Math.round((base * Number(pDoc.gstPercent ?? 18)) / 100))
        : 0;
      const expectedTotal = Number(pDoc.totalPriceINR ?? base + gst);
      if (expectedTotal > 0) {
        if (Math.abs(parsed.amountINR - expectedTotal) > 1) {
          res.status(400).json({
            success: false,
            message: `Order amount mismatch. Expected ₹${expectedTotal} for the selected plan.`,
          });
          return;
        }
        authoritativeAmountINR = expectedTotal;
      }
    }

    const receipt = parsed.receipt || `rcpt_${Date.now()}`;
    const order = await createRazorpayOrder({
      amountINR: authoritativeAmountINR,
      receipt,
      notes: {
        userId: req.user!.id,
        purpose,
        ...(planDetails.planCode ? { planCode: planDetails.planCode } : {}),
        ...(parsed.notes ?? {}),
      },
    });

    const invoiceNumber = `ESS-${Date.now()}-${crypto.randomInt(100, 999)}`;
    const payment = await Payment.create({
      userId: req.user!.id,
      userRole: req.user!.role,
      companyId: parsed.companyId ?? req.user!.companyId,
      purpose,
      transactionType:
        purpose === 'hot_job'
          ? 'hot_job_upgrade'
          : purpose === 'company_subscription'
          ? 'job_posting'
          : 'other',
      planId: planDetails.planId,
      planCode: planDetails.planCode,
      planName: planDetails.planName,
      billingCycle: parsed.billingCycle ?? (purpose === 'career_service' ? 'one_time' : 'monthly'),
      validityDays: planDetails.validityDays,
      serviceType: parsed.serviceType,
      amountINR: authoritativeAmountINR,
      currency: 'INR',
      razorpayOrderId: order.id,
      invoiceNumber,
      idempotencyKey: parsed.idempotencyKey,
      status: 'created',
      gatewayStatus: 'created',
    });

    if (purpose === 'career_service' && parsed.serviceType) {
      await CareerServiceOrder.create({
        candidateId: req.user!.id,
        serviceType: parsed.serviceType,
        priceINR: parsed.amountINR,
        paymentId: payment._id,
        termsAccepted: parsed.termsAccepted ?? true,
        status: 'pending_payment',
      });
    }

    res.status(201).json({
      success: true,
      message: 'Razorpay order created',
      data: {
        ...order,
        paymentId: payment._id,
        invoiceNumber: payment.invoiceNumber,
      },
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get('/cloudinary/signature', authenticate, (req, res, next) => {
  try {
    if (!isCloudinaryConfigured()) {
      res.status(503).json({
        success: false,
        message: 'Cloudinary is not configured in backend/.env',
      });
      return;
    }
    const folder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
    const rt =
      req.query.resourceType === 'image' || req.query.resourceType === 'raw'
        ? req.query.resourceType
        : 'auto';
    const data = createCloudinaryUploadSignature(folder, rt);
    res.json({
      success: true,
      message: 'Cloudinary upload signature generated',
      data,
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post('/cloudinary/upload', authenticate, async (req, res, next) => {
  try {
    if (!isCloudinaryConfigured()) {
      res.status(503).json({
        success: false,
        message: 'Cloudinary is not configured in backend/.env',
      });
      return;
    }
    const parsed = z
      .object({
        file: z.string().min(10),
        folder: z.string().optional(),
        resourceType: z.enum(['auto', 'image', 'raw']).default('auto'),
      })
      .parse(req.body);

    const result = await uploadToCloudinary(parsed.file, parsed.folder, parsed.resourceType);
    res.status(201).json({
      success: true,
      message: 'File uploaded to Cloudinary',
      data: {
        url: result.secure_url,
        publicId: result.public_id,
        format: result.format,
        bytes: result.bytes,
        resourceType: result.resource_type,
      },
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get('/career-services/catalog', async (req, res, next) => {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const filter = includeInactive ? {} : { isActive: true };
    const items = await ServiceCatalogueModel.find(filter).sort({ priceINR: 1 }).lean();
    res.json({
      success: true,
      message: 'Optional career services catalog fetched',
      data: items.length > 0 || includeInactive ? items : CAREER_SERVICE_CATALOG,
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post(
  '/career-services/catalog',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          code: z.string().min(2),
          title: z.string().min(2),
          description: z.string().min(5),
          inclusions: z.array(z.string()).default([]),
          deliveryDays: z.number().int().min(1).default(3),
          priceINR: z.number().positive(),
          isActive: z.boolean().default(true),
        })
        .parse(req.body);
      const item = await ServiceCatalogueModel.create(parsed);
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'CAREER_SERVICE_CREATED',
        targetType: 'ServiceCatalogue',
        targetId: item.id,
        requestId: req.requestId,
      });
      res.status(201).json({ success: true, message: 'Career service created', data: item });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.patch(
  '/career-services/catalog/:id',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          title: z.string().min(2).optional(),
          description: z.string().min(5).optional(),
          inclusions: z.array(z.string()).optional(),
          deliveryDays: z.number().int().min(1).optional(),
          priceINR: z.number().positive().optional(),
          isActive: z.boolean().optional(),
        })
        .parse(req.body);
      const item = await ServiceCatalogueModel.findByIdAndUpdate(req.params.id, parsed, { new: true });
      if (!item) {
        res.status(404).json({ success: false, message: 'Service not found' });
        return;
      }
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'CAREER_SERVICE_UPDATED',
        targetType: 'ServiceCatalogue',
        targetId: item.id,
        requestId: req.requestId,
      });
      res.json({ success: true, message: 'Career service updated', data: item });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.delete(
  '/career-services/catalog/:id',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const deleted = await ServiceCatalogueModel.findByIdAndDelete(req.params.id);
      if (!deleted) {
        res.status(404).json({ success: false, message: 'Service not found' });
        return;
      }
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'CAREER_SERVICE_DELETED',
        targetType: 'ServiceCatalogue',
        targetId: String(req.params.id),
        requestId: req.requestId,
      });
      res.json({ success: true, message: 'Career service deleted', data: deleted });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.get(
  '/career-services/orders',
  authenticate,
  authorizeRoles('super_admin', 'admin', 'finance_user', 'counsellor', 'hr_head'),
  async (_req, res, next) => {
    try {
      const orders = await CareerServiceOrder.find()
        .populate('candidateId', 'fullName email')
        .populate('assignedProviderId', 'fullName email')
        .populate('paymentId', 'amountINR status razorpayPaymentId razorpayOrderId paidAt')
        .sort({ createdAt: -1 })
        .lean();

      // Deduplicate repeated identical unpaid/pending orders for the same candidate + service + day
      const seenKeys = new Set<string>();
      const deduped = orders.filter((o: any) => {
        const pay = o.paymentId && typeof o.paymentId === 'object' ? o.paymentId : null;
        const isPaid = String(pay?.status || '').toLowerCase() === 'paid' || o.status === 'scheduled' || o.status === 'completed';
        const candKey = String(o.candidateId?._id || o.candidateId || '');
        const svcKey = String(o.serviceType || o.serviceTitle || '');
        const dayKey = o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : '';
        const composite = `${candKey}|${svcKey}|${dayKey}`;
        if (isPaid) {
          seenKeys.add(composite);
          return true;
        }
        // Skip duplicate pending_payment entries on the same day for the same candidate+service
        if (seenKeys.has(composite)) return false;
        seenKeys.add(composite);
        return true;
      });

      res.json({ success: true, message: 'Career service orders fetched', data: deduped });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.get('/me', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const filter = req.user?.companyId
      ? { $or: [{ userId: req.user.id }, { companyId: req.user.companyId }] }
      : { userId: req.user!.id };
    const [payments, rawSubscriptions, serviceOrders, invoices] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1 }).lean(),
      Subscription.find(filter).sort({ createdAt: -1 }).lean(),
      CareerServiceOrder.find({ candidateId: req.user!.id }).sort({ createdAt: -1 }).lean(),
      req.user?.companyId
        ? EmployerInvoiceModel.find({ companyId: req.user.companyId }).sort({ createdAt: -1 }).lean()
        : Promise.resolve([]),
    ]);
    const subscriptions = req.user?.companyId
      ? await reconcileSubscriptionsCredits(rawSubscriptions, req.user.companyId)
      : rawSubscriptions;
    res.json({
      success: true,
      message: 'Billing history fetched',
      data: { payments, subscriptions, serviceOrders, invoices },
    });
  } catch (err) {
    next(err);
  }
});

const createOrderExtendedSchema = z.object({
  purpose: z.enum([
    'candidate_premium',
    'company_subscription',
    'hot_job',
    'featured_job',
    'career_service',
  ]),
  amountINR: z.number().positive(),
  companyId: z.string().optional(),
  planId: z.string().optional(),
  planCode: z.string().optional(),
  planName: z.string().optional(),
  billingCycle: z.enum(['monthly', 'yearly', 'one_time', 'trial']).optional(),
  validityDays: z.number().int().positive().optional(),
  serviceType: z.string().optional(),
  termsAccepted: z.boolean().default(true),
  idempotencyKey: z.string().optional(),
});

paymentsRouter.post('/create-order', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createOrderExtendedSchema.parse(req.body);
    if (parsed.purpose === 'career_service' && !parsed.termsAccepted) {
      res.status(400).json({ success: false, message: 'Terms acceptance is required for career services' });
      return;
    }

    if (parsed.idempotencyKey) {
      const existing = await Payment.findOne({ idempotencyKey: parsed.idempotencyKey }).lean();
      if (existing) {
        res.status(200).json({
          success: true,
          message: 'Existing payment order returned (idempotent)',
          data: existing,
        });
        return;
      }
    }

    const planDetails = await resolvePlanDetails({
      planId: parsed.planId,
      planCode: parsed.planCode,
      planName: parsed.planName,
      validityDays: parsed.validityDays,
    });

    const razorpayOrderId = `order_${crypto.randomBytes(8).toString('hex')}`;
    const invoiceNumber = `ESS-${Date.now()}-${crypto.randomInt(100, 999)}`;

    const payment = await Payment.create({
      userId: req.user!.id,
      userRole: req.user!.role,
      companyId: parsed.companyId ?? req.user!.companyId,
      purpose: parsed.purpose,
      planId: planDetails.planId,
      planCode: planDetails.planCode,
      planName: planDetails.planName,
      billingCycle: parsed.billingCycle ?? (parsed.purpose === 'career_service' ? 'one_time' : 'monthly'),
      validityDays: planDetails.validityDays,
      serviceType: parsed.serviceType,
      amountINR: parsed.amountINR,
      currency: 'INR',
      razorpayOrderId,
      invoiceNumber,
      idempotencyKey: parsed.idempotencyKey,
      status: 'created',
    });

    if (parsed.purpose === 'career_service' && parsed.serviceType) {
      await CareerServiceOrder.create({
        candidateId: req.user!.id,
        serviceType: parsed.serviceType,
        priceINR: parsed.amountINR,
        paymentId: payment._id,
        termsAccepted: parsed.termsAccepted,
        status: 'pending_payment',
      });
    }

    res.status(201).json({ success: true, message: 'Payment order created', data: payment });
  } catch (err) {
    next(err);
  }
});

export async function fulfillPaidOrder(paymentId: string, actorId: string, requestId?: string) {
  const payment = await Payment.findById(paymentId);
  if (!payment) return null;

  const { planDoc } = await resolvePlanDetails({
    planId: payment.planId ? payment.planId.toString() : undefined,
    planCode: payment.planCode,
  });

  const billingCycle: 'monthly' | 'yearly' | 'trial' =
    payment.billingCycle === 'yearly'
      ? 'yearly'
      : payment.billingCycle === 'trial'
      ? 'trial'
      : 'monthly';
  const durationDays =
    payment.validityDays ??
    planDoc?.validityDays ??
    (payment.purpose === 'candidate_premium' ? 60 : billingCycle === 'yearly' ? 365 : 30);
  const now = new Date();
  const endsAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

  const planSnapshot = planDoc
    ? {
        name: planDoc.name,
        category: planDoc.category,
        basePriceINR: planDoc.basePriceINR ?? payment.amountINR,
        gstApplicable: Boolean(planDoc.gstApplicable),
        gstPercent: planDoc.gstPercent ?? 0,
        gstAmountINR: planDoc.gstAmountINR ?? 0,
        totalPriceINR: planDoc.totalPriceINR ?? payment.amountINR,
        validityDays: durationDays,
        features: planDoc.features ?? [],
        credits: planDoc.credits,
      }
    : undefined;

  const credits = planDoc?.credits
    ? {
        jobTotal: planDoc.credits.jobCredits ?? 0,
        jobUsed: 0,
        candidateViewTotal: planDoc.credits.candidateViews ?? 0,
        candidateViewUsed: 0,
        hotJobTotal: planDoc.credits.hotJobCredits ?? 0,
        hotJobUsed: 0,
        leadTotal: planDoc.credits.leadCredits ?? 0,
        leadUsed: 0,
      }
    : undefined;

  if (payment.purpose === 'candidate_premium') {
    await CandidateProfile.findOneAndUpdate(
      { userId: payment.userId },
      { $set: { isPremium: true } },
      { upsert: true }
    );
    await Subscription.findOneAndUpdate(
      { paymentId: payment._id },
      {
        $setOnInsert: {
          userId: payment.userId,
          planId: planDoc?._id ?? payment.planId,
          planCode: payment.planCode || planDoc?.code || 'candidate_premium',
          billingCycle,
          paymentId: payment._id,
        },
        $set: {
          status: 'active',
          paymentStatus: 'paid',
          startsAt: now,
          endsAt,
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: payment.razorpayPaymentId,
          invoiceNumber: payment.invoiceNumber,
          ...(planSnapshot ? { planSnapshot } : {}),
          ...(credits ? { credits } : {}),
        },
      },
      { upsert: true }
    );
  } else if (payment.purpose === 'company_subscription' && payment.companyId) {
    await Subscription.findOneAndUpdate(
      { paymentId: payment._id },
      {
        $setOnInsert: {
          userId: payment.userId,
          companyId: payment.companyId,
          planId: planDoc?._id ?? payment.planId,
          planCode: payment.planCode || planDoc?.code || 'EMPLOYER_GROWTH',
          billingCycle,
          paymentId: payment._id,
        },
        $set: {
          status: 'active',
          paymentStatus: 'paid',
          startsAt: now,
          endsAt,
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: payment.razorpayPaymentId,
          invoiceNumber: payment.invoiceNumber,
          ...(planSnapshot ? { planSnapshot } : {}),
          ...(credits ? { credits } : {}),
        },
      },
      { upsert: true }
    );
  } else if (payment.purpose === 'hot_job' && payment.jobId) {
    // Atomically upgrade job to Hot Job only if not already upgraded and paid
    const job = await JobModel.findOne({ _id: payment.jobId, isDeleted: false });
    if (job && !(job.classification === 'hot' && job.hotJobPaymentStatus === 'paid')) {
      const preservedExpiresAt =
        job.jobExpiresAt ||
        new Date(
          (job.jobActivatedAt || job.publishedAt || job.createdAt || now).getTime() +
            30 * 86400000
        );
      job.classification = 'hot';
      job.hotJobPaymentStatus = 'paid';
      job.hotJobUpgradePaymentId = payment._id;
      job.hotJobUpgradeAmountINR = payment.upgradeAmountINR ?? payment.amountINR;
      job.hotJobStartAt = now;
      // Preserve original job expiry date - do NOT restart validity on upgrade
      job.hotJobExpiresAt = preservedExpiresAt;
      if (!job.jobExpiresAt) job.jobExpiresAt = preservedExpiresAt;
      await job.save();
    }
  } else if (payment.purpose === 'career_service') {
    await CareerServiceOrder.findOneAndUpdate(
      { paymentId: payment._id },
      { status: 'scheduled', receiptNumber: `RCPT-${payment.invoiceNumber}` }
    );
  }

  await recordAuditLog({
    actorId,
    action: 'PAYMENT_VERIFIED',
    targetType: 'Payment',
    targetId: payment.id,
    requestId,
    metadata: {
      purpose: payment.purpose,
      amountINR: payment.amountINR,
      planCode: payment.planCode,
      planName: payment.planName,
      billingCycle: payment.billingCycle,
    },
  });

  return payment;
}

export async function syncPaymentWithRazorpay(
  paymentId: string,
  actorId: string,
  requestId?: string
) {
  const payment = await Payment.findById(paymentId);
  if (!payment) {
    return { found: false as const, synced: false as const, reason: 'Payment not found' };
  }
  if (!isRazorpayConfigured()) {
    return {
      found: true as const,
      synced: false as const,
      payment,
      reason: 'Razorpay API keys are not configured on the server',
    };
  }
  if (!payment.razorpayOrderId || !payment.razorpayOrderId.startsWith('order_')) {
    return {
      found: true as const,
      synced: false as const,
      payment,
      reason: 'Invalid Razorpay order ID',
    };
  }

  const prevStatus = payment.status;
  const resolved = await resolveRazorpayOrderStatus(payment.razorpayOrderId);
  const now = new Date();
  payment.gatewayStatus = resolved.gatewayStatus;
  payment.lastSyncedAt = now;
  if (resolved.paymentId && !payment.razorpayPaymentId) {
    payment.razorpayPaymentId = resolved.paymentId;
  }

  let changed = false;
  if (resolved.status === 'refunded' && payment.status !== 'refunded') {
    payment.status = 'refunded';
    payment.refundStatus = 'refund_processed';
    payment.refundProcessedAt = payment.refundProcessedAt || now;
    changed = true;
  } else if (
    resolved.status === 'paid' &&
    payment.status !== 'refunded' &&
    payment.status !== 'paid'
  ) {
    payment.status = 'paid';
    payment.paidAt = payment.paidAt || resolved.paidAt || now;
    payment.failureCode = undefined;
    payment.failureReason = undefined;
    payment.failedAt = undefined;
    payment.cancelledByUser = false;
    changed = true;
  } else if (resolved.status === 'failed' && payment.status === 'created') {
    payment.status = 'failed';
    payment.failedAt = payment.failedAt || now;
    payment.failureCode = resolved.failureCode;
    payment.failureReason = resolved.failureReason;
    changed = true;
  }

  await payment.save();

  if (changed && payment.status === 'paid') {
    await fulfillPaidOrder(payment.id, actorId, requestId);
  }

  if (changed) {
    await recordAuditLog({
      actorId,
      action: 'PAYMENT_GATEWAY_SYNCED',
      targetType: 'Payment',
      targetId: payment.id,
      requestId,
      metadata: {
        fromStatus: prevStatus,
        toStatus: payment.status,
        gatewayStatus: resolved.gatewayStatus,
        razorpayPaymentId: payment.razorpayPaymentId,
        failureReason: payment.failureReason,
      },
    });
  }

  return {
    found: true as const,
    synced: true as const,
    changed,
    prevStatus,
    newStatus: payment.status,
    gatewayStatus: resolved.gatewayStatus,
    payment,
  };
}

const markFailedSchema = z.object({
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().optional(),
  failureCode: z.string().max(120).optional(),
  failureReason: z.string().max(500).optional(),
  cancelledByUser: z.boolean().optional(),
});

paymentsRouter.post(
  '/mark-failed',
  authenticate,
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = markFailedSchema.parse(req.body);
      const ownershipFilter = req.user?.companyId
        ? {
            razorpayOrderId: parsed.razorpayOrderId,
            $or: [{ userId: req.user.id }, { companyId: req.user.companyId }],
          }
        : { razorpayOrderId: parsed.razorpayOrderId, userId: req.user!.id };

      const payment = await Payment.findOne(ownershipFilter);
      if (!payment) {
        res.status(404).json({ success: false, message: 'Payment order not found' });
        return;
      }

      // Never downgrade a paid or refunded payment back to failed
      if (payment.status === 'paid' || payment.status === 'refunded') {
        res.json({
          success: true,
          message: `Payment is already ${payment.status}; status preserved.`,
          data: payment,
        });
        return;
      }

      const now = new Date();
      payment.status = 'failed';
      payment.failedAt = payment.failedAt || now;
      payment.cancelledByUser = Boolean(parsed.cancelledByUser);
      payment.failureCode =
        parsed.failureCode || (parsed.cancelledByUser ? 'USER_CANCELLED' : 'PAYMENT_FAILED');
      payment.failureReason =
        parsed.failureReason ||
        (parsed.cancelledByUser ? 'Payment cancelled by user' : 'Payment failed at checkout');
      payment.gatewayStatus = parsed.cancelledByUser ? 'cancelled' : 'failed';
      if (parsed.razorpayPaymentId && !payment.razorpayPaymentId) {
        payment.razorpayPaymentId = parsed.razorpayPaymentId;
      }
      await payment.save();

      await recordAuditLog({
        actorId: req.user!.id,
        action: parsed.cancelledByUser ? 'PAYMENT_CANCELLED' : 'PAYMENT_FAILED',
        targetType: 'Payment',
        targetId: payment.id,
        requestId: req.requestId,
        metadata: {
          razorpayOrderId: payment.razorpayOrderId,
          failureCode: payment.failureCode,
          failureReason: payment.failureReason,
        },
      });

      res.json({
        success: true,
        message: 'Payment status updated to failed',
        data: payment,
      });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.post(
  '/verify',
  authenticate,
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = paymentVerifySchema.parse(req.body);
      if (isRazorpayConfigured() && !env.PAYMENT_KEY_SECRET.startsWith('your-')) {
        const isValid = verifyRazorpayPaymentSignature(
          parsed.razorpayOrderId,
          parsed.razorpayPaymentId,
          parsed.razorpaySignature
        );
        if (!isValid) {
          await recordAuditLog({
            actorId: req.user!.id,
            action: 'PAYMENT_SIGNATURE_INVALID',
            targetType: 'Payment',
            targetId: parsed.razorpayOrderId,
            requestId: req.requestId,
            metadata: { razorpayPaymentId: parsed.razorpayPaymentId },
          });
          res.status(400).json({ success: false, message: 'Invalid payment signature' });
          return;
        }
      }

      const existing = await Payment.findOne({
        razorpayOrderId: parsed.razorpayOrderId,
        userId: req.user!.id,
      });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Payment order not found' });
        return;
      }
      if (existing.status === 'refunded') {
        res.json({
          success: true,
          message: 'Payment already refunded',
          data: existing,
        });
        return;
      }

      existing.razorpayPaymentId = parsed.razorpayPaymentId;
      existing.razorpaySignature = parsed.razorpaySignature;
      existing.status = 'paid';
      existing.paidAt = existing.paidAt || new Date();
      existing.gatewayStatus = 'captured';
      existing.lastSyncedAt = new Date();
      existing.failureCode = undefined;
      existing.failureReason = undefined;
      existing.failedAt = undefined;
      existing.cancelledByUser = false;
      await existing.save();

      await fulfillPaidOrder(existing.id, req.user!.id, req.requestId);
      res.json({ success: true, message: 'Payment verified', data: existing });
    } catch (err) {
      next(err);
    }
  }
);

// Idempotent Payment Gateway Webhook (supports BOTH native Razorpay payloads & internal test payloads)
const legacyWebhookSchema = z.object({
  idempotencyKey: z.string().min(4),
  eventType: z.string().default('payment.captured'),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  failureCode: z.string().optional(),
  failureReason: z.string().optional(),
});

paymentsRouter.post('/webhook', async (req: RequestWithId, res, next) => {
  try {
    const rawBody =
      (req as typeof req & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    const signature = String(req.headers['x-razorpay-signature'] || '');
    const webhookSecretConfigured = isRazorpayWebhookSecretConfigured();

    if (webhookSecretConfigured) {
      if (!verifyRazorpayWebhookSignature(rawBody, signature, env.PAYMENT_WEBHOOK_SECRET)) {
        res.status(400).json({ success: false, message: 'Invalid webhook signature' });
        return;
      }
    } else if (env.NODE_ENV === 'production') {
      res.status(503).json({
        success: false,
        message: 'Razorpay webhook secret is not configured on the server',
      });
      return;
    }

    let idempotencyKey = '';
    let eventType = '';
    let razorpayOrderId = '';
    let razorpayPaymentId: string | undefined;
    let failureCode: string | undefined;
    let failureReason: string | undefined;
    let refundId: string | undefined;
    let gatewayStatus: string | undefined;

    const bodyObj = req.body as Record<string, any> | undefined;
    if (bodyObj && typeof bodyObj.event === 'string' && bodyObj.payload) {
      // Native Razorpay webhook payload
      eventType = bodyObj.event;
      const payEntity = bodyObj.payload?.payment?.entity;
      const ordEntity = bodyObj.payload?.order?.entity;
      const refEntity = bodyObj.payload?.refund?.entity;

      razorpayPaymentId = payEntity?.id
        ? String(payEntity.id)
        : refEntity?.payment_id
        ? String(refEntity.payment_id)
        : undefined;
      razorpayOrderId = payEntity?.order_id
        ? String(payEntity.order_id)
        : ordEntity?.id
        ? String(ordEntity.id)
        : '';
      refundId = refEntity?.id ? String(refEntity.id) : undefined;
      gatewayStatus = payEntity?.status
        ? String(payEntity.status)
        : ordEntity?.status
        ? String(ordEntity.status)
        : refEntity?.status
        ? String(refEntity.status)
        : undefined;
      failureCode = payEntity?.error_code ? String(payEntity.error_code) : undefined;
      failureReason =
        payEntity?.error_description || payEntity?.error_reason || refEntity?.error_description
          ? String(
              payEntity?.error_description || payEntity?.error_reason || refEntity?.error_description
            )
          : undefined;

      const headerEventId = req.headers['x-razorpay-event-id'];
      idempotencyKey = headerEventId
        ? String(headerEventId)
        : crypto
            .createHash('sha256')
            .update(`${eventType}:${razorpayOrderId}:${razorpayPaymentId || ''}:${refundId || ''}`)
            .digest('hex');

      // Support refund events delivered to the single /webhook endpoint
      if (eventType.startsWith('refund.') && razorpayPaymentId) {
        const alreadyRefund = await WebhookEventModel.findOne({ idempotencyKey }).lean();
        if (alreadyRefund) {
          res.status(200).json({ success: true, message: 'Webhook already processed', data: { duplicate: true } });
          return;
        }
        await WebhookEventModel.create({
          idempotencyKey,
          eventType,
          orderId: razorpayOrderId || razorpayPaymentId,
        });
        const payDoc = await Payment.findOne({ razorpayPaymentId });
        if (payDoc) {
          const now = new Date();
          if (refundId && !payDoc.refundId) payDoc.refundId = refundId;
          if (eventType === 'refund.created' && payDoc.refundStatus !== 'refund_processed') {
            payDoc.refundStatus = 'refund_pending';
            payDoc.refundInitiatedAt = payDoc.refundInitiatedAt || now;
          } else if (eventType === 'refund.processed') {
            payDoc.refundStatus = 'refund_processed';
            payDoc.status = 'refunded';
            payDoc.refundProcessedAt = now;
            payDoc.refundFailureReason = undefined;
          } else if (eventType === 'refund.failed' && payDoc.refundStatus !== 'refund_processed') {
            payDoc.refundStatus = 'refund_failed';
            payDoc.refundFailedAt = now;
            payDoc.refundFailureReason = failureReason || 'Razorpay refund failed';
          }
          payDoc.lastSyncedAt = now;
          await payDoc.save();
        }
        res.status(200).json({ success: true, message: `Webhook ${eventType} processed` });
        return;
      }

      if (!['payment.captured', 'payment.authorized', 'payment.failed', 'order.paid'].includes(eventType)) {
        res.status(200).json({ success: true, message: `Event ${eventType} ignored` });
        return;
      }
      if (!razorpayOrderId) {
        res.status(200).json({ success: true, message: 'Webhook ignored (missing order_id)' });
        return;
      }
    } else {
      const parsed = legacyWebhookSchema.parse(req.body);
      idempotencyKey = parsed.idempotencyKey;
      eventType = parsed.eventType;
      razorpayOrderId = parsed.razorpayOrderId;
      razorpayPaymentId = parsed.razorpayPaymentId;
      failureCode = parsed.failureCode;
      failureReason = parsed.failureReason;
    }

    const alreadyProcessed = await WebhookEventModel.findOne({ idempotencyKey }).lean();
    if (alreadyProcessed) {
      res.status(200).json({
        success: true,
        message: 'Webhook already processed (idempotent)',
        data: { duplicate: true, eventId: alreadyProcessed._id },
      });
      return;
    }

    await WebhookEventModel.create({
      idempotencyKey,
      eventType,
      orderId: razorpayOrderId,
    });

    const payment = await Payment.findOne({ razorpayOrderId });
    if (!payment) {
      res.status(200).json({
        success: true,
        message: 'Webhook logged (order not found locally)',
        data: { duplicate: false, paymentStatus: 'not_found' },
      });
      return;
    }

    const now = new Date();
    const isFailure = eventType.toLowerCase().includes('fail');
    const isAuthorizedOnly = eventType === 'payment.authorized';

    payment.lastSyncedAt = now;
    if (gatewayStatus) payment.gatewayStatus = gatewayStatus;
    if (razorpayPaymentId) payment.razorpayPaymentId = razorpayPaymentId;

    if (isAuthorizedOnly) {
      // Do not mark paid until captured
      if (payment.status === 'created') {
        payment.gatewayStatus = 'authorized';
      }
      await payment.save();
    } else if (isFailure) {
      // Never downgrade a paid or refunded payment back to failed
      if (payment.status !== 'paid' && payment.status !== 'refunded') {
        payment.status = 'failed';
        payment.failedAt = payment.failedAt || now;
        payment.failureCode = failureCode || 'PAYMENT_FAILED';
        payment.failureReason = failureReason || 'Payment failed at gateway';
        payment.cancelledByUser = false;
        await payment.save();
        await recordAuditLog({
          actorId: payment.userId.toString(),
          action: 'PAYMENT_WEBHOOK_FAILED',
          targetType: 'Payment',
          targetId: payment.id,
          requestId: req.requestId,
          metadata: { eventType, failureCode: payment.failureCode, failureReason: payment.failureReason },
        });
      }
    } else {
      // payment.captured / order.paid
      if (payment.status !== 'refunded') {
        payment.status = 'paid';
        payment.paidAt = payment.paidAt || now;
        payment.gatewayStatus = gatewayStatus || 'captured';
        payment.failureCode = undefined;
        payment.failureReason = undefined;
        payment.failedAt = undefined;
        payment.cancelledByUser = false;
        await payment.save();
        await fulfillPaidOrder(payment.id, payment.userId.toString(), req.requestId);
      }
    }

    res.status(200).json({
      success: true,
      message: 'Webhook processed',
      data: { duplicate: false, paymentStatus: payment.status },
    });
  } catch (err) {
    next(err);
  }
});

// --- Career Service Fulfilment ---
paymentsRouter.patch(
  '/career-services/orders/:id/assign',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const { assignedProviderId } = z.object({ assignedProviderId: z.string().min(1) }).parse(req.body);
      const order = await CareerServiceOrder.findByIdAndUpdate(
        req.params.id,
        { assignedProviderId, status: 'assigned' },
        { new: true }
      );
      if (!order) {
        res.status(404).json({ success: false, message: 'Service order not found' });
        return;
      }
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'CAREER_SERVICE_ASSIGNED',
        targetType: 'CareerServiceOrder',
        targetId: order.id,
        requestId: req.requestId,
      });
      res.json({ success: true, message: 'Service order assigned', data: order });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.patch(
  '/career-services/orders/:id/complete',
  authenticate,
  authorizeRoles('super_admin', 'admin', 'finance_user', 'counsellor', 'hr_head'),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const { deliverablesNote } = z.object({ deliverablesNote: z.string().min(3) }).parse(req.body);
      const order = await CareerServiceOrder.findByIdAndUpdate(
        req.params.id,
        { deliverablesNote, status: 'completed' },
        { new: true }
      );
      if (!order) {
        res.status(404).json({ success: false, message: 'Service order not found' });
        return;
      }
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'CAREER_SERVICE_COMPLETED',
        targetType: 'CareerServiceOrder',
        targetId: order.id,
        requestId: req.requestId,
      });
      res.json({ success: true, message: 'Service order completed', data: order });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.patch(
  '/career-services/orders/:id/schedule',
  authenticate,
  authorizeRoles('super_admin', 'admin', 'finance_user', 'counsellor', 'hr_head'),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          scheduledAt: z.string().min(1),
          meetingLink: z.string().url().optional().or(z.literal('')),
          sessionNotes: z.string().max(1000).optional(),
        })
        .parse(req.body);
      const dt = new Date(parsed.scheduledAt);
      if (Number.isNaN(dt.getTime())) {
        res.status(400).json({ success: false, message: 'Invalid scheduled date and time' });
        return;
      }
      const order = await CareerServiceOrder.findByIdAndUpdate(
        req.params.id,
        {
          scheduledAt: dt,
          meetingLink: parsed.meetingLink || undefined,
          sessionNotes: parsed.sessionNotes?.trim() || undefined,
          status: 'scheduled',
        },
        { new: true }
      );
      if (!order) {
        res.status(404).json({ success: false, message: 'Service order not found' });
        return;
      }
      await recordAuditLog({
        actorId: req.user!.id,
        action: 'CAREER_SERVICE_SCHEDULED',
        targetType: 'CareerServiceOrder',
        targetId: order.id,
        requestId: req.requestId,
        afterSummary: { scheduledAt: dt.toISOString() },
      });
      res.json({ success: true, message: 'Service order scheduled', data: order });
    } catch (err) {
      next(err);
    }
  }
);

// --- Refunds ---
paymentsRouter.post('/refunds', authenticate, async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    const parsed = z
      .object({
        paymentId: z.string().min(1),
        serviceOrderId: z.string().optional(),
        invoiceId: z.string().optional(),
        amountINR: z.number().positive(),
        reason: z.string().min(5),
      })
      .parse(req.body);

    const payment = await Payment.findById(parsed.paymentId);
    if (!payment || payment.status !== 'paid') {
      res.status(400).json({ success: false, message: 'Refunds can only be requested on paid transactions' });
      return;
    }

    const refund = await RefundModel.create({
      ...parsed,
      requestedBy: req.user!.id,
      status: 'requested',
    });

    if (parsed.serviceOrderId) {
      await CareerServiceOrder.findByIdAndUpdate(parsed.serviceOrderId, { status: 'refund_requested' });
    }

    await recordAuditLog({
      actorId: req.user!.id,
      action: 'REFUND_REQUESTED',
      targetType: 'Refund',
      targetId: refund.id,
      requestId: req.requestId,
      reason: parsed.reason,
    });

    res.status(201).json({ success: true, message: 'Refund request submitted', data: refund });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get(
  '/refunds',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (_req, res, next) => {
    try {
      const refunds = await RefundModel.find()
        .populate('requestedBy', 'fullName email')
        .populate('paymentId', 'invoiceNumber amountINR purpose')
        .sort({ createdAt: -1 })
        .lean();
      res.json({ success: true, message: 'Refunds fetched', data: refunds });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.patch(
  '/refunds/:id/decision',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          status: z.enum(['approved', 'rejected', 'processed']),
          decisionReason: z.string().min(3, 'Mandatory Finance decision reason is required'),
        })
        .parse(req.body);

      const refund = await RefundModel.findByIdAndUpdate(
        req.params.id,
        {
          status: parsed.status,
          decisionReason: parsed.decisionReason,
          reviewedBy: req.user!.id,
          reviewedAt: new Date(),
        },
        { new: true }
      );
      if (!refund) {
        res.status(404).json({ success: false, message: 'Refund request not found' });
        return;
      }

      if (parsed.status === 'approved' || parsed.status === 'processed') {
        await Payment.findByIdAndUpdate(refund.paymentId, { status: 'refunded' });
        if (refund.serviceOrderId) {
          await CareerServiceOrder.findByIdAndUpdate(refund.serviceOrderId, { status: 'refunded' });
        }
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: `REFUND_${parsed.status.toUpperCase()}`,
        targetType: 'Refund',
        targetId: refund.id,
        requestId: req.requestId,
        reason: parsed.decisionReason,
      });

      res.json({ success: true, message: `Refund ${parsed.status}`, data: refund });
    } catch (err) {
      next(err);
    }
  }
);

// --- Employer Invoices (Strictly separated from Candidate Career Services) ---
paymentsRouter.post(
  '/invoices',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          companyId: z.string().min(1),
          placementId: z.string().optional(),
          billingType: z.enum(['subscription', 'per_job', 'managed_recruitment', 'placement_fee', 'milestone']),
          lines: z
            .array(
              z.object({
                description: z.string().min(2),
                quantity: z.number().int().min(1).default(1),
                unitPriceINR: z.number().min(0),
              })
            )
            .min(1),
          gstRatePercent: z.number().min(0).max(28).default(18),
        })
        .parse(req.body);

      if (parsed.placementId) {
        const placement = await PlacementModel.findById(parsed.placementId).lean();
        if (!placement || !placement.financeBillingTriggered) {
          res.status(400).json({
            success: false,
            message: 'Placement invoice requires verified joining and Finance billing trigger',
          });
          return;
        }
      }

      const lines = parsed.lines.map((l) => ({
        ...l,
        amountINR: l.quantity * l.unitPriceINR,
      }));
      const subtotalINR = lines.reduce((acc, l) => acc + l.amountINR, 0);
      const gstINR = Math.round((subtotalINR * parsed.gstRatePercent) / 100);
      const totalINR = subtotalINR + gstINR;
      const invoiceNumber = `INV-EMP-${Date.now()}-${crypto.randomInt(100, 999)}`;

      const invoice = await EmployerInvoiceModel.create({
        invoiceNumber,
        companyId: parsed.companyId,
        placementId: parsed.placementId,
        billingType: parsed.billingType,
        lines,
        subtotalINR,
        gstINR,
        totalINR,
        status: 'Issued',
        approvedTriggerBy: req.user!.id,
      });

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'EMPLOYER_INVOICE_ISSUED',
        targetType: 'EmployerInvoice',
        targetId: invoice.id,
        requestId: req.requestId,
        afterSummary: { totalINR, billingType: parsed.billingType },
      });

      res.status(201).json({ success: true, message: 'Employer invoice issued', data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.get(
  '/invoices',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (_req, res, next) => {
    try {
      const invoices = await EmployerInvoiceModel.find()
        .populate('companyId', 'name')
        .sort({ createdAt: -1 })
        .lean();
      res.json({ success: true, message: 'Employer invoices fetched', data: invoices });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.patch(
  '/invoices/:id/status',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          status: z.enum(['Draft', 'Issued', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled', 'Credited']),
          paidINR: z.number().min(0).optional(),
          paymentReference: z.string().optional(),
          reconciliationStatus: z.enum(['unreconciled', 'reconciled']).optional(),
          reason: z.string().min(3),
        })
        .parse(req.body);

      const invoice = await EmployerInvoiceModel.findById(req.params.id);
      if (!invoice) {
        res.status(404).json({ success: false, message: 'Invoice not found' });
        return;
      }

      invoice.status = parsed.status;
      if (parsed.paidINR !== undefined) invoice.paidINR = parsed.paidINR;
      if (parsed.paymentReference) invoice.paymentReferences.push(parsed.paymentReference);
      if (parsed.reconciliationStatus) invoice.reconciliationStatus = parsed.reconciliationStatus;
      await invoice.save();

      await recordAuditLog({
        actorId: req.user!.id,
        action: `EMPLOYER_INVOICE_${parsed.status.toUpperCase().replace(/\s+/g, '_')}`,
        targetType: 'EmployerInvoice',
        targetId: invoice.id,
        requestId: req.requestId,
        reason: parsed.reason,
      });

      res.json({ success: true, message: 'Invoice updated', data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

// --- Finance Reconciliation Report ---
paymentsRouter.get(
  '/finance/reconciliation',
  authenticate,
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (_req, res, next) => {
    try {
      const [candidatePaid, refundedTotal, employerInvoices] = await Promise.all([
        Payment.aggregate([
          { $match: { purpose: { $in: ['career_service', 'candidate_premium'] }, status: 'paid' } },
          { $group: { _id: null, totalINR: { $sum: '$amountINR' }, count: { $sum: 1 } } },
        ]),
        RefundModel.aggregate([
          { $match: { status: { $in: ['approved', 'processed'] } } },
          { $group: { _id: null, totalINR: { $sum: '$amountINR' }, count: { $sum: 1 } } },
        ]),
        EmployerInvoiceModel.find().lean(),
      ]);

      const employerInvoicedINR = employerInvoices.reduce((acc, i) => acc + i.totalINR, 0);
      const employerCollectedINR = employerInvoices.reduce((acc, i) => acc + i.paidINR, 0);
      const overdueInvoices = employerInvoices.filter((i) => i.status === 'Overdue');
      const unreconciledCount = employerInvoices.filter(
        (i) => i.reconciliationStatus === 'unreconciled'
      ).length;

      res.json({
        success: true,
        message: 'Finance reconciliation report generated',
        data: {
          candidateServicesRevenueINR: candidatePaid[0]?.totalINR ?? 0,
          candidateServicesCount: candidatePaid[0]?.count ?? 0,
          refundedINR: refundedTotal[0]?.totalINR ?? 0,
          employerInvoicedINR,
          employerCollectedINR,
          employerOutstandingINR: Math.max(0, employerInvoicedINR - employerCollectedINR),
          overdueInvoicesCount: overdueInvoices.length,
          overdueInvoicesINR: overdueInvoices.reduce((acc, i) => acc + Math.max(0, i.totalINR - i.paidINR), 0),
          unreconciledInvoicesCount: unreconciledCount,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.post('/razorpay/refund-webhook', async (req: RequestWithId, res, next) => {
  try {
    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody =
      (req as typeof req & { rawBody?: string }).rawBody ?? JSON.stringify(req.body || {});
    if (isRazorpayWebhookSecretConfigured()) {
      if (!verifyRazorpayWebhookSignature(rawBody, signature, env.PAYMENT_WEBHOOK_SECRET)) {
        res.status(400).json({ success: false, message: 'Invalid Razorpay webhook signature' });
        return;
      }
    } else if (env.NODE_ENV === 'production') {
      res.status(503).json({
        success: false,
        message: 'Razorpay webhook secret is not configured on the server',
      });
      return;
    }

    const event = String(req.body?.event || '');
    const refundEntity = req.body?.payload?.refund?.entity;
    const paymentId = refundEntity?.payment_id ? String(refundEntity.payment_id) : undefined;
    const refundId = refundEntity?.id ? String(refundEntity.id) : undefined;

    if (!paymentId || !['refund.created', 'refund.processed', 'refund.failed'].includes(event)) {
      res.json({ success: true, message: 'Event ignored' });
      return;
    }

    const payment = await Payment.findOne({ razorpayPaymentId: paymentId });
    if (!payment) {
      res.status(404).json({ success: false, message: 'Payment record not found' });
      return;
    }

    // Idempotent state transitions
    const now = new Date();
    if (refundId && !payment.refundId) payment.refundId = refundId;
    if (event === 'refund.created' && payment.refundStatus !== 'refund_processed') {
      payment.refundStatus = 'refund_pending';
      payment.refundInitiatedAt = payment.refundInitiatedAt || now;
    } else if (event === 'refund.processed') {
      payment.refundStatus = 'refund_processed';
      payment.status = 'refunded';
      payment.refundProcessedAt = now;
      payment.refundFailureReason = undefined;
    } else if (event === 'refund.failed' && payment.refundStatus !== 'refund_processed') {
      payment.refundStatus = 'refund_failed';
      payment.refundFailedAt = now;
      payment.refundFailureReason =
        refundEntity?.error_description || refundEntity?.status || 'Razorpay refund failed';
    }
    await payment.save();

    await recordAuditLog({
      actorId: payment.userId.toString(),
      action: `RAZORPAY_${event.replace('.', '_').toUpperCase()}`,
      targetType: 'Payment',
      targetId: payment.id,
      metadata: { refundId, paymentId, refundStatus: payment.refundStatus },
    });

    res.json({ success: true, message: `Webhook ${event} processed`, data: { refundStatus: payment.refundStatus } });
  } catch (err) {
    next(err);
  }
});
