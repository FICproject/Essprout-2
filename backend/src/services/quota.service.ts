import mongoose from 'mongoose';
import { Subscription, SubscriptionPlan } from '../database/models/Subscription.js';
import { JobModel, type IJob } from '../database/models/Job.js';

export function roundINR(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface EmployerQuotaSummary {
  hasActivePlan: boolean;
  hasJobPostingPlan: boolean;
  hasCandidateAccessPlan: boolean;
  totalQuota: number;
  usedQuota: number;
  remainingQuota: number;
  candidateAccessTotal: number;
  candidateAccessUsed: number;
  candidateAccessRemaining: number;
  activeSubscriptions: Array<{
    _id: string;
    planId?: string;
    planCode: string;
    planName?: string;
    category: string;
    paymentStatus: string;
    startsAt: Date;
    endsAt: Date;
    jobTotal: number;
    jobUsed: number;
    jobRemaining: number;
    candidateViewTotal: number;
    candidateViewUsed: number;
    jobIds: string[];
    paymentId?: string;
    unitJobAmountINR: number;
  }>;
  jobIds: string[];
}

const JOB_POSTING_CATEGORIES = new Set(['job_posting', 'combo']);
const CANDIDATE_ACCESS_CATEGORIES = new Set(['candidate_access', 'combo']);

export function parseJobCreditsFromPlanName(name: string | undefined, category: string): number {
  if (!name || !JOB_POSTING_CATEGORIES.has(category)) return 0;
  const match = name.match(/\b(\d+)\s+job\s+postings?\b/i);
  if (match) {
    const val = Number(match[1]);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }
  return 0;
}

export async function reconcileSubscriptionsCredits(subs: any[], companyId?: string | mongoose.Types.ObjectId) {
  if (!subs.length) return subs;

  const planIds = Array.from(
    new Set(subs.map((s) => (s.planId ? String(s.planId) : '')).filter(Boolean))
  );
  const planCodes = Array.from(
    new Set(subs.map((s) => (s.planCode ? String(s.planCode) : '')).filter(Boolean))
  );

  const plans =
    planIds.length || planCodes.length
      ? await SubscriptionPlan.find({
          $or: [
            ...(planIds.length ? [{ _id: { $in: planIds } }] : []),
            ...(planCodes.length ? [{ code: { $in: planCodes } }] : []),
          ],
        }).lean()
      : [];

  const planById = new Map<string, any>();
  const planByCode = new Map<string, any>();
  for (const p of plans) {
    planById.set(String(p._id), p);
    if (p.code) planByCode.set(String(p.code).toLowerCase(), p);
  }

  // Load non-draft, non-deleted jobs for this company if available to compute live usage accurately
  const companyJobs = companyId
    ? await JobModel.find({
        companyId,
        isDeleted: false,
        status: { $ne: 'draft' },
      })
        .select('_id subscriptionId createdAt publishedAt')
        .lean()
    : [];

  const now = new Date();
  const activeJobSubs = subs.filter((s) => {
    const cat = String(s.planSnapshot?.category ?? planById.get(String(s.planId))?.category ?? planByCode.get(String(s.planCode).toLowerCase())?.category ?? 'job_posting');
    return (
      s.status === 'active' &&
      s.paymentStatus === 'paid' &&
      (!s.endsAt || new Date(s.endsAt) >= now) &&
      JOB_POSTING_CATEGORIES.has(cat)
    );
  });

  const reconciled = [];
  for (const s of subs) {
    const matchedPlan =
      (s.planId ? planById.get(String(s.planId)) : undefined) ||
      (s.planCode ? planByCode.get(String(s.planCode).toLowerCase()) : undefined);
    const category = String(s.planSnapshot?.category ?? matchedPlan?.category ?? 'job_posting');
    const isJobPlan = JOB_POSTING_CATEGORIES.has(category);
    const planName = String(s.planSnapshot?.name ?? matchedPlan?.name ?? s.planCode ?? '');

    const snapshotCredits = s.planSnapshot?.credits || {};
    const planCredits = matchedPlan?.credits || {};
    const existingCredits = s.credits || {};

    let jobTotal = Number(existingCredits.jobTotal ?? 0);
    if (isJobPlan && jobTotal <= 0) {
      jobTotal =
        Number(snapshotCredits.jobCredits ?? 0) ||
        Number(planCredits.jobCredits ?? 0) ||
        parseJobCreditsFromPlanName(planName, category);
    }

    const candidateViewTotal =
      Number(existingCredits.candidateViewTotal ?? 0) ||
      Number(snapshotCredits.candidateViews ?? 0) ||
      Number(planCredits.candidateViews ?? 0);
    const hotJobTotal =
      Number(existingCredits.hotJobTotal ?? 0) ||
      Number(snapshotCredits.hotJobCredits ?? 0) ||
      Number(planCredits.hotJobCredits ?? 0);
    const leadTotal =
      Number(existingCredits.leadTotal ?? 0) ||
      Number(snapshotCredits.leadCredits ?? 0) ||
      Number(planCredits.leadCredits ?? 0);

    const existingJobIds = Array.isArray(s.jobIds) ? s.jobIds.map((id: any) => String(id)) : [];
    const jobIdSet = new Set<string>(existingJobIds);
    let jobUsed = Number(existingCredits.jobUsed ?? 0);

    if (isJobPlan && companyJobs.length > 0) {
      const subIdStr = String(s._id);
      const startMs = s.startsAt ? new Date(s.startsAt).getTime() : 0;
      const endMs = s.endsAt ? new Date(s.endsAt).getTime() : Number.MAX_SAFE_INTEGER;
      const isSingleActiveJobSub = activeJobSubs.length === 1 && String(activeJobSubs[0]._id) === subIdStr;

      for (const j of companyJobs) {
        const jId = String(j._id);
        if (j.subscriptionId && String(j.subscriptionId) === subIdStr) {
          jobIdSet.add(jId);
        } else if (!j.subscriptionId && isSingleActiveJobSub) {
          const jTime = new Date(j.publishedAt || j.createdAt || now).getTime();
          if (jTime >= startMs - 60000 && jTime <= endMs) {
            jobIdSet.add(jId);
          }
        }
      }
      jobUsed = Math.max(jobUsed, jobIdSet.size);
    }

    const updatedCredits = {
      jobTotal,
      jobUsed,
      candidateViewTotal,
      candidateViewUsed: Number(existingCredits.candidateViewUsed ?? 0),
      hotJobTotal,
      hotJobUsed: Number(existingCredits.hotJobUsed ?? 0),
      leadTotal,
      leadUsed: Number(existingCredits.leadUsed ?? 0),
    };

    const needsPersist =
      updatedCredits.jobTotal !== Number(existingCredits.jobTotal ?? 0) ||
      updatedCredits.jobUsed !== Number(existingCredits.jobUsed ?? 0) ||
      updatedCredits.candidateViewTotal !== Number(existingCredits.candidateViewTotal ?? 0) ||
      updatedCredits.hotJobTotal !== Number(existingCredits.hotJobTotal ?? 0) ||
      updatedCredits.leadTotal !== Number(existingCredits.leadTotal ?? 0);

    if (needsPersist && s._id) {
      await Subscription.updateOne(
        { _id: s._id },
        {
          $set: {
            credits: updatedCredits,
            ...(jobIdSet.size > existingJobIds.length
              ? { jobIds: Array.from(jobIdSet).map((id) => new mongoose.Types.ObjectId(id)) }
              : {}),
          },
        }
      ).catch(() => {});
    }

    reconciled.push({
      ...s,
      credits: updatedCredits,
      jobIds: Array.from(jobIdSet),
      planSnapshot: {
        ...(s.planSnapshot || {}),
        name: s.planSnapshot?.name || matchedPlan?.name || s.planCode,
        category,
      },
    });
  }

  return reconciled;
}

export async function getEmployerQuotaSummary(
  companyId: string | mongoose.Types.ObjectId
): Promise<EmployerQuotaSummary> {
  const now = new Date();
  const rawSubs = await Subscription.find({
    companyId,
    status: 'active',
    paymentStatus: 'paid',
    endsAt: { $gte: now },
  })
    .sort({ endsAt: 1, createdAt: 1 })
    .lean();

  const subs = await reconcileSubscriptionsCredits(rawSubs, companyId);

  let totalQuota = 0;
  let usedQuota = 0;
  let candidateAccessTotal = 0;
  let candidateAccessUsed = 0;
  let hasJobPostingPlan = false;
  let hasCandidateAccessPlan = false;
  const allJobIds: string[] = [];

  const activeSubscriptions = subs.map((s) => {
    const category = String(s.planSnapshot?.category ?? 'job_posting');
    const isJobPlan = JOB_POSTING_CATEGORIES.has(category);
    const isCandidatePlan = CANDIDATE_ACCESS_CATEGORIES.has(category);

    const jobTotal = isJobPlan ? Number(s.credits?.jobTotal ?? 0) : 0;
    const jobUsed = isJobPlan ? Number(s.credits?.jobUsed ?? 0) : 0;
    const jobRemaining = Math.max(0, jobTotal - jobUsed);
    const candidateViewTotal = Number(s.credits?.candidateViewTotal ?? 0);
    const candidateViewUsed = Number(s.credits?.candidateViewUsed ?? 0);
    const jobIds = Array.isArray(s.jobIds) ? s.jobIds.map((id: any) => id.toString()) : [];

    if (isJobPlan && jobTotal > 0) hasJobPostingPlan = true;
    if (isCandidatePlan && (candidateViewTotal > 0 || Number(s.credits?.leadTotal ?? 0) > 0)) {
      hasCandidateAccessPlan = true;
    }

    totalQuota += jobTotal;
    usedQuota += jobUsed;
    candidateAccessTotal += candidateViewTotal;
    candidateAccessUsed += candidateViewUsed;
    allJobIds.push(...jobIds);

    const planTotalPrice = Number(s.planSnapshot?.totalPriceINR ?? 0);
    const unitJobAmountINR = jobTotal > 0 ? roundINR(planTotalPrice / jobTotal) : 0;

    return {
      _id: s._id.toString(),
      planId: s.planId?.toString(),
      planCode: s.planCode,
      planName: s.planSnapshot?.name ?? s.planCode,
      category,
      paymentStatus: s.paymentStatus,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      jobTotal,
      jobUsed,
      jobRemaining,
      candidateViewTotal,
      candidateViewUsed,
      jobIds,
      paymentId: s.paymentId?.toString(),
      unitJobAmountINR,
    };
  });

  return {
    hasActivePlan: activeSubscriptions.length > 0,
    hasJobPostingPlan,
    hasCandidateAccessPlan,
    totalQuota,
    usedQuota,
    remainingQuota: Math.max(0, totalQuota - usedQuota),
    candidateAccessTotal,
    candidateAccessUsed,
    candidateAccessRemaining: Math.max(0, candidateAccessTotal - candidateAccessUsed),
    activeSubscriptions,
    jobIds: Array.from(new Set(allJobIds)),
  };
}

/**
 * Atomically reserves one job posting credit from the employer's earliest-expiring
 * active paid Job Posting or Combined subscription that still has remaining quota.
 * Candidate Access Only plans are explicitly excluded.
 */
export async function consumeJobQuotaAtomically(
  companyId: string | mongoose.Types.ObjectId,
  jobId: mongoose.Types.ObjectId
) {
  // Reconcile legacy subscriptions and unlinked non-draft jobs first so quota is strictly enforced
  const now = new Date();
  const rawSubs = await Subscription.find({
    companyId,
    status: 'active',
    paymentStatus: 'paid',
    endsAt: { $gte: now },
  }).lean();
  if (rawSubs.length > 0) {
    await reconcileSubscriptionsCredits(rawSubs, companyId);
  }

  const sub = await Subscription.findOneAndUpdate(
    {
      companyId,
      status: 'active',
      paymentStatus: 'paid',
      endsAt: { $gte: now },
      $or: [
        { 'planSnapshot.category': { $in: ['job_posting', 'combo'] } },
        { 'planSnapshot.category': { $exists: false } },
      ],
      $expr: { $lt: ['$credits.jobUsed', '$credits.jobTotal'] },
    },
    {
      $inc: { 'credits.jobUsed': 1 },
      $addToSet: { jobIds: jobId },
    },
    {
      new: true,
      sort: { endsAt: 1, createdAt: 1 },
    }
  );
  return sub;
}

/**
 * Releases a reserved job posting credit if job creation fails after reservation.
 */
export async function releaseJobQuotaAtomically(
  subscriptionId: string | mongoose.Types.ObjectId,
  jobId: mongoose.Types.ObjectId
) {
  await Subscription.findOneAndUpdate(
    {
      _id: subscriptionId,
      jobIds: jobId,
      'credits.jobUsed': { $gt: 0 },
    },
    {
      $inc: { 'credits.jobUsed': -1 },
      $pull: { jobIds: jobId },
    }
  );
}

export interface ProratedHotJobQuote {
  normalJobFullPriceINR: number;
  hotJobFullPriceINR: number;
  totalValidityDays: number;
  remainingValidityDays: number;
  unusedNormalValueINR: number;
  remainingHotValueINR: number;
  upgradeAmountINR: number;
  activatedAt: Date;
  expiresAt: Date;
  calculatedAt: Date;
}

/**
 * Calculates the prorated Hot Job upgrade amount based on actual server timestamps:
 * Upgrade Amount = (Hot Job Full Price - Normal Job Full Price) * (Remaining Validity Days / Total Job Validity Days)
 */
export function calculateProratedHotJobUpgrade(params: {
  job: Pick<IJob, 'jobActivatedAt' | 'publishedAt' | 'createdAt' | 'jobExpiresAt'>;
  normalJobFullPriceINR: number;
  hotJobFullPriceINR: number;
  defaultValidityDays?: number;
  now?: Date;
}): { error?: string; quote?: ProratedHotJobQuote } {
  const now = params.now ?? new Date();
  const defaultDays = Math.max(1, Number(params.defaultValidityDays ?? 30));

  const activatedAt = params.job.jobActivatedAt || params.job.publishedAt || params.job.createdAt;
  const expiresAt =
    params.job.jobExpiresAt || new Date(activatedAt.getTime() + defaultDays * 86400000);

  if (expiresAt.getTime() <= now.getTime()) {
    return {
      error: 'This job has expired and cannot be upgraded. Please purchase a new eligible job posting.',
    };
  }

  const totalMs = Math.max(1, expiresAt.getTime() - activatedAt.getTime());
  const remainingMs = Math.min(totalMs, Math.max(0, expiresAt.getTime() - now.getTime()));

  const totalValidityDays = Math.max(1, Math.round(totalMs / 86400000));
  const remainingValidityDays = Math.min(totalValidityDays, Math.max(0, remainingMs / 86400000));
  const ratio = remainingMs / totalMs;

  const normalJobFullPriceINR = roundINR(Math.max(0, params.normalJobFullPriceINR));
  const hotJobFullPriceINR = roundINR(Math.max(0, params.hotJobFullPriceINR));

  if (hotJobFullPriceINR <= normalJobFullPriceINR) {
    return {
      error: 'Hot Job full price must be greater than the Normal Job price.',
    };
  }

  const unusedNormalValueINR = roundINR(normalJobFullPriceINR * ratio);
  const remainingHotValueINR = roundINR(hotJobFullPriceINR * ratio);
  const upgradeAmountINR = roundINR((hotJobFullPriceINR - normalJobFullPriceINR) * ratio);

  return {
    quote: {
      normalJobFullPriceINR,
      hotJobFullPriceINR,
      totalValidityDays,
      remainingValidityDays: roundINR(remainingValidityDays),
      unusedNormalValueINR,
      remainingHotValueINR,
      upgradeAmountINR,
      activatedAt,
      expiresAt,
      calculatedAt: now,
    },
  };
}
