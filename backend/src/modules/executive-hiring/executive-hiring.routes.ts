import { Router } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  ExecutiveHiringCandidateModel,
  ExecutiveHiringRequestModel,
} from '../../database/models/ExecutiveHiring.js';
import { CandidateLeadModel } from '../../database/models/CandidateLead.js';
import { CompanyModel } from '../../database/models/Company.js';
import { EmployerInvoiceModel } from '../../database/models/Finance.js';
import { UserModel } from '../../database/models/User.js';
import { env } from '../../config/env.js';
import {
  authenticate,
  authorizeRoles,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.js';
import type { RequestWithId } from '../../middleware/requestId.middleware.js';
import { dispatchNotification } from '../../services/notification.service.js';
import { sendExecutiveHiringBriefEmail } from '../../services/email.service.js';
import { recordAuditLog } from '../../services/audit.service.js';

export const executiveHiringRouter = Router();

const EMPLOYER_ACCESS_ROLES = [
  'company_owner',
  'employer_hr',
  'recruitment_manager',
  'hr_head',
  'super_admin',
  'admin',
] as const;

const ADMIN_ACCESS_ROLES = [
  'super_admin',
  'admin',
  'hr_head',
  'recruitment_manager',
] as const;

const docAttachmentSchema = z.object({
  key: z.string().min(1).max(400),
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(120).default('application/pdf'),
  sizeBytes: z.number().int().positive().max(6 * 1024 * 1024).optional(),
});

const createRequestSchema = z
  .object({
    roleTitle: z.string().trim().min(2, 'Role title is required').max(140),
    department: z.string().trim().max(120).optional(),
    seniorityLevel: z.string().trim().min(2).max(80).default('CXO / Director'),
    openings: z.number().int().min(1).max(50).default(1),
    workLocation: z.string().trim().min(2, 'Work location is required').max(160),
    workMode: z.enum(['On-site', 'Hybrid', 'Remote']).default('On-site'),
    relocationAllowed: z.boolean().default(false),
    expectedJoiningTimeline: z.string().trim().max(100).optional(),

    minTotalExpYears: z.number().min(0).max(50),
    maxTotalExpYears: z.number().min(0).max(60),
    minLeadershipExpYears: z.number().min(0).max(50).optional(),
    teamSizeManaged: z.string().trim().max(80).optional(),
    pnlResponsibility: z.string().trim().max(160).optional(),
    preferredIndustries: z.array(z.string().trim().min(1).max(80)).max(15).default([]),
    currentDesignationLevel: z.string().trim().max(120).optional(),

    minAnnualCTCINR: z.number().min(0),
    maxAnnualCTCINR: z.number().positive('Maximum Annual CTC must be greater than 0'),
    variableOrEquityNotes: z.string().trim().max(300).optional(),

    mustHaveAchievements: z
      .array(z.string().trim().min(2).max(260))
      .min(1, 'Please add at least one key achievement required'),
    leadershipCompetencies: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    qualifications: z.string().trim().max(240).optional(),
    certifications: z.string().trim().max(240).optional(),
    noticePeriodPreference: z.string().trim().max(100).optional(),
    languages: z.array(z.string().trim().min(1).max(60)).max(15).default([]),

    genderPreference: z.enum(['any', 'male', 'female', 'other']).default('any'),
    genderPreferenceNote: z.string().trim().max(240).optional(),
    ageRangeMin: z.number().int().min(18).max(80).optional(),
    ageRangeMax: z.number().int().min(18).max(85).optional(),
    isConfidential: z.boolean().default(false),
    jdDocument: docAttachmentSchema.optional(),
    additionalRemarks: z.string().trim().max(1200).optional(),
  })
  .refine((d) => d.maxTotalExpYears >= d.minTotalExpYears, {
    message: 'Maximum experience must be greater than or equal to minimum experience',
    path: ['maxTotalExpYears'],
  })
  .refine((d) => d.maxAnnualCTCINR >= d.minAnnualCTCINR, {
    message: 'Maximum Annual CTC must be greater than or equal to minimum Annual CTC',
    path: ['maxAnnualCTCINR'],
  })
  .refine(
    (d) =>
      d.ageRangeMin === undefined ||
      d.ageRangeMax === undefined ||
      d.ageRangeMax >= d.ageRangeMin,
    {
      message: 'Maximum age must be greater than or equal to minimum age',
      path: ['ageRangeMax'],
    }
  );

const employerFeedbackSchema = z.object({
  employerStatus: z.enum([
    'shortlisted',
    'interview_requested',
    'on_hold',
    'rejected',
    'hired',
  ]),
  employerFeedback: z.string().trim().max(800).optional(),
  preferredInterviewDate: z.string().trim().max(60).optional(),
  finalAnnualCTCINR: z.number().positive().optional(),
});

const adminUpdateRequestSchema = z.object({
  status: z
    .enum([
      'submitted',
      'under_review',
      'searching',
      'cvs_delivered',
      'interviewing',
      'hired',
      'on_hold',
      'closed',
    ])
    .optional(),
  statusNote: z.string().trim().max(500).optional(),
  internalAdminNotes: z.string().trim().max(2000).optional(),
  agreedFeePercent: z.number().min(0).max(100).optional(),
  gstPercent: z.number().min(0).max(28).optional(),
  quoteStatus: z.enum(['pending', 'quoted', 'accepted']).optional(),
  quoteNotes: z.string().trim().max(500).optional(),
});

const adminCreateCandidateSchema = z.object({
  sourceLeadId: z.string().optional(),
  fullName: z.string().trim().min(2).max(140),
  anonymizedLabel: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional(),
  currentTitle: z.string().trim().min(2).max(140),
  currentCompany: z.string().trim().max(140).optional(),
  location: z.string().trim().max(120).optional(),
  totalExpYears: z.number().min(0).max(60).default(0),
  currentCTCINR: z.number().min(0).optional(),
  expectedCTCINR: z.number().min(0).optional(),
  noticePeriod: z.string().trim().max(80).optional(),
  qualification: z.string().trim().max(160).optional(),
  keyAchievements: z.array(z.string().trim().min(1).max(260)).default([]),
  adminSummary: z.string().trim().max(1200).optional(),
  cvDocument: docAttachmentSchema.optional(),
  maskContactDetails: z.boolean().default(true),
  deliveryStatus: z.enum(['draft', 'delivered']).default('draft'),
});

const adminUpdateCandidateSchema = z.object({
  fullName: z.string().trim().min(2).max(140).optional(),
  anonymizedLabel: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional(),
  currentTitle: z.string().trim().min(2).max(140).optional(),
  currentCompany: z.string().trim().max(140).optional(),
  location: z.string().trim().max(120).optional(),
  totalExpYears: z.number().min(0).max(60).optional(),
  currentCTCINR: z.number().min(0).optional(),
  expectedCTCINR: z.number().min(0).optional(),
  noticePeriod: z.string().trim().max(80).optional(),
  qualification: z.string().trim().max(160).optional(),
  keyAchievements: z.array(z.string().trim().min(1).max(260)).optional(),
  adminSummary: z.string().trim().max(1200).optional(),
  cvDocument: docAttachmentSchema.optional(),
  maskContactDetails: z.boolean().optional(),
  deliveryStatus: z.enum(['draft', 'delivered', 'withdrawn']).optional(),
  employerStatus: z
    .enum([
      'pending_review',
      'shortlisted',
      'interview_requested',
      'on_hold',
      'rejected',
      'hired',
    ])
    .optional(),
  finalAnnualCTCINR: z.number().positive().optional(),
});

const generateInvoiceSchema = z.object({
  candidateId: z.string().min(1),
  finalAnnualCTCINR: z.number().positive('Confirmed Annual CTC is required'),
  agreedFeePercent: z.number().min(0.1).max(100).optional(),
  gstPercent: z.number().min(0).max(28).default(18),
  dueDateDays: z.number().int().min(1).max(90).default(15),
});

function sanitizeCandidateForEmployer(c: Record<string, unknown>) {
  const isMasked = Boolean(c.maskContactDetails) && c.employerStatus !== 'hired';
  return {
    ...c,
    fullName: isMasked ? (c.anonymizedLabel as string) || 'Executive Profile' : c.fullName,
    email: isMasked ? undefined : c.email,
    phone: isMasked ? undefined : c.phone,
    currentCompany: isMasked ? 'Confidential Employer' : c.currentCompany,
    isContactMasked: isMasked,
  };
}

function generateReferenceCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomInt(1000, 9999);
  return `EXEC-${year}-${suffix}`;
}

async function getActorName(userId: string): Promise<string> {
  const u = await UserModel.findById(userId).select('fullName').lean();
  return u?.fullName || 'User';
}

function getExecutiveHiringNotifyEmails(): string[] {
  const configured = env.EXECUTIVE_HIRING_NOTIFY_EMAIL.split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  return Array.from(new Set(['gowrishankar@essprout.com', ...configured]));
}

async function notifyAdmins(title: string, message: string, link: string, eventKey: string) {
  const extraEmails = getExecutiveHiringNotifyEmails().map((e) => e.toLowerCase());
  const admins = await UserModel.find({
    isActive: true,
    $or: [
      { role: { $in: ['super_admin', 'admin', 'hr_head'] } },
      { email: { $in: extraEmails } },
    ],
  })
    .select('_id')
    .lean();
  await Promise.allSettled(
    admins.map((a) =>
      dispatchNotification({
        userId: a._id.toString(),
        eventKey,
        title,
        message,
        type: 'system',
        link,
        isTransactional: true,
      })
    )
  );
}

// ---------- EMPLOYER ENDPOINTS ----------

executiveHiringRouter.get(
  '/requests',
  authenticate,
  authorizeRoles(...EMPLOYER_ACCESS_ROLES),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(400).json({
          success: false,
          message: 'Company profile is required to access Executive Hiring.',
        });
        return;
      }

      const items = await ExecutiveHiringRequestModel.find({ companyId })
        .select('-internalAdminNotes')
        .sort({ createdAt: -1 })
        .lean();

      const ids = items.map((i) => i._id);
      const invoiceIds = items.map((i) => i.invoiceId).filter(Boolean);

      const [candCounts, invoices] = await Promise.all([
        ids.length
          ? ExecutiveHiringCandidateModel.aggregate([
              { $match: { requestId: { $in: ids }, deliveryStatus: 'delivered' } },
              {
                $group: {
                  _id: '$requestId',
                  deliveredCount: { $sum: 1 },
                  shortlistedCount: {
                    $sum: { $cond: [{ $eq: ['$employerStatus', 'shortlisted'] }, 1, 0] },
                  },
                  hiredCount: {
                    $sum: { $cond: [{ $eq: ['$employerStatus', 'hired'] }, 1, 0] },
                  },
                },
              },
            ])
          : Promise.resolve([]),
        invoiceIds.length
          ? EmployerInvoiceModel.find({ _id: { $in: invoiceIds } })
              .select('invoiceNumber subtotalINR gstINR totalINR status dueDate')
              .lean()
          : Promise.resolve([]),
      ]);

      const countMap = new Map(candCounts.map((c) => [String(c._id), c]));
      const invoiceMap = new Map(invoices.map((inv) => [String(inv._id), inv]));

      const enriched = items.map((item) => {
        const stats = countMap.get(String(item._id));
        const invoice = item.invoiceId ? invoiceMap.get(String(item.invoiceId)) : null;
        return {
          ...item,
          deliveredCount: stats?.deliveredCount ?? 0,
          shortlistedCount: stats?.shortlistedCount ?? 0,
          hiredCount: stats?.hiredCount ?? 0,
          invoice,
        };
      });

      res.json({
        success: true,
        message: 'Executive hiring mandates fetched',
        data: enriched,
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.post(
  '/requests',
  authenticate,
  authorizeRoles(...EMPLOYER_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const companyId = req.user?.companyId;
      if (!companyId) {
        res.status(400).json({
          success: false,
          message: 'Company profile is required before submitting an executive hiring brief.',
        });
        return;
      }

      const parsed = createRequestSchema.parse(req.body);
      let referenceCode = generateReferenceCode();
      while (await ExecutiveHiringRequestModel.exists({ referenceCode })) {
        referenceCode = generateReferenceCode();
      }

      const doc = await ExecutiveHiringRequestModel.create({
        ...parsed,
        referenceCode,
        companyId,
        requestedByUserId: req.user!.id,
        feePercentMin: 10,
        feePercentMax: 12,
        gstPercent: 18,
        quoteStatus: 'pending',
        status: 'submitted',
        statusHistory: [
          {
            toStatus: 'submitted',
            note: 'Executive hiring brief submitted by employer.',
            actorId: new mongoose.Types.ObjectId(req.user!.id),
            actorRole: req.user!.role,
            actorName: await getActorName(req.user!.id),
            changedAt: new Date(),
          },
        ],
      });

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'EXECUTIVE_MANDATE_CREATED',
        targetType: 'ExecutiveHiringRequest',
        targetId: doc.id,
        requestId: req.requestId,
        afterSummary: {
          referenceCode: doc.referenceCode,
          roleTitle: doc.roleTitle,
          isConfidential: doc.isConfidential,
        },
      });

      notifyAdmins(
        `New Executive Mandate: ${doc.roleTitle}`,
        `${doc.referenceCode} submitted (${doc.seniorityLevel}${doc.isConfidential ? ', Confidential' : ''}).`,
        '/executive-hiring',
        'EXECUTIVE_MANDATE_SUBMITTED'
      ).catch(() => {});

      void (async () => {
        try {
          const [company, requester, adminUsers] = await Promise.all([
            CompanyModel.findById(companyId)
              .select('name displayName email phone')
              .lean(),
            UserModel.findById(req.user!.id)
              .select('fullName email phone')
              .lean(),
            UserModel.find({
              role: { $in: ['super_admin', 'admin', 'hr_head'] },
              isActive: true,
            })
              .select('email')
              .lean(),
          ]);

          const recipients = [
            ...getExecutiveHiringNotifyEmails(),
            ...adminUsers.map((u) => u.email).filter(Boolean),
          ];

          await sendExecutiveHiringBriefEmail({
            mandate: doc,
            recipients,
            company,
            requester,
          });
        } catch (emailErr) {
          console.error('[executive-hiring] Failed to send brief email:', emailErr);
        }
      })();

      const safeDoc = doc.toObject();
      delete safeDoc.internalAdminNotes;
      res.status(201).json({
        success: true,
        message: `Executive hiring brief ${doc.referenceCode} submitted.`,
        data: safeDoc,
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.get(
  '/requests/:id',
  authenticate,
  authorizeRoles(...EMPLOYER_ACCESS_ROLES),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const companyId = req.user?.companyId;
      if (!companyId || !mongoose.Types.ObjectId.isValid(String(req.params.id))) {
        res.status(404).json({ success: false, message: 'Executive hiring mandate not found.' });
        return;
      }

      const mandate = await ExecutiveHiringRequestModel.findOne({
        _id: req.params.id,
        companyId,
      })
        .select('-internalAdminNotes')
        .lean();

      if (!mandate) {
        res.status(404).json({ success: false, message: 'Executive hiring mandate not found.' });
        return;
      }

      const [candidates, invoice] = await Promise.all([
        ExecutiveHiringCandidateModel.find({
          requestId: mandate._id,
          deliveryStatus: 'delivered',
        })
          .sort({ deliveredAt: -1, createdAt: -1 })
          .lean(),
        mandate.invoiceId
          ? EmployerInvoiceModel.findById(mandate.invoiceId)
              .select('invoiceNumber lines subtotalINR gstINR totalINR paidINR status dueDate createdAt')
              .lean()
          : Promise.resolve(null),
      ]);

      res.json({
        success: true,
        message: 'Executive hiring mandate details fetched',
        data: {
          ...mandate,
          candidates: candidates.map((c) => sanitizeCandidateForEmployer(c as unknown as Record<string, unknown>)),
          invoice,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.post(
  '/requests/:id/candidates/:candId/feedback',
  authenticate,
  authorizeRoles(...EMPLOYER_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const companyId = req.user?.companyId;
      if (
        !companyId ||
        !mongoose.Types.ObjectId.isValid(String(req.params.id)) ||
        !mongoose.Types.ObjectId.isValid(String(req.params.candId))
      ) {
        res.status(404).json({ success: false, message: 'Candidate profile not found.' });
        return;
      }

      const parsed = employerFeedbackSchema.parse(req.body);
      const mandate = await ExecutiveHiringRequestModel.findOne({
        _id: req.params.id,
        companyId,
      });
      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const candidate = await ExecutiveHiringCandidateModel.findOne({
        _id: req.params.candId,
        requestId: mandate._id,
        deliveryStatus: 'delivered',
      });
      if (!candidate) {
        res.status(404).json({ success: false, message: 'Delivered candidate not found.' });
        return;
      }

      candidate.employerStatus = parsed.employerStatus;
      if (parsed.employerFeedback !== undefined) {
        candidate.employerFeedback = parsed.employerFeedback;
      }
      if (parsed.preferredInterviewDate !== undefined) {
        candidate.preferredInterviewDate = parsed.preferredInterviewDate;
      }
      if (parsed.finalAnnualCTCINR !== undefined) {
        candidate.finalAnnualCTCINR = parsed.finalAnnualCTCINR;
      }
      candidate.feedbackUpdatedAt = new Date();
      await candidate.save();

      // Advance mandate lifecycle automatically when appropriate
      const prevStatus = mandate.status;
      if (parsed.employerStatus === 'interview_requested' && mandate.status === 'cvs_delivered') {
        mandate.status = 'interviewing';
        mandate.statusHistory.push({
          fromStatus: prevStatus,
          toStatus: 'interviewing',
          note: `Employer requested interview with ${candidate.fullName}.`,
          actorId: new mongoose.Types.ObjectId(req.user!.id),
          actorRole: req.user!.role,
          actorName: await getActorName(req.user!.id),
          changedAt: new Date(),
        });
        await mandate.save();
      } else if (parsed.employerStatus === 'hired') {
        mandate.status = 'hired';
        mandate.hiredCandidateId = candidate._id as mongoose.Types.ObjectId;
        if (parsed.finalAnnualCTCINR) {
          mandate.finalAnnualCTCINR = parsed.finalAnnualCTCINR;
        }
        mandate.statusHistory.push({
          fromStatus: prevStatus,
          toStatus: 'hired',
          note: `Employer confirmed hire for ${candidate.fullName}${
            parsed.finalAnnualCTCINR ? ` (Proposed CTC: ₹${parsed.finalAnnualCTCINR.toLocaleString('en-IN')})` : ''
          }.`,
          actorId: new mongoose.Types.ObjectId(req.user!.id),
          actorRole: req.user!.role,
          actorName: await getActorName(req.user!.id),
          changedAt: new Date(),
        });
        await mandate.save();
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'EXECUTIVE_CANDIDATE_FEEDBACK',
        targetType: 'ExecutiveHiringCandidate',
        targetId: candidate.id,
        requestId: req.requestId,
        afterSummary: { employerStatus: parsed.employerStatus, mandateId: mandate.id },
      });

      notifyAdmins(
        `Executive Feedback: ${mandate.referenceCode}`,
        `Employer marked a candidate as ${parsed.employerStatus.replace(/_/g, ' ')} for ${mandate.roleTitle}.`,
        '/executive-hiring',
        'EXECUTIVE_FEEDBACK_SUBMITTED'
      ).catch(() => {});

      res.json({
        success: true,
        message: 'Candidate feedback updated.',
        data: sanitizeCandidateForEmployer(candidate.toObject() as unknown as Record<string, unknown>),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ---------- ADMIN ENDPOINTS ----------

executiveHiringRouter.get(
  '/admin/requests',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req, res, next) => {
    try {
      const filter: Record<string, unknown> = {};
      if (typeof req.query.status === 'string' && req.query.status !== 'all') {
        filter.status = req.query.status;
      }
      if (req.query.confidential === 'true') {
        filter.isConfidential = true;
      }
      if (typeof req.query.search === 'string' && req.query.search.trim()) {
        const rx = new RegExp(req.query.search.trim(), 'i');
        filter.$or = [{ roleTitle: rx }, { referenceCode: rx }, { workLocation: rx }];
      }

      const items = await ExecutiveHiringRequestModel.find(filter)
        .populate('companyId', 'name email contactPhone')
        .populate('requestedByUserId', 'fullName email phone')
        .sort({ createdAt: -1 })
        .lean();

      const ids = items.map((i) => i._id);
      const invoiceIds = items.map((i) => i.invoiceId).filter(Boolean);

      const [candCounts, invoices] = await Promise.all([
        ids.length
          ? ExecutiveHiringCandidateModel.aggregate([
              { $match: { requestId: { $in: ids } } },
              {
                $group: {
                  _id: '$requestId',
                  totalCount: { $sum: 1 },
                  draftCount: {
                    $sum: { $cond: [{ $eq: ['$deliveryStatus', 'draft'] }, 1, 0] },
                  },
                  deliveredCount: {
                    $sum: { $cond: [{ $eq: ['$deliveryStatus', 'delivered'] }, 1, 0] },
                  },
                  shortlistedCount: {
                    $sum: { $cond: [{ $eq: ['$employerStatus', 'shortlisted'] }, 1, 0] },
                  },
                  hiredCount: {
                    $sum: { $cond: [{ $eq: ['$employerStatus', 'hired'] }, 1, 0] },
                  },
                },
              },
            ])
          : Promise.resolve([]),
        invoiceIds.length
          ? EmployerInvoiceModel.find({ _id: { $in: invoiceIds } })
              .select('invoiceNumber subtotalINR gstINR totalINR status dueDate')
              .lean()
          : Promise.resolve([]),
      ]);

      const countMap = new Map(candCounts.map((c) => [String(c._id), c]));
      const invoiceMap = new Map(invoices.map((inv) => [String(inv._id), inv]));

      const enriched = items.map((item) => {
        const stats = countMap.get(String(item._id));
        const invoice = item.invoiceId ? invoiceMap.get(String(item.invoiceId)) : null;
        return {
          ...item,
          totalCount: stats?.totalCount ?? 0,
          draftCount: stats?.draftCount ?? 0,
          deliveredCount: stats?.deliveredCount ?? 0,
          shortlistedCount: stats?.shortlistedCount ?? 0,
          hiredCount: stats?.hiredCount ?? 0,
          invoice,
        };
      });

      res.json({
        success: true,
        message: 'Admin executive hiring mandates fetched',
        data: enriched,
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.get(
  '/admin/requests/:id',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(String(req.params.id))) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const mandate = await ExecutiveHiringRequestModel.findById(req.params.id)
        .populate('companyId', 'name email contactPhone')
        .populate('requestedByUserId', 'fullName email phone')
        .lean();

      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const [candidates, invoice] = await Promise.all([
        ExecutiveHiringCandidateModel.find({ requestId: mandate._id })
          .sort({ createdAt: -1 })
          .lean(),
        mandate.invoiceId
          ? EmployerInvoiceModel.findById(mandate.invoiceId).lean()
          : Promise.resolve(null),
      ]);

      res.json({
        success: true,
        message: 'Mandate detail fetched',
        data: { ...mandate, candidates, invoice },
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.patch(
  '/admin/requests/:id',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = adminUpdateRequestSchema.parse(req.body);
      const mandate = await ExecutiveHiringRequestModel.findById(req.params.id);
      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const prevStatus = mandate.status;
      const prevQuote = mandate.agreedFeePercent;
      const prevQuoteStatus = mandate.quoteStatus;

      if (parsed.internalAdminNotes !== undefined) {
        mandate.internalAdminNotes = parsed.internalAdminNotes;
      }
      if (parsed.agreedFeePercent !== undefined) {
        mandate.agreedFeePercent = parsed.agreedFeePercent;
      }
      if (parsed.gstPercent !== undefined) {
        mandate.gstPercent = parsed.gstPercent;
      }
      if (parsed.quoteStatus !== undefined) {
        mandate.quoteStatus = parsed.quoteStatus;
      }
      if (parsed.quoteNotes !== undefined) {
        mandate.quoteNotes = parsed.quoteNotes;
      }
      if (parsed.status && parsed.status !== prevStatus) {
        mandate.status = parsed.status;
        mandate.statusHistory.push({
          fromStatus: prevStatus,
          toStatus: parsed.status,
          note: parsed.statusNote || `Status updated to ${parsed.status.replace(/_/g, ' ')}.`,
          actorId: new mongoose.Types.ObjectId(req.user!.id),
          actorRole: req.user!.role,
          actorName: await getActorName(req.user!.id),
          changedAt: new Date(),
        });
      }

      await mandate.save();

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'EXECUTIVE_MANDATE_UPDATED',
        targetType: 'ExecutiveHiringRequest',
        targetId: mandate.id,
        requestId: req.requestId,
        afterSummary: {
          status: mandate.status,
          agreedFeePercent: mandate.agreedFeePercent,
          quoteStatus: mandate.quoteStatus,
        },
      });

      const quoteChanged =
        parsed.agreedFeePercent !== prevQuote ||
        (parsed.quoteStatus && parsed.quoteStatus !== prevQuoteStatus);
      if (parsed.status !== prevStatus || quoteChanged) {
        dispatchNotification({
          userId: mandate.requestedByUserId.toString(),
          eventKey: 'EXECUTIVE_MANDATE_UPDATED',
          title: `Update on ${mandate.referenceCode} (${mandate.roleTitle})`,
          message: quoteChanged
            ? `Fee quote updated: ${mandate.agreedFeePercent ?? 10}% of Annual CTC + ${mandate.gstPercent}% GST.`
            : `Mandate status updated to ${mandate.status.replace(/_/g, ' ')}.`,
          type: 'system',
          link: '/employer/executive-hiring',
          isTransactional: true,
        }).catch(() => {});
      }

      res.json({ success: true, message: 'Mandate updated.', data: mandate });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.post(
  '/admin/requests/:id/candidates',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = adminCreateCandidateSchema.parse(req.body);
      const mandate = await ExecutiveHiringRequestModel.findById(req.params.id);
      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const existingCount = await ExecutiveHiringCandidateModel.countDocuments({
        requestId: mandate._id,
      });

      let sourceLeadId: mongoose.Types.ObjectId | undefined;
      if (parsed.sourceLeadId && mongoose.Types.ObjectId.isValid(parsed.sourceLeadId)) {
        const exists = await CandidateLeadModel.exists({ _id: parsed.sourceLeadId });
        if (exists) sourceLeadId = new mongoose.Types.ObjectId(parsed.sourceLeadId);
      }

      const candidate = await ExecutiveHiringCandidateModel.create({
        requestId: mandate._id,
        companyId: mandate.companyId,
        sourceLeadId,
        fullName: parsed.fullName,
        anonymizedLabel: parsed.anonymizedLabel?.trim() || `Executive Profile #${existingCount + 1}`,
        email: parsed.email || undefined,
        phone: parsed.phone || undefined,
        currentTitle: parsed.currentTitle,
        currentCompany: parsed.currentCompany || undefined,
        location: parsed.location || undefined,
        totalExpYears: parsed.totalExpYears,
        currentCTCINR: parsed.currentCTCINR,
        expectedCTCINR: parsed.expectedCTCINR,
        noticePeriod: parsed.noticePeriod || undefined,
        qualification: parsed.qualification || undefined,
        keyAchievements: parsed.keyAchievements,
        adminSummary: parsed.adminSummary || undefined,
        cvDocument: parsed.cvDocument,
        maskContactDetails: parsed.maskContactDetails,
        deliveryStatus: parsed.deliveryStatus,
        deliveredAt: parsed.deliveryStatus === 'delivered' ? new Date() : undefined,
        curatedByUserId: new mongoose.Types.ObjectId(req.user!.id),
      });

      if (parsed.deliveryStatus === 'delivered') {
        if (['submitted', 'under_review', 'searching'].includes(mandate.status)) {
          const prevStatus = mandate.status;
          mandate.status = 'cvs_delivered';
          mandate.statusHistory.push({
            fromStatus: prevStatus,
            toStatus: 'cvs_delivered',
            note: `Curated CV delivered: ${candidate.anonymizedLabel}.`,
            actorId: new mongoose.Types.ObjectId(req.user!.id),
            actorRole: req.user!.role,
            actorName: await getActorName(req.user!.id),
            changedAt: new Date(),
          });
          await mandate.save();
        }
        dispatchNotification({
          userId: mandate.requestedByUserId.toString(),
          eventKey: 'EXECUTIVE_CV_DELIVERED',
          title: `New Executive CV Delivered (${mandate.referenceCode})`,
          message: `A curated leadership profile is ready for your review under ${mandate.roleTitle}.`,
          type: 'system',
          link: '/employer/executive-hiring',
          isTransactional: true,
        }).catch(() => {});
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'EXECUTIVE_CV_ADDED',
        targetType: 'ExecutiveHiringCandidate',
        targetId: candidate.id,
        requestId: req.requestId,
        afterSummary: { mandateId: mandate.id, deliveryStatus: parsed.deliveryStatus },
      });

      res.status(201).json({
        success: true,
        message:
          parsed.deliveryStatus === 'delivered'
            ? 'Executive CV added and delivered to employer.'
            : 'Executive CV saved as draft.',
        data: candidate,
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.patch(
  '/admin/requests/:id/candidates/:candId',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = adminUpdateCandidateSchema.parse(req.body);
      const mandate = await ExecutiveHiringRequestModel.findById(req.params.id);
      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const candidate = await ExecutiveHiringCandidateModel.findOne({
        _id: req.params.candId,
        requestId: mandate._id,
      });
      if (!candidate) {
        res.status(404).json({ success: false, message: 'Candidate not found.' });
        return;
      }

      const prevDelivery = candidate.deliveryStatus;
      Object.assign(candidate, {
        ...parsed,
        email: parsed.email === '' ? undefined : parsed.email ?? candidate.email,
      });

      if (parsed.deliveryStatus === 'delivered' && prevDelivery !== 'delivered') {
        candidate.deliveredAt = new Date();
        if (['submitted', 'under_review', 'searching'].includes(mandate.status)) {
          const prevStatus = mandate.status;
          mandate.status = 'cvs_delivered';
          mandate.statusHistory.push({
            fromStatus: prevStatus,
            toStatus: 'cvs_delivered',
            note: `Curated CV delivered: ${candidate.anonymizedLabel}.`,
            actorId: new mongoose.Types.ObjectId(req.user!.id),
            actorRole: req.user!.role,
            actorName: await getActorName(req.user!.id),
            changedAt: new Date(),
          });
          await mandate.save();
        }
        dispatchNotification({
          userId: mandate.requestedByUserId.toString(),
          eventKey: 'EXECUTIVE_CV_DELIVERED',
          title: `New Executive CV Delivered (${mandate.referenceCode})`,
          message: `A curated leadership profile is ready for your review under ${mandate.roleTitle}.`,
          type: 'system',
          link: '/employer/executive-hiring',
          isTransactional: true,
        }).catch(() => {});
      }

      if (parsed.employerStatus === 'hired') {
        mandate.status = 'hired';
        mandate.hiredCandidateId = candidate._id as mongoose.Types.ObjectId;
        if (parsed.finalAnnualCTCINR) mandate.finalAnnualCTCINR = parsed.finalAnnualCTCINR;
        await mandate.save();
      }

      await candidate.save();
      res.json({ success: true, message: 'Executive candidate updated.', data: candidate });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.post(
  '/admin/requests/:id/candidates/deliver',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const mandate = await ExecutiveHiringRequestModel.findById(req.params.id);
      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }

      const candidateIds: string[] = Array.isArray(req.body?.candidateIds)
        ? req.body.candidateIds.filter((id: unknown) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id))
        : [];

      const filter: Record<string, unknown> = {
        requestId: mandate._id,
        deliveryStatus: 'draft',
      };
      if (candidateIds.length > 0) filter._id = { $in: candidateIds };

      const result = await ExecutiveHiringCandidateModel.updateMany(filter, {
        $set: { deliveryStatus: 'delivered', deliveredAt: new Date() },
      });

      if (result.modifiedCount > 0) {
        if (['submitted', 'under_review', 'searching'].includes(mandate.status)) {
          const prevStatus = mandate.status;
          mandate.status = 'cvs_delivered';
          mandate.statusHistory.push({
            fromStatus: prevStatus,
            toStatus: 'cvs_delivered',
            note: `${result.modifiedCount} curated CV(s) delivered to employer.`,
            actorId: new mongoose.Types.ObjectId(req.user!.id),
            actorRole: req.user!.role,
            actorName: await getActorName(req.user!.id),
            changedAt: new Date(),
          });
          await mandate.save();
        }

        dispatchNotification({
          userId: mandate.requestedByUserId.toString(),
          eventKey: 'EXECUTIVE_CV_DELIVERED',
          title: `${result.modifiedCount} Executive CV(s) Delivered (${mandate.referenceCode})`,
          message: `Curated profiles for ${mandate.roleTitle} are now ready for review.`,
          type: 'system',
          link: '/employer/executive-hiring',
          isTransactional: true,
        }).catch(() => {});
      }

      res.json({
        success: true,
        message:
          result.modifiedCount > 0
            ? `${result.modifiedCount} CV(s) delivered to employer.`
            : 'No draft CVs to deliver.',
        data: { deliveredCount: result.modifiedCount },
      });
    } catch (err) {
      next(err);
    }
  }
);

executiveHiringRouter.post(
  '/admin/requests/:id/generate-invoice',
  authenticate,
  authorizeRoles(...ADMIN_ACCESS_ROLES),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = generateInvoiceSchema.parse(req.body);
      const mandate = await ExecutiveHiringRequestModel.findById(req.params.id);
      if (!mandate) {
        res.status(404).json({ success: false, message: 'Mandate not found.' });
        return;
      }
      if (mandate.invoiceId) {
        res.status(409).json({
          success: false,
          message: 'An invoice has already been generated for this mandate.',
        });
        return;
      }

      const candidate = await ExecutiveHiringCandidateModel.findOne({
        _id: parsed.candidateId,
        requestId: mandate._id,
      });
      if (!candidate) {
        res.status(404).json({ success: false, message: 'Candidate not found in this mandate.' });
        return;
      }

      const feePercent = parsed.agreedFeePercent ?? mandate.agreedFeePercent ?? 10;
      const gstPercent = parsed.gstPercent ?? mandate.gstPercent ?? 18;
      const subtotalINR = Math.round((parsed.finalAnnualCTCINR * feePercent) / 100);
      const gstINR = Math.round((subtotalINR * gstPercent) / 100);
      const totalINR = subtotalINR + gstINR;

      const invoiceNumber = `INV-EXEC-${Date.now()}-${crypto.randomInt(100, 999)}`;
      const dueDate = new Date(Date.now() + parsed.dueDateDays * 86400000);

      const invoice = await EmployerInvoiceModel.create({
        invoiceNumber,
        companyId: mandate.companyId,
        billingType: 'placement_fee',
        lines: [
          {
            description: `Executive Hiring (${mandate.referenceCode}) — ${mandate.roleTitle} | ${candidate.fullName} | ${feePercent}% of ₹${parsed.finalAnnualCTCINR.toLocaleString('en-IN')} Annual CTC`,
            quantity: 1,
            unitPriceINR: subtotalINR,
            amountINR: subtotalINR,
          },
        ],
        subtotalINR,
        gstINR,
        totalINR,
        paidINR: 0,
        status: 'Issued',
        paymentReferences: [],
        reconciliationStatus: 'unreconciled',
        approvedTriggerBy: new mongoose.Types.ObjectId(req.user!.id),
        dueDate,
      });

      const prevStatus = mandate.status;
      candidate.employerStatus = 'hired';
      candidate.finalAnnualCTCINR = parsed.finalAnnualCTCINR;
      await candidate.save();

      mandate.status = 'hired';
      mandate.agreedFeePercent = feePercent;
      mandate.gstPercent = gstPercent;
      mandate.quoteStatus = 'accepted';
      mandate.hiredCandidateId = candidate._id as mongoose.Types.ObjectId;
      mandate.finalAnnualCTCINR = parsed.finalAnnualCTCINR;
      mandate.invoiceId = invoice._id as mongoose.Types.ObjectId;
      mandate.statusHistory.push({
        fromStatus: prevStatus,
        toStatus: 'hired',
        note: `Placement invoice ${invoiceNumber} issued (₹${totalINR.toLocaleString('en-IN')} incl. ${gstPercent}% GST).`,
        actorId: new mongoose.Types.ObjectId(req.user!.id),
        actorRole: req.user!.role,
        actorName: await getActorName(req.user!.id),
        changedAt: new Date(),
      });
      await mandate.save();

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'EXECUTIVE_INVOICE_ISSUED',
        targetType: 'EmployerInvoice',
        targetId: invoice.id,
        requestId: req.requestId,
        afterSummary: {
          mandateCode: mandate.referenceCode,
          feePercent,
          finalAnnualCTCINR: parsed.finalAnnualCTCINR,
          subtotalINR,
          gstINR,
          totalINR,
        },
      });

      dispatchNotification({
        userId: mandate.requestedByUserId.toString(),
        eventKey: 'EXECUTIVE_INVOICE_ISSUED',
        title: `Invoice Issued: ${invoiceNumber}`,
        message: `Placement fee invoice for ${mandate.roleTitle} (${mandate.referenceCode}) is ready — ₹${totalINR.toLocaleString('en-IN')} incl. GST.`,
        type: 'system',
        link: '/employer/executive-hiring',
        isTransactional: true,
      }).catch(() => {});

      res.status(201).json({
        success: true,
        message: `Invoice ${invoiceNumber} issued successfully.`,
        data: { invoice, mandate },
      });
    } catch (err) {
      next(err);
    }
  }
);
