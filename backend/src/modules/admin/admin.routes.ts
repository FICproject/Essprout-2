import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { INTERNAL_ROLES, PERMISSIONS, isInternalRole } from '@essprout/permissions';
import { indianPhoneSchema } from '@essprout/schemas';
import { normalizeIndianPhone } from '@essprout/utils';
import type { UserRole } from '@essprout/types';
import { UserModel } from '../../database/models/User.js';
import { RoleModel, SessionModel, UserRoleModel } from '../../database/models/Identity.js';
import { CompanyModel } from '../../database/models/Company.js';
import { CompanyBranchModel } from '../../database/models/CompanyBranch.js';
import { CandidateProfile } from '../../database/models/CandidateProfile.js';
import { DuplicateFlagModel } from '../../database/models/DuplicateFlag.js';
import { JobModel } from '../../database/models/Job.js';
import { HotJobPackageModel } from '../../database/models/HotJobPackage.js';
import { CandidateLeadModel } from '../../database/models/CandidateLead.js';
import { ApplicationModel } from '../../database/models/Application.js';
import { Payment } from '../../database/models/Payment.js';
import { Subscription, SubscriptionPlan } from '../../database/models/Subscription.js';
import {
  CandidateSubmission,
  CounsellingSession,
  ManagedRequirement,
  ScreeningReview,
} from '../../database/models/ManagedRecruitment.js';
import { Employee, HrmsTask } from '../../database/models/Hrms.js';
import { PlacementModel } from '../../database/models/OfferPlacement.js';
import { EmployerInvoiceModel } from '../../database/models/Finance.js';
import { RecruitmentRequestModel } from '../../database/models/RecruitmentRequest.js';
import { AuditLog } from '../../database/models/AuditLog.js';
import {
  authenticate,
  requirePermission,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.js';
import type { RequestWithId } from '../../middleware/requestId.middleware.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { pricingRouter } from './pricing.routes.js';
import { createSignedObjectUrl } from '../../services/storage.service.js';
import {
  isRazorpayConfigured,
  isRazorpayWebhookSecretConfigured,
} from '../../services/razorpay.service.js';
import {
  fulfillPaidOrder,
  syncPaymentWithRazorpay,
} from '../payments/payments.routes.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requirePermission(PERMISSIONS.MANAGE_PLATFORM));
adminRouter.use('/pricing', pricingRouter);

adminRouter.get('/overview', async (req, res, next) => {
  try {
    const { startDate, endDate, location, branchId, team, clientId } = req.query;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const dateRange: Record<string, Date> = {};
    if (startDate) dateRange.$gte = new Date(String(startDate));
    if (endDate) dateRange.$lte = new Date(String(endDate));
    const hasDateFilter = Object.keys(dateRange).length > 0;

    const companyFilter: Record<string, unknown> = { isDeleted: false };
    const jobFilter: Record<string, unknown> = { isDeleted: false };
    const appFilter: Record<string, unknown> = {};
    const subFilter: Record<string, unknown> = { status: 'active' };
    const submissionFilter: Record<string, unknown> = {};
    const vacancyFilter: Record<string, unknown> = { status: 'open' };
    const empFilter: Record<string, unknown> = { status: 'active' };

    if (hasDateFilter) {
      companyFilter.createdAt = dateRange;
      jobFilter.createdAt = dateRange;
      appFilter.createdAt = dateRange;
      submissionFilter.createdAt = dateRange;
    }
    if (location) {
      const rx = { $regex: String(location), $options: 'i' };
      companyFilter.location = rx;
      jobFilter.location = rx;
      vacancyFilter.location = rx;
    }
    if (clientId) {
      submissionFilter.clientId = String(clientId);
      vacancyFilter.clientId = String(clientId);
    }
    if (branchId) {
      empFilter.branchId = String(branchId);
    }
    if (team) {
      empFilter.team = String(team);
      vacancyFilter.assignedTeam = String(team);
    }

    const scopedEmployees =
      branchId || team ? await Employee.find(empFilter).select('userId').lean() : null;
    const scopedUserIds = scopedEmployees?.map((e) => e.userId);
    const taskFilter: Record<string, unknown> = { status: 'completed' };
    if (scopedUserIds) {
      taskFilter.assignedTo = { $in: scopedUserIds };
    }

    const [
      totalCompanies,
      activeCompanies,
      pendingCompanies,
      totalCandidates,
      totalHRs,
      totalJobs,
      publishedJobs,
      pendingJobApprovals,
      hotJobs,
      totalApplications,
      activeVacancies,
      pendingRecruitmentRequests,
      managedSubmissions,
      pipelineByStageAgg,
      placementsCount,
      counsellingSessions,
      screeningReviews,
      tasksCompleted,
      activeSubscriptions,
      monthlyPayments,
      yearlyPayments,
      totalPaidPayments,
      pendingPaymentsCount,
      pendingPaymentsAgg,
      employerPaidPaymentsAgg,
      invoicesAgg,
      recentEmployerRequests,
      recentCandidateRegistrations,
    ] = await Promise.all([
      CompanyModel.countDocuments(companyFilter),
      CompanyModel.countDocuments({ ...companyFilter, verificationStatus: 'approved' }),
      CompanyModel.countDocuments({ ...companyFilter, verificationStatus: 'pending' }),
      UserModel.countDocuments({
        role: 'candidate',
        isDeleted: false,
        ...(hasDateFilter ? { createdAt: dateRange } : {}),
      }),
      UserModel.countDocuments({ role: 'employer_hr', isDeleted: false }),
      JobModel.countDocuments(jobFilter),
      JobModel.countDocuments({ ...jobFilter, status: 'published' }),
      JobModel.countDocuments({ ...jobFilter, status: 'pending_approval' }),
      JobModel.countDocuments({ ...jobFilter, classification: 'hot', status: 'published' }),
      ApplicationModel.countDocuments(appFilter),
      ManagedRequirement.countDocuments(vacancyFilter),
      RecruitmentRequestModel.countDocuments({ status: { $in: ['submitted', 'review'] } }),
      CandidateSubmission.countDocuments(submissionFilter),
      CandidateSubmission.aggregate([
        { $group: { _id: '$stage', count: { $sum: 1 } } },
      ]),
      PlacementModel.countDocuments(hasDateFilter ? { createdAt: dateRange } : {}),
      CounsellingSession.countDocuments(hasDateFilter ? { createdAt: dateRange } : {}),
      ScreeningReview.countDocuments(hasDateFilter ? { createdAt: dateRange } : {}),
      HrmsTask.countDocuments(taskFilter),
      Subscription.countDocuments(subFilter),
      Payment.aggregate([
        { $match: { status: 'paid', createdAt: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$amountINR' } } },
      ]),
      Payment.aggregate([
        { $match: { status: 'paid', createdAt: { $gte: startOfYear } } },
        { $group: { _id: null, total: { $sum: '$amountINR' } } },
      ]),
      Payment.aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: null, total: { $sum: '$amountINR' } } },
      ]),
      Payment.countDocuments({ status: 'created' }),
      Payment.aggregate([
        { $match: { status: 'created' } },
        { $group: { _id: null, total: { $sum: '$amountINR' } } },
      ]),
      Payment.aggregate([
        {
          $match: {
            status: 'paid',
            $or: [
              { purpose: { $in: ['company_subscription', 'hot_job', 'featured_job'] } },
              { userRole: { $ne: 'candidate' } },
            ],
          },
        },
        { $group: { _id: null, total: { $sum: '$amountINR' } } },
      ]),
      EmployerInvoiceModel.aggregate([
        {
          $group: {
            _id: null,
            invoicedINR: { $sum: '$totalINR' },
            collectedINR: { $sum: '$paidINR' },
          },
        },
      ]),
      CompanyModel.find({ isDeleted: { $ne: true } })
        .select('name email verificationStatus createdAt ownerId')
        .populate('ownerId', 'fullName email')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      UserModel.find({ role: 'candidate', isDeleted: false })
        .select('fullName email phone isVerified createdAt')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
    ]);

    const pipelineByStage = pipelineByStageAgg.reduce<Record<string, number>>((acc, cur) => {
      if (cur._id) acc[String(cur._id)] = cur.count;
      return acc;
    }, {});

    const invoiceTotal = invoicesAgg[0]?.invoicedINR ?? 0;
    const invoiceCollected = invoicesAgg[0]?.collectedINR ?? 0;
    const employerPaymentsPaid = employerPaidPaymentsAgg[0]?.total ?? 0;
    const pendingOrdersTotal = pendingPaymentsAgg[0]?.total ?? 0;
    const invoicedINR = invoiceTotal > 0 ? invoiceTotal : employerPaymentsPaid;
    const collectedINR = invoiceCollected > 0 ? invoiceCollected : employerPaymentsPaid;

    res.json({
      success: true,
      message: 'Super Admin overview fetched',
      data: {
        totalCompanies,
        activeCompanies,
        pendingCompanies,
        totalCandidates,
        totalHRs,
        totalJobs,
        publishedJobs,
        pendingJobApprovals,
        hotJobs,
        totalApplications,
        activeVacancies,
        pendingRecruitmentRequests,
        pendingApprovals: pendingCompanies + pendingJobApprovals + pendingRecruitmentRequests,
        managedSubmissions,
        pipelineByStage,
        placementsCount,
        hrTeamPerformance: {
          counsellingSessions,
          screeningReviews,
          tasksCompleted,
          scopedEmployeesCount: scopedEmployees ? scopedEmployees.length : await Employee.countDocuments(empFilter),
        },
        activeSubscriptions,
        monthlyRevenueINR: monthlyPayments[0]?.total ?? 0,
        yearlyRevenueINR: yearlyPayments[0]?.total ?? 0,
        totalRevenueINR: totalPaidPayments[0]?.total ?? 0,
        invoicedINR,
        collectedINR,
        pendingPaymentsINR: Math.max(invoiceTotal - invoiceCollected, pendingOrdersTotal),
        pendingPaymentOrders: pendingPaymentsCount,
        recentEmployerRequests,
        recentCandidateRegistrations,
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/users', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { isDeleted: false };
    if (req.query.role) filter.role = String(req.query.role);
    if (req.query.isActive === 'true') filter.isActive = true;
    if (req.query.isActive === 'false') filter.isActive = false;
    if (req.query.q) {
      const rx = { $regex: String(req.query.q), $options: 'i' };
      filter.$or = [{ fullName: rx }, { email: rx }, { phone: rx }];
    }

    const users = await UserModel.find(filter)
      .select('-passwordHash -refreshTokenHash -otpCode')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const userIds = users.map((u) => u._id);
    const [roleAssignments, candidateProfiles] = await Promise.all([
      UserRoleModel.find({
        userId: { $in: userIds },
        isActive: true,
      }).lean(),
      CandidateProfile.find({ userId: { $in: userIds } })
        .select('userId isPremium')
        .lean(),
    ]);

    const roleMap = new Map<string, string[]>();
    for (const ra of roleAssignments) {
      const key = ra.userId.toString();
      const arr = roleMap.get(key) ?? [];
      arr.push(ra.roleCode);
      roleMap.set(key, arr);
    }

    const premiumMap = new Map<string, boolean>();
    for (const cp of candidateProfiles) {
      premiumMap.set(cp.userId.toString(), Boolean(cp.isPremium));
    }

    const enriched = users.map((u) => ({
      ...u,
      planType: premiumMap.get(u._id.toString()) ? 'Paid' : 'Free',
      assignedRoles: Array.from(new Set([u.role, ...(roleMap.get(u._id.toString()) ?? [])])),
    }));

    res.json({ success: true, message: 'Users fetched', data: enriched });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/users/:id', async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    const parsed = z.object({ isActive: z.boolean() }).parse(req.body);
    const updated = await UserModel.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isActive: parsed.isActive },
      { new: true }
    )
      .select('-passwordHash -refreshTokenHash -otpCode')
      .lean();
    if (!updated) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    res.json({
      success: true,
      message: parsed.isActive ? 'User activated' : 'User suspended',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/users/:id', async (req, res, next) => {
  try {
    const user = await UserModel.findOne({ _id: req.params.id, isDeleted: false })
      .select('-passwordHash -refreshTokenHash -otpCode')
      .lean();
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const [roleAssignments, employee, company, auditHistory] = await Promise.all([
      UserRoleModel.find({ userId: user._id, isActive: true }).lean(),
      Employee.findOne({ userId: user._id }).populate('branchId', 'name code').lean(),
      user.companyId ? CompanyModel.findById(user.companyId).lean() : Promise.resolve(null),
      AuditLog.find({ $or: [{ actorId: user._id }, { targetId: user._id.toString() }] })
        .populate('actorId', 'fullName email role')
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
    ]);

    res.json({
      success: true,
      message: 'User details fetched',
      data: {
        ...user,
        assignedRoles: Array.from(new Set([user.role, ...roleAssignments.map((r) => r.roleCode)])),
        employee,
        company,
        auditHistory,
      },
    });
  } catch (err) {
    next(err);
  }
});

const createAdminUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: indianPhoneSchema,
  password: z.string().min(8),
  role: z.string().min(2),
  companyId: z.string().optional(),
  isVerified: z.boolean().default(true),
  isActive: z.boolean().default(true),
  employee: z
    .object({
      employeeCode: z.string().optional(),
      department: z.string().min(2).default('Recruitment'),
      designation: z.string().min(2).default('HR Specialist'),
      branchId: z.string().optional(),
      departmentId: z.string().optional(),
      teamId: z.string().optional(),
      team: z.string().optional(),
      reportingManagerId: z.string().optional(),
    })
    .optional(),
});

adminRouter.post(
  '/users',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = createAdminUserSchema.parse(req.body);
      const targetRole = parsed.role as UserRole;
      const roleDoc = await RoleModel.findOne({ code: targetRole });
      if (!roleDoc) {
        res.status(404).json({ success: false, message: 'Role not found' });
        return;
      }

      if (isInternalRole(targetRole) && parsed.companyId) {
        res.status(400).json({
          success: false,
          message: 'Internal Essprout employees cannot belong to an external company',
        });
        return;
      }
      if (targetRole === 'employer_hr' && !parsed.companyId) {
        res.status(400).json({
          success: false,
          message: 'companyId is required for employer_hr accounts',
        });
        return;
      }

      const existing = await UserModel.findOne({ email: parsed.email.toLowerCase() });
      if (existing) {
        res.status(409).json({ success: false, message: 'Email already registered' });
        return;
      }

      const passwordHash = await bcrypt.hash(parsed.password, 12);
      const user = await UserModel.create({
        fullName: parsed.fullName,
        email: parsed.email.toLowerCase(),
        phone: normalizeIndianPhone(parsed.phone),
        passwordHash,
        role: targetRole,
        companyId: parsed.companyId,
        isVerified: parsed.isVerified,
        isActive: parsed.isActive,
      });

      await UserRoleModel.create({
        userId: user._id,
        roleId: roleDoc._id,
        roleCode: targetRole,
        companyId: parsed.companyId,
        assignedBy: req.user!.id,
        isActive: true,
      });

      let employeeRecord = null;
      if (isInternalRole(targetRole) && targetRole !== 'admin' && targetRole !== 'super_admin') {
        const empInput = parsed.employee ?? {
          department: 'Recruitment',
          designation: roleDoc.name,
        };
        const employeeCode =
          empInput.employeeCode ||
          `EMP-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
        employeeRecord = await Employee.create({
          userId: user._id,
          employeeCode,
          department: empInput.department,
          designation: empInput.designation,
          branchId: empInput.branchId,
          departmentId: empInput.departmentId,
          teamId: empInput.teamId,
          team: empInput.team,
          reportingManagerId: empInput.reportingManagerId,
        });
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'ADMIN_USER_CREATED',
        targetType: 'User',
        targetId: user.id,
        requestId: req.requestId,
        afterSummary: { role: targetRole, companyId: parsed.companyId },
      });

      res.status(201).json({
        success: true,
        message: 'User created',
        data: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          companyId: user.companyId?.toString(),
          isVerified: user.isVerified,
          isActive: user.isActive,
          employee: employeeRecord,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

const assignRoleSchema = z.object({
  roleCode: z.string().min(2),
  reason: z.string().optional(),
});

adminRouter.post(
  '/users/:id/roles',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = assignRoleSchema.parse(req.body);
      const user = await UserModel.findOne({ _id: req.params.id, isDeleted: false });
      if (!user) {
        res.status(404).json({ success: false, message: 'User not found' });
        return;
      }

      const targetRole = parsed.roleCode as UserRole;
      const roleDoc = await RoleModel.findOne({ code: targetRole });
      if (!roleDoc) {
        res.status(404).json({ success: false, message: 'Role not found' });
        return;
      }

      const existingRoles = await UserRoleModel.find({ userId: user._id, isActive: true });
      const isInternalUser = INTERNAL_ROLES.includes(user.role) || user.role === 'super_admin';
      const isInternalTargetRole = INTERNAL_ROLES.includes(targetRole) || targetRole === 'super_admin';

      // Multi-role assignment is strictly allowed for internal employees only
      if (existingRoles.length >= 1 && (!isInternalUser || !isInternalTargetRole)) {
        res.status(400).json({
          success: false,
          message: 'Multiple roles are only permitted for internal employees',
        });
        return;
      }

      await UserRoleModel.findOneAndUpdate(
        { userId: user._id, roleCode: targetRole },
        {
          userId: user._id,
          roleId: roleDoc._id,
          roleCode: targetRole,
          assignedBy: req.user!.id,
          isActive: true,
        },
        { upsert: true, new: true }
      );

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'USER_ROLE_ASSIGNED',
        targetType: 'User',
        targetId: user.id,
        requestId: req.requestId,
        reason: parsed.reason,
        afterSummary: { roleCode: targetRole },
      });

      res.status(201).json({ success: true, message: `Role ${targetRole} assigned` });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.delete(
  '/users/:id/roles/:roleCode',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const user = await UserModel.findOne({ _id: req.params.id, isDeleted: false });
      if (!user) {
        res.status(404).json({ success: false, message: 'User not found' });
        return;
      }
      if (user.role === req.params.roleCode) {
        res.status(400).json({ success: false, message: 'Cannot revoke primary role' });
        return;
      }

      await UserRoleModel.findOneAndUpdate(
        { userId: user._id, roleCode: req.params.roleCode },
        { isActive: false }
      );

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'USER_ROLE_REVOKED',
        targetType: 'User',
        targetId: user.id,
        requestId: req.requestId,
        beforeSummary: { roleCode: req.params.roleCode },
      });

      res.json({ success: true, message: `Role ${req.params.roleCode} revoked` });
    } catch (err) {
      next(err);
    }
  }
);

const toggleUserSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().optional(),
});

adminRouter.patch(
  '/users/:id/status',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = toggleUserSchema.parse(req.body);
      const existing = await UserModel.findById(req.params.id).lean();
      if (!existing) {
        res.status(404).json({ success: false, message: 'User not found' });
        return;
      }

      const user = await UserModel.findByIdAndUpdate(
        req.params.id,
        {
          isActive: parsed.isActive,
          ...(parsed.isActive ? {} : { $unset: { refreshTokenHash: 1 } }),
        },
        { new: true }
      ).select('-passwordHash -refreshTokenHash -otpCode');

      if (!parsed.isActive) {
        await SessionModel.updateMany(
          { userId: existing._id, isRevoked: false },
          { isRevoked: true, revokedAt: new Date() }
        );
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: parsed.isActive ? 'USER_ACTIVATED' : 'USER_SUSPENDED',
        targetType: 'User',
        targetId: existing._id.toString(),
        requestId: req.requestId,
        reason: parsed.reason,
        beforeSummary: { isActive: existing.isActive },
        afterSummary: { isActive: parsed.isActive },
      });

      res.json({ success: true, message: 'User status updated', data: user });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/users/:id/verify',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({ isVerified: z.boolean(), reason: z.string().optional() })
        .parse(req.body);
      const existing = await UserModel.findById(req.params.id).lean();
      if (!existing) {
        res.status(404).json({ success: false, message: 'User not found' });
        return;
      }

      const user = await UserModel.findByIdAndUpdate(
        req.params.id,
        { isVerified: parsed.isVerified },
        { new: true }
      ).select('-passwordHash -refreshTokenHash -otpCode');

      await recordAuditLog({
        actorId: req.user!.id,
        action: parsed.isVerified ? 'USER_VERIFIED' : 'USER_UNVERIFIED',
        targetType: 'User',
        targetId: existing._id.toString(),
        requestId: req.requestId,
        reason: parsed.reason,
        beforeSummary: { isVerified: existing.isVerified },
        afterSummary: { isVerified: parsed.isVerified },
      });

      res.json({ success: true, message: 'User verification updated', data: user });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/users/:id/role',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = assignRoleSchema.parse(req.body);
      const targetRole = parsed.roleCode as UserRole;
      const roleDoc = await RoleModel.findOne({ code: targetRole });
      if (!roleDoc) {
        res.status(404).json({ success: false, message: 'Role not found' });
        return;
      }

      const existing = await UserModel.findOne({ _id: req.params.id, isDeleted: false });
      if (!existing) {
        res.status(404).json({ success: false, message: 'User not found' });
        return;
      }

      if (isInternalRole(targetRole) && existing.companyId) {
        res.status(400).json({
          success: false,
          message: 'Cannot assign internal role to an external company user',
        });
        return;
      }

      const prevRole = existing.role;
      existing.role = targetRole;
      await existing.save();

      await UserRoleModel.findOneAndUpdate(
        { userId: existing._id, roleCode: targetRole },
        {
          userId: existing._id,
          roleId: roleDoc._id,
          roleCode: targetRole,
          assignedBy: req.user!.id,
          isActive: true,
        },
        { upsert: true }
      );

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'USER_PRIMARY_ROLE_UPDATED',
        targetType: 'User',
        targetId: existing.id,
        requestId: req.requestId,
        reason: parsed.reason,
        beforeSummary: { role: prevRole },
        afterSummary: { role: targetRole },
      });

      res.json({ success: true, message: `Primary role updated to ${targetRole}` });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/companies', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { isDeleted: false };
    if (req.query.status) filter.verificationStatus = String(req.query.status);
    const companies = await CompanyModel.find(filter)
      .populate('ownerId', 'fullName email phone')
      .sort({ createdAt: -1 })
      .lean();

    const enriched = await Promise.all(
      companies.map(async (c) => {
        const [hrManagersCount, hrEmployeesCount, jobsCount, selectedCount] = await Promise.all([
          UserModel.countDocuments({
            companyId: c._id,
            role: 'recruitment_manager',
            isDeleted: false,
          }),
          UserModel.countDocuments({
            companyId: c._id,
            role: 'employer_hr',
            isDeleted: false,
          }),
          JobModel.countDocuments({ companyId: c._id, isDeleted: false }),
          ApplicationModel.countDocuments({ companyId: c._id, status: 'selected' }),
        ]);
        return {
          ...c,
          hrManagersCount,
          hrEmployeesCount,
          hrCount: hrManagersCount + hrEmployeesCount,
          jobsCount,
          selectedCount,
        };
      })
    );

    res.json({ success: true, message: 'All companies fetched', data: enriched });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/companies/:id/verification', async (req, res, next) => {
  try {
    const company = await CompanyModel.findOne({ _id: req.params.id, isDeleted: false })
      .populate('ownerId', 'fullName email phone')
      .populate('verificationHistory.reviewedBy', 'fullName email')
      .lean();
    if (!company) {
      res.status(404).json({ success: false, message: 'Company not found' });
      return;
    }

    const signedDocuments = (company.documentKeys ?? []).map((key) =>
      createSignedObjectUrl(key, 'GET', 300)
    );
    const authorisedUsers = await UserModel.find({ companyId: company._id, isDeleted: false })
      .select('fullName email phone role isVerified isActive createdAt')
      .sort({ createdAt: -1 })
      .lean();

    const rawJobs = await JobModel.find({ companyId: company._id, isDeleted: false })
      .populate('createdBy', 'fullName email')
      .sort({ createdAt: -1 })
      .lean();

    const branches = await CompanyBranchModel.find({ companyId: company._id })
      .select('name code location isActive')
      .sort({ createdAt: -1 })
      .lean();

    const jobs = await Promise.all(
      rawJobs.map(async (j) => {
        const [appliedCount, shortlistedCount, selectedCount, joinedCount, rejectedCount] =
          await Promise.all([
            ApplicationModel.countDocuments({ jobId: j._id }),
            ApplicationModel.countDocuments({ jobId: j._id, status: 'shortlisted' }),
            ApplicationModel.countDocuments({ jobId: j._id, status: 'selected' }),
            ApplicationModel.countDocuments({ jobId: j._id, status: 'joined' }),
            ApplicationModel.countDocuments({ jobId: j._id, status: 'rejected' }),
          ]);
        return {
          _id: j._id,
          title: j.title,
          location: j.location,
          jobType: j.jobType,
          status: j.status,
          postedBy:
            j.createdBy && typeof j.createdBy === 'object' && 'fullName' in j.createdBy
              ? (j.createdBy as { fullName: string }).fullName
              : 'HR Team',
          appliedCount,
          shortlistedCount,
          selectedCount,
          joinedCount,
          rejectedCount,
        };
      })
    );

    const summary = {
      branchesCount: branches.length,
      jobsCount: jobs.length,
      totalApplied: jobs.reduce((s, j) => s + j.appliedCount, 0),
      totalSelected: jobs.reduce((s, j) => s + j.selectedCount, 0),
      totalJoined: jobs.reduce((s, j) => s + j.joinedCount, 0),
    };

    res.json({
      success: true,
      message: 'Company verification details fetched',
      data: { company, signedDocuments, authorisedUsers, branches, jobs, summary },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/candidates', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { role: 'candidate', isDeleted: false };
    if (req.query.q) {
      const rx = { $regex: String(req.query.q), $options: 'i' };
      filter.$or = [{ fullName: rx }, { email: rx }, { phone: rx }];
    }
    const users = await UserModel.find(filter)
      .select('-passwordHash -refreshTokenHash -otpCode')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const profiles = await CandidateProfile.find({
      userId: { $in: users.map((u) => u._id) },
    }).lean();
    const profMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    const data = users.map((u) => ({
      ...u,
      profile: profMap.get(u._id.toString()) ?? null,
    }));

    res.json({ success: true, message: 'Candidates fetched', data });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/candidates/duplicates', async (_req, res, next) => {
  try {
    // Detect potential duplicates by phone or normalized name without ever auto-merging
    const candidates = await UserModel.find({ role: 'candidate', isDeleted: false })
      .select('fullName email phone')
      .lean();

    const byPhone = new Map<string, typeof candidates>();
    for (const c of candidates) {
      if (!c.phone) continue;
      const list = byPhone.get(c.phone) ?? [];
      list.push(c);
      byPhone.set(c.phone, list);
    }

    for (const [phone, group] of byPhone.entries()) {
      if (group.length > 1) {
        const primary = group[0];
        for (let i = 1; i < group.length; i += 1) {
          await DuplicateFlagModel.updateOne(
            { primaryCandidateId: primary._id, matchedCandidateId: group[i]._id },
            {
              $setOnInsert: {
                primaryCandidateId: primary._id,
                matchedCandidateId: group[i]._id,
                matchReason: `Shared Indian mobile ${phone}`,
                confidence: 'high',
                status: 'pending_review',
              },
            },
            { upsert: true }
          );
        }
      }
    }

    const flags = await DuplicateFlagModel.find()
      .populate('primaryCandidateId', 'fullName email phone')
      .populate('matchedCandidateId', 'fullName email phone')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, message: 'Duplicate review queue fetched', data: flags });
  } catch (err) {
    next(err);
  }
});

const resolveDuplicateSchema = z.object({
  status: z.enum(['confirmed_separate', 'escalated', 'dismissed']),
  reviewerNotes: z.string().min(3),
});

adminRouter.patch(
  '/candidates/duplicates/:flagId',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = resolveDuplicateSchema.parse(req.body);
      const flag = await DuplicateFlagModel.findByIdAndUpdate(
        req.params.flagId,
        {
          status: parsed.status,
          reviewerNotes: parsed.reviewerNotes,
          reviewedBy: req.user!.id,
          reviewedAt: new Date(),
        },
        { new: true }
      );
      if (!flag) {
        res.status(404).json({ success: false, message: 'Duplicate flag not found' });
        return;
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: `DUPLICATE_FLAG_${parsed.status.toUpperCase()}`,
        targetType: 'DuplicateFlag',
        targetId: flag.id,
        requestId: req.requestId,
        reason: parsed.reviewerNotes,
      });

      res.json({ success: true, message: 'Duplicate flag updated', data: flag });
    } catch (err) {
      next(err);
    }
  }
);

const supportFlagSchema = z.object({
  isFlagged: z.boolean(),
  reason: z.string().min(3),
});

adminRouter.patch(
  '/candidates/:id/flag',
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = supportFlagSchema.parse(req.body);
      const profile = await CandidateProfile.findOneAndUpdate(
        { userId: req.params.id },
        {
          supportFlag: {
            isFlagged: parsed.isFlagged,
            reason: parsed.reason,
            flaggedBy: req.user!.id,
            flaggedAt: new Date(),
          },
        },
        { new: true, upsert: true }
      );

      await recordAuditLog({
        actorId: req.user!.id,
        action: parsed.isFlagged ? 'CANDIDATE_FLAGGED' : 'CANDIDATE_UNFLAGGED',
        targetType: 'CandidateProfile',
        targetId: String(req.params.id),
        requestId: req.requestId,
        reason: parsed.reason,
      });

      res.json({ success: true, message: 'Candidate support flag updated', data: profile });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/candidates/:id/details', async (req, res, next) => {
  try {
    const user = await UserModel.findOne({ _id: req.params.id, isDeleted: false })
      .select('-passwordHash -refreshTokenHash -otpCode')
      .lean();
    if (!user) {
      res.status(404).json({ success: false, message: 'Candidate not found' });
      return;
    }

    const [profile, rawSubscription, applications] = await Promise.all([
      CandidateProfile.findOne({ userId: user._id }).lean(),
      Subscription.findOne({ userId: user._id }).sort({ createdAt: -1 }).lean(),
      ApplicationModel.find({ candidateId: user._id })
        .populate({
          path: 'jobId',
          populate: { path: 'companyId', select: 'name logoUrl location' },
        })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    let subscription: any = rawSubscription;
    if (!subscription || !subscription.startsAt || !subscription.endsAt) {
      const paidCandidatePayment = await Payment.findOne({
        userId: user._id,
        purpose: 'candidate_premium',
        status: 'paid',
      })
        .sort({ paidAt: -1, createdAt: -1 })
        .lean();
      if (paidCandidatePayment) {
        const startsAt = paidCandidatePayment.paidAt || paidCandidatePayment.createdAt || new Date();
        const validityDays = paidCandidatePayment.validityDays || 60;
        const endsAt = new Date(new Date(startsAt).getTime() + validityDays * 86400000);
        subscription = {
          ...(subscription || {}),
          planName:
            subscription?.planSnapshot?.name ||
            paidCandidatePayment.planName ||
            subscription?.planCode ||
            paidCandidatePayment.planCode ||
            'Premium Registration',
          planCode: subscription?.planCode || paidCandidatePayment.planCode || 'candidate_premium',
          startsAt: subscription?.startsAt || startsAt,
          endsAt: subscription?.endsAt || endsAt,
          paymentStatus: 'paid',
        };
      }
    } else if (subscription && !subscription.planName && subscription.planSnapshot?.name) {
      subscription = { ...subscription, planName: subscription.planSnapshot.name };
    }

    let enrichedProfile: any = profile;
    if (profile && Array.isArray(profile.resumes) && profile.resumes.length > 0) {
      enrichedProfile = {
        ...profile,
        resumes: profile.resumes.map((r: any) => {
          const rawKey = r?.s3Key || r?.key;
          if (!r?.url && rawKey && typeof rawKey === 'string') {
            try {
              const signed = createSignedObjectUrl(rawKey, 'GET', 600);
              return { ...r, url: signed.url };
            } catch {
              return r;
            }
          }
          return r;
        }),
      };
    }

    res.json({
      success: true,
      message: 'Candidate details fetched',
      data: {
        user,
        profile: enrichedProfile,
        subscription,
        planType: profile?.isPremium || subscription?.paymentStatus === 'paid' ? 'Paid' : 'Free',
        applications,
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/candidates/:id/audit', async (req, res, next) => {
  try {
    const logs = await AuditLog.find({
      $or: [{ actorId: req.params.id }, { targetId: req.params.id }],
    })
      .populate('actorId', 'fullName email role')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, message: 'Candidate audit history fetched', data: logs });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/jobs/:id/details', async (req, res, next) => {
  try {
    const job = await JobModel.findById(req.params.id)
      .populate({
        path: 'companyId',
        select: 'name logoUrl email phone location ownerId',
        populate: { path: 'ownerId', select: 'fullName email' },
      })
      .populate('createdBy', 'fullName email role')
      .lean();

    if (!job) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    const apps = await ApplicationModel.find({ jobId: job._id })
      .populate('candidateId', 'fullName email phone')
      .sort({ createdAt: -1 })
      .lean();

    const candidateIds = apps
      .map((a) => (a.candidateId as { _id?: unknown })?._id ?? a.candidateId)
      .filter(Boolean);
    const profiles = await CandidateProfile.find({ userId: { $in: candidateIds } }).lean();
    const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));

    const applications = apps.map((a) => {
      const uid = String((a.candidateId as { _id?: unknown })?._id ?? a.candidateId ?? '');
      return {
        ...a,
        profile: profileMap.get(uid) ?? null,
      };
    });

    const stats = {
      total: applications.length,
      shortlisted: applications.filter((a) => a.status === 'shortlisted').length,
      selected: applications.filter((a) => a.status === 'selected').length,
      rejected: applications.filter((a) => a.status === 'rejected').length,
    };

    res.json({
      success: true,
      message: 'Job details fetched',
      data: { job, stats, applications },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/jobs', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { isDeleted: false };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.classification) filter.classification = String(req.query.classification);
    if (req.query.location) filter.location = { $regex: String(req.query.location), $options: 'i' };
    if (req.query.q) filter.title = { $regex: String(req.query.q), $options: 'i' };

    const jobs = await JobModel.find(filter)
      .populate('companyId', 'name verificationStatus')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, message: 'All jobs fetched', data: jobs });
  } catch (err) {
    next(err);
  }
});

const hotPackageSchema = z.object({
  name: z.string().min(2),
  durationDays: z.number().int().min(1),
  priceINR: z.number().min(1),
  description: z.string().optional(),
  isActive: z.boolean().default(true),
});

adminRouter.get('/branches', async (req, res, next) => {
  try {
    const requestedStatus = req.query.status ? String(req.query.status) : '';
    const filter: Record<string, unknown> =
      requestedStatus === 'pending_approval'
        ? {
            $or: [
              { approvalStatus: 'pending_approval' },
              { approvalStatus: { $exists: false } },
              { approvalStatus: null },
            ],
          }
        : requestedStatus
          ? { approvalStatus: requestedStatus }
          : { approvalStatus: { $ne: 'draft' } };
    const branches = await CompanyBranchModel.find(filter)
      .populate('companyId', 'name email industry location verificationStatus')
      .populate('reviewedBy', 'fullName email')
      .populate('hrManagerId', 'fullName email')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, message: 'Branch verification list fetched', data: branches });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/branches/:branchId/decision', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = z
      .object({
        action: z.enum(['approve', 'reject', 'request_resubmission']),
        reason: z.string().optional(),
      })
      .parse(req.body);

    if (
      (parsed.action === 'reject' || parsed.action === 'request_resubmission') &&
      !parsed.reason?.trim()
    ) {
      res.status(400).json({
        success: false,
        message: 'A reason/remarks message is required for rejection or resubmission request',
      });
      return;
    }

    const branch = await CompanyBranchModel.findById(req.params.branchId);
    if (!branch) {
      res.status(404).json({ success: false, message: 'Branch not found' });
      return;
    }

    const now = new Date();
    const statusMap = {
      approve: 'approved',
      reject: 'rejected',
      request_resubmission: 'resubmission_required',
    } as const;
    const nextStatus = statusMap[parsed.action];

    branch.approvalStatus = nextStatus;
    branch.reviewedAt = now;
    branch.reviewedBy = req.user!.id as unknown as typeof branch.reviewedBy;
    if (parsed.action === 'approve') {
      branch.approvedAt = now;
      branch.rejectionReason = undefined;
      branch.resubmissionNotes = undefined;
    } else if (parsed.action === 'reject') {
      branch.rejectedAt = now;
      branch.rejectionReason = parsed.reason!.trim();
    } else {
      branch.resubmissionNotes = parsed.reason!.trim();
    }

    branch.verificationHistory.push({
      status: nextStatus,
      action: parsed.action.toUpperCase(),
      actorId: req.user!.id as unknown as typeof branch.reviewedBy,
      actorName: (req.user as { fullName?: string; email?: string })?.fullName || (req.user as { email?: string })?.email || 'Admin',
      remarks: parsed.reason?.trim() || `Branch ${nextStatus}`,
      timestamp: now,
    });
    await branch.save();

    await recordAuditLog({
      actorId: req.user!.id,
      action: `BRANCH_${parsed.action.toUpperCase()}`,
      targetType: 'CompanyBranch',
      targetId: branch.id,
      metadata: { companyId: branch.companyId.toString(), reason: parsed.reason?.trim() },
    });

    res.json({
      success: true,
      message:
        parsed.action === 'approve'
          ? 'Branch approved successfully'
          : parsed.action === 'reject'
            ? 'Branch rejected'
            : 'Resubmission requested from employer',
      data: branch,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/hot-packages', async (_req, res, next) => {
  try {
    const packages = await HotJobPackageModel.find().sort({ priceINR: 1 }).lean();
    res.json({ success: true, message: 'Hot job packages fetched', data: packages });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/hot-packages', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = hotPackageSchema.parse(req.body);
    const pkg = await HotJobPackageModel.create({ ...parsed, createdBy: req.user!.id });
    res.status(201).json({ success: true, message: 'Hot job package created', data: pkg });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/hot-packages/:id', async (req, res, next) => {
  try {
    const parsed = hotPackageSchema.partial().parse(req.body);
    const pkg = await HotJobPackageModel.findByIdAndUpdate(req.params.id, parsed, { new: true });
    if (!pkg) {
      res.status(404).json({ success: false, message: 'Hot job package not found' });
      return;
    }
    res.json({ success: true, message: 'Hot job package updated', data: pkg });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/hot-packages/:id', async (req, res, next) => {
  try {
    const pkg = await HotJobPackageModel.findByIdAndDelete(req.params.id);
    if (!pkg) {
      res.status(404).json({ success: false, message: 'Hot job package not found' });
      return;
    }
    res.json({ success: true, message: 'Hot job package deleted', data: pkg });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/hot-jobs', async (_req, res, next) => {
  try {
    const jobs = await JobModel.find({ classification: 'hot', isDeleted: false })
      .populate('companyId', 'name')
      .populate('hotJobPackageId', 'name durationDays priceINR')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, message: 'Hot jobs fetched', data: jobs });
  } catch (err) {
    next(err);
  }
});

const planSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  audience: z.enum(['candidate', 'employer']),
  priceMonthlyINR: z.number().min(0),
  priceYearlyINR: z.number().min(0),
  features: z.array(z.string()).default([]),
});

adminRouter.post('/plans', async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    const parsed = planSchema.parse(req.body);
    const plan = await SubscriptionPlan.create(parsed);
    await recordAuditLog({
      actorId: req.user!.id,
      action: 'PLAN_CREATED',
      targetType: 'SubscriptionPlan',
      targetId: plan.id,
      requestId: req.requestId,
    });
    res.status(201).json({ success: true, message: 'Subscription plan created', data: plan });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit-logs', async (req, res, next) => {
  try {
    const { q, action, targetType, startDate, endDate, page = '1', limit = '25' } = req.query;
    const filter: Record<string, unknown> = {};
    if (action) filter.action = { $regex: escapeRegexLiteral(String(action)), $options: 'i' };
    if (targetType) filter.targetType = String(targetType);

    if (startDate || endDate) {
      const range: Record<string, Date> = {};
      if (startDate) {
        const d = new Date(String(startDate));
        if (!Number.isNaN(d.getTime())) {
          d.setHours(0, 0, 0, 0);
          range.$gte = d;
        }
      }
      if (endDate) {
        const d = new Date(String(endDate));
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          range.$lte = d;
        }
      }
      if (Object.keys(range).length > 0) filter.createdAt = range;
    }

    if (q) {
      const rawQ = String(q).trim();
      const orClauses: Record<string, unknown>[] = [];
      const rx = { $regex: escapeRegexLiteral(rawQ), $options: 'i' };
      orClauses.push({ action: rx }, { targetType: rx }, { targetId: rx }, { reason: rx });

      // Support combined display format e.g. "User (6b338528908ae0604dc86672)"
      const parenMatch = rawQ.match(/^([A-Za-z_ ]+?)\s*\(\s*([^)]+)\s*\)$/);
      if (parenMatch) {
        const tType = parenMatch[1].trim();
        const tId = parenMatch[2].trim();
        orClauses.push({
          targetType: { $regex: `^${escapeRegexLiteral(tType)}$`, $options: 'i' },
          targetId: { $regex: escapeRegexLiteral(tId), $options: 'i' },
        });
      }

      // Match actor email / fullName
      const matchedActors = await UserModel.find({
        $or: [{ email: rx }, { fullName: rx }],
      })
        .select('_id')
        .limit(50)
        .lean();
      if (matchedActors.length > 0) {
        orClauses.push({ actorId: { $in: matchedActors.map((u) => u._id) } });
      }

      filter.$or = orClauses;
    }

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.min(100, Math.max(1, Number(limit)));

    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('actorId', 'fullName email role')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    res.json({
      success: true,
      message: 'Audit logs fetched',
      data: logs,
      meta: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/plans', async (_req, res, next) => {
  try {
    const data = await SubscriptionPlan.find().sort({ priceMonthlyINR: 1 }).lean();
    res.json({ success: true, message: 'Subscription plans fetched', data });
  } catch (err) {
    next(err);
  }
});

const leadSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  qualification: z.string().default('Graduate'),
  preferredRole: z.string().trim().optional(),
  designation: z.string().trim().optional(),
  skills: z.array(z.string()).default([]),
  softSkills: z.array(z.string()).default([]),
  experienceYears: z.number().min(0).default(0),
  category: z.string().default('General'),
  location: z.string().default('India'),
  resumeName: z.string().optional(),
  source: z
    .enum(['excel', 'pdf', 'ocr', 'word', 'csv', 'image', 'resume', 'manual'])
    .default('manual'),
  isActive: z.boolean().default(true),
});

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

adminRouter.get('/leads', async (req, res, next) => {
  try {
    const showDeleted = String(req.query.deleted) === 'true';
    const filter: Record<string, unknown> = showDeleted
      ? { isDeleted: true }
      : { isDeleted: { $ne: true } };
    if (req.query.q) {
      const terms = String(req.query.q)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      if (terms.length > 0) {
        const andClauses = terms.map((term) => {
          const rx = { $regex: escapeRegexLiteral(term), $options: 'i' };
          return {
            $or: [
              { fullName: rx },
              { email: rx },
              { phone: rx },
              { qualification: rx },
              { preferredRole: rx },
              { designation: rx },
              { skills: rx },
              { softSkills: rx },
              { location: rx },
              { category: rx },
              { source: rx },
            ],
          };
        });
        filter.$and = andClauses;
      }
    }
    if (!showDeleted && req.query.isActive !== undefined && req.query.isActive !== '') {
      filter.isActive = String(req.query.isActive) === 'true';
    }
    const sortField: Record<string, 1 | -1> = showDeleted
      ? { deletedAt: -1, updatedAt: -1 }
      : { createdAt: -1 };
    const leads = await CandidateLeadModel.find(filter).sort(sortField).limit(200).lean();
    res.json({ success: true, message: 'Candidate leads fetched', data: leads });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/leads', async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    const parsed = leadSchema.parse(req.body);
    const existing = await CandidateLeadModel.findOne({ email: parsed.email.toLowerCase() }).lean();
    if (existing) {
      res.status(409).json({ success: false, message: 'A candidate lead with this email already exists' });
      return;
    }
    const lead = await CandidateLeadModel.create({
      ...parsed,
      email: parsed.email.toLowerCase(),
      uploadedBy: req.user!.id,
    });
    res.status(201).json({ success: true, message: 'Candidate lead added', data: lead });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/leads/analytics', async (_req, res, next) => {
  try {
    const activeFilter = { isDeleted: { $ne: true } };
    const [total, approved, pending, rejected, manual, excel, pdf, ocr, deleted] = await Promise.all([
      CandidateLeadModel.countDocuments(activeFilter),
      CandidateLeadModel.countDocuments({ ...activeFilter, approvalStatus: 'approved' }),
      CandidateLeadModel.countDocuments({ ...activeFilter, approvalStatus: 'pending' }),
      CandidateLeadModel.countDocuments({ ...activeFilter, approvalStatus: 'rejected' }),
      CandidateLeadModel.countDocuments({ ...activeFilter, source: 'manual' }),
      CandidateLeadModel.countDocuments({ ...activeFilter, source: { $in: ['excel', 'csv'] } }),
      CandidateLeadModel.countDocuments({ ...activeFilter, source: 'pdf' }),
      CandidateLeadModel.countDocuments({ ...activeFilter, source: { $in: ['ocr', 'image', 'resume'] } }),
      CandidateLeadModel.countDocuments({ isDeleted: true }),
    ]);
    res.json({
      success: true,
      message: 'Lead analytics fetched',
      data: { total, approved, pending, rejected, manual, excel, pdf, ocr, deleted },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/leads/:id/approval', async (req, res, next) => {
  try {
    const parsed = z
      .object({
        approvalStatus: z.enum(['approved', 'rejected']),
        rejectionReason: z.string().optional(),
      })
      .parse(req.body);
    const lead = await CandidateLeadModel.findByIdAndUpdate(
      req.params.id,
      {
        approvalStatus: parsed.approvalStatus,
        rejectionReason: parsed.rejectionReason,
      },
      { new: true }
    );
    if (!lead) {
      res.status(404).json({ success: false, message: 'Candidate lead not found' });
      return;
    }
    res.json({ success: true, message: `Lead ${parsed.approvalStatus}`, data: lead });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/leads/:id', async (req, res, next) => {
  try {
    const parsed = leadSchema.partial().parse(req.body);
    const lead = await CandidateLeadModel.findByIdAndUpdate(req.params.id, parsed, { new: true });
    if (!lead) {
      res.status(404).json({ success: false, message: 'Candidate lead not found' });
      return;
    }
    res.json({ success: true, message: 'Candidate lead updated', data: lead });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/leads/:id', async (req, res, next) => {
  try {
    const lead = await CandidateLeadModel.findByIdAndUpdate(
      req.params.id,
      { isDeleted: true, deletedAt: new Date(), isActive: false },
      { new: true }
    );
    if (!lead) {
      res.status(404).json({ success: false, message: 'Candidate lead not found' });
      return;
    }
    res.json({ success: true, message: 'Candidate lead moved to Deleted Leads', data: lead });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/leads/:id/restore', async (req, res, next) => {
  try {
    const lead = await CandidateLeadModel.findByIdAndUpdate(
      req.params.id,
      { isDeleted: false, deletedAt: null, isActive: true },
      { new: true }
    );
    if (!lead) {
      res.status(404).json({ success: false, message: 'Candidate lead not found' });
      return;
    }
    res.json({ success: true, message: 'Candidate lead restored', data: lead });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/leads/:id/permanent', async (req, res, next) => {
  try {
    const lead = await CandidateLeadModel.findByIdAndDelete(req.params.id);
    if (!lead) {
      res.status(404).json({ success: false, message: 'Candidate lead not found' });
      return;
    }
    res.json({ success: true, message: 'Candidate lead permanently deleted' });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/plans/:id', async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    const parsed = planSchema.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const plan = await SubscriptionPlan.findByIdAndUpdate(req.params.id, parsed, { new: true });
    if (!plan) {
      res.status(404).json({ success: false, message: 'Plan not found' });
      return;
    }
    await recordAuditLog({
      actorId: req.user!.id,
      action: 'PLAN_UPDATED',
      targetType: 'SubscriptionPlan',
      targetId: plan.id,
      requestId: req.requestId,
      afterSummary: parsed as Record<string, unknown>,
    });
    res.json({ success: true, message: 'Subscription plan updated', data: plan });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/plans/:id', async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    const existing = await SubscriptionPlan.findById(req.params.id).lean();
    if (!existing) {
      res.status(404).json({ success: false, message: 'Plan not found' });
      return;
    }
    const activeSubCount = await Subscription.countDocuments({
      $or: [{ planId: existing._id }, { planCode: existing.code }],
      status: 'active',
    });
    if (activeSubCount > 0) {
      res.status(409).json({
        success: false,
        message: `Cannot delete "${existing.name}" because it has ${activeSubCount} active subscription(s). Deactivate it instead to preserve existing customer records.`,
      });
      return;
    }
    const plan = await SubscriptionPlan.findByIdAndDelete(req.params.id);
    if (!plan) {
      res.status(404).json({ success: false, message: 'Plan not found' });
      return;
    }
    await recordAuditLog({
      actorId: req.user!.id,
      action: 'PLAN_DELETED',
      targetType: 'SubscriptionPlan',
      targetId: plan.id,
      requestId: req.requestId,
      afterSummary: { code: plan.code, name: plan.name },
    });
    res.json({ success: true, message: 'Subscription plan deleted', data: plan });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/hot-jobs', async (_req, res, next) => {
  try {
    const data = await JobModel.find({ classification: 'hot', isDeleted: false })
      .populate('companyId', 'name verificationStatus')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, message: 'Hot jobs fetched', data });
  } catch (err) {
    next(err);
  }
});

const USER_TYPE_LABELS: Record<string, string> = {
  candidate: 'Candidate',
  company_owner: 'Company Owner',
  employer_hr: 'Employer HR',
  super_admin: 'Super Admin',
  admin: 'Admin',
  recruitment_manager: 'Recruitment Manager',
  hr_head: 'HR Head',
  finance_user: 'Finance',
};

const PURPOSE_DEFAULT_LABELS: Record<string, string> = {
  candidate_premium: 'Candidate Premium',
  company_subscription: 'Employer Subscription',
  hot_job: 'Hot Job Package',
  featured_job: 'Featured Job',
  career_service: 'Career Service',
};

function formatTitleLabel(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

adminRouter.get('/payments', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (req.query.status && req.query.status !== 'all') {
      filter.status = String(req.query.status);
    }
    if (req.query.purpose && req.query.purpose !== 'all') {
      filter.purpose = String(req.query.purpose);
    }

    const limitNum = Math.min(500, Math.max(1, Number(req.query.limit ?? 200)));

    const rawPayments = await Payment.find(filter)
      .populate('userId', 'fullName email phone role')
      .populate('companyId', 'name')
      .populate('planId', 'name code category audience validityDays')
      .sort({ createdAt: -1 })
      .limit(limitNum)
      .lean();

    const paymentIds = rawPayments.map((p) => p._id);
    const linkedSubs = paymentIds.length
      ? await Subscription.find({ paymentId: { $in: paymentIds } })
          .select('paymentId planCode billingCycle startsAt endsAt planSnapshot paymentStatus')
          .lean()
      : [];
    const subByPaymentId = new Map(
      linkedSubs
        .filter((s) => s.paymentId)
        .map((s) => [s.paymentId!.toString(), s])
    );

    const planCodesToLookup = new Set<string>();
    for (const p of rawPayments) {
      const sub = subByPaymentId.get(p._id.toString());
      const code = p.planCode || sub?.planCode;
      if (code && !p.planName && !sub?.planSnapshot?.name) {
        planCodesToLookup.add(code);
      }
    }
    const plansByCode = new Map<string, { name: string; code: string; validityDays?: number }>();
    if (planCodesToLookup.size > 0) {
      const foundPlans = await SubscriptionPlan.find({
        code: { $in: Array.from(planCodesToLookup) },
      })
        .select('name code validityDays')
        .lean();
      for (const pl of foundPlans) {
        plansByCode.set(pl.code, pl);
      }
    }

    let enriched = rawPayments.map((p) => {
      const userObj =
        p.userId && typeof p.userId === 'object'
          ? (p.userId as unknown as {
              _id?: unknown;
              fullName?: string;
              email?: string;
              phone?: string;
              role?: string;
            })
          : null;
      const companyObj =
        p.companyId && typeof p.companyId === 'object'
          ? (p.companyId as unknown as { _id?: unknown; name?: string })
          : null;
      const planObj =
        p.planId && typeof p.planId === 'object'
          ? (p.planId as unknown as {
              _id?: unknown;
              name?: string;
              code?: string;
              category?: string;
              audience?: string;
              validityDays?: number;
            })
          : null;
      const sub = subByPaymentId.get(p._id.toString());

      const inferredRole =
        p.purpose === 'candidate_premium' || p.purpose === 'career_service'
          ? 'candidate'
          : 'company_owner';
      const userType = p.userRole || userObj?.role || inferredRole;
      const userTypeLabel = USER_TYPE_LABELS[userType] || formatTitleLabel(userType);

      const resolvedPlanCode = p.planCode || planObj?.code || sub?.planCode || null;
      const codeLookupPlan = resolvedPlanCode ? plansByCode.get(resolvedPlanCode) : undefined;
      const resolvedPlanName =
        p.planName ||
        planObj?.name ||
        sub?.planSnapshot?.name ||
        codeLookupPlan?.name ||
        (p.serviceType ? formatTitleLabel(p.serviceType) : '') ||
        PURPOSE_DEFAULT_LABELS[p.purpose] ||
        formatTitleLabel(p.purpose);

      const resolvedBillingCycle =
        p.billingCycle ||
        sub?.billingCycle ||
        (p.purpose === 'career_service' ? 'one_time' : null);

      const resolvedValidityDays =
        p.validityDays ||
        planObj?.validityDays ||
        sub?.planSnapshot?.validityDays ||
        codeLookupPlan?.validityDays ||
        null;

      // Only auto-sync to paid when an already-verified linked subscription is marked paid.
      const shouldSyncPaid = p.status === 'created' && sub?.paymentStatus === 'paid';
      const effectiveStatus = shouldSyncPaid ? 'paid' : p.status;
      const effectivePaidAt = shouldSyncPaid ? p.paidAt || p.createdAt : p.paidAt;
      if (shouldSyncPaid) {
        void Payment.updateOne(
          { _id: p._id },
          { $set: { status: 'paid', paidAt: effectivePaidAt } }
        ).catch(() => {});
      }

      return {
        ...p,
        status: effectiveStatus,
        paidAt: effectivePaidAt,
        userType,
        userTypeLabel,
        planCode: resolvedPlanCode,
        planName: resolvedPlanName,
        billingCycle: resolvedBillingCycle,
        validityDays: resolvedValidityDays,
        subscriptionEndsAt: sub?.endsAt ?? null,
        subscriptionStatus: sub ? 'linked' : null,
        purchasedAt: effectivePaidAt || p.createdAt,
        buyerName: userObj?.fullName || null,
        buyerEmail: userObj?.email || null,
        buyerPhone: userObj?.phone || null,
        companyName: companyObj?.name || null,
      };
    });

    if (req.query.userType && req.query.userType !== 'all') {
      const ut = String(req.query.userType);
      if (ut === 'employer') {
        enriched = enriched.filter((t) =>
          ['company_owner', 'employer_hr', 'recruitment_manager'].includes(t.userType)
        );
      } else {
        enriched = enriched.filter((t) => t.userType === ut);
      }
    }

    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const needle = req.query.q.trim().toLowerCase();
      enriched = enriched.filter((t) =>
        [
          t.invoiceNumber,
          t.buyerName,
          t.buyerEmail,
          t.companyName,
          t.planName,
          t.planCode,
          t.userTypeLabel,
          t.purpose,
          t.razorpayOrderId,
          t.razorpayPaymentId,
        ]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(needle))
      );
    }

    res.json({ success: true, message: 'Payments fetched', data: enriched });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/payments/gateway-status', (_req, res) => {
  res.json({
    success: true,
    message: 'Payment gateway configuration status',
    data: {
      razorpayConfigured: isRazorpayConfigured(),
      webhookSecretConfigured: isRazorpayWebhookSecretConfigured(),
      webhookPath: '/api/v1/payments/webhook',
      supportedEvents: [
        'payment.captured',
        'payment.failed',
        'order.paid',
        'refund.created',
        'refund.processed',
        'refund.failed',
      ],
    },
  });
});

adminRouter.post(
  '/payments/sync-pending',
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      if (!isRazorpayConfigured()) {
        res.status(503).json({
          success: false,
          message:
            'Razorpay API keys (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server.',
        });
        return;
      }

      const pending = await Payment.find({
        status: 'created',
        razorpayOrderId: { $regex: '^order_' },
      })
        .sort({ createdAt: -1 })
        .limit(50)
        .select('_id')
        .lean();

      let checked = 0;
      let updatedToPaid = 0;
      let updatedToFailed = 0;
      let updatedToRefunded = 0;
      let errors = 0;

      for (const row of pending) {
        checked += 1;
        try {
          const result = await syncPaymentWithRazorpay(
            row._id.toString(),
            req.user!.id,
            req.requestId
          );
          if (result.synced && result.changed) {
            if (result.newStatus === 'paid') updatedToPaid += 1;
            else if (result.newStatus === 'failed') updatedToFailed += 1;
            else if (result.newStatus === 'refunded') updatedToRefunded += 1;
          }
        } catch {
          errors += 1;
        }
      }

      res.json({
        success: true,
        message: `Synced ${checked} pending payment(s): ${updatedToPaid} paid, ${updatedToFailed} failed, ${updatedToRefunded} refunded${
          errors > 0 ? `, ${errors} could not be fetched` : ''
        }.`,
        data: { checked, updatedToPaid, updatedToFailed, updatedToRefunded, errors },
      });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/payments/:id/sync',
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const result = await syncPaymentWithRazorpay(
        String(req.params.id),
        req.user!.id,
        req.requestId
      );
      if (!result.found) {
        res.status(404).json({ success: false, message: 'Payment not found' });
        return;
      }
      if (!result.synced) {
        res.status(503).json({ success: false, message: result.reason });
        return;
      }
      res.json({
        success: true,
        message: result.changed
          ? `Payment status updated from ${result.prevStatus} to ${result.newStatus}.`
          : `Status verified with Razorpay: ${result.newStatus} (${result.gatewayStatus}).`,
        data: result.payment,
      });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/payments/:id/status',
  requirePermission(PERMISSIONS.MANAGE_PAYMENTS),
  async (req: AuthenticatedRequest & RequestWithId, res, next) => {
    try {
      const parsed = z
        .object({
          status: z.enum(['paid', 'failed', 'created', 'refunded']),
          reason: z.string().trim().min(3, 'Reason is required for manual status updates').max(500),
          razorpayPaymentId: z.string().trim().max(120).optional(),
        })
        .parse(req.body);

      const payment = await Payment.findById(req.params.id);
      if (!payment) {
        res.status(404).json({ success: false, message: 'Payment not found' });
        return;
      }

      const prevStatus = payment.status;
      const now = new Date();
      payment.status = parsed.status;
      payment.lastSyncedAt = now;
      if (parsed.razorpayPaymentId) {
        payment.razorpayPaymentId = parsed.razorpayPaymentId;
      }

      if (parsed.status === 'paid') {
        payment.paidAt = payment.paidAt || now;
        payment.failureCode = undefined;
        payment.failureReason = undefined;
        payment.failedAt = undefined;
        payment.cancelledByUser = false;
        payment.gatewayStatus = 'manual_paid';
      } else if (parsed.status === 'failed') {
        payment.failedAt = payment.failedAt || now;
        payment.failureCode = 'ADMIN_MARKED_FAILED';
        payment.failureReason = parsed.reason;
        payment.gatewayStatus = 'manual_failed';
      } else if (parsed.status === 'refunded') {
        payment.refundStatus = 'refund_processed';
        payment.refundProcessedAt = payment.refundProcessedAt || now;
        payment.gatewayStatus = 'manual_refunded';
      } else {
        payment.gatewayStatus = 'created';
      }

      await payment.save();

      if (parsed.status === 'paid' && prevStatus !== 'paid') {
        await fulfillPaidOrder(payment.id, req.user!.id, req.requestId);
      }

      await recordAuditLog({
        actorId: req.user!.id,
        action: 'PAYMENT_STATUS_MANUALLY_UPDATED',
        targetType: 'Payment',
        targetId: payment.id,
        requestId: req.requestId,
        reason: parsed.reason,
        metadata: {
          fromStatus: prevStatus,
          toStatus: parsed.status,
          razorpayPaymentId: payment.razorpayPaymentId,
        },
      });

      res.json({
        success: true,
        message: `Payment marked as ${parsed.status}.`,
        data: payment,
      });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/subscriptions', async (_req, res, next) => {
  try {
    const data = await Subscription.find()
      .populate('userId', 'fullName email')
      .populate('companyId', 'name')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, message: 'Subscriptions fetched', data });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/applications', async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status).trim() : '';
    const q = req.query.q ? String(req.query.q).trim().toLowerCase() : '';
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';
    const filter: Record<string, unknown> = {};
    if (status && status !== 'all') {
      filter.status = status;
    }
    if (startDate || endDate) {
      const range: Record<string, Date> = {};
      if (startDate) {
        const d = new Date(startDate);
        if (!Number.isNaN(d.getTime())) {
          d.setHours(0, 0, 0, 0);
          range.$gte = d;
        }
      }
      if (endDate) {
        const d = new Date(endDate);
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          range.$lte = d;
        }
      }
      if (Object.keys(range).length > 0) filter.createdAt = range;
    }

    const [raw, statusBuckets] = await Promise.all([
      ApplicationModel.find(filter)
        .populate('candidateId', 'fullName email phone')
        .populate('jobId', 'title location jobType category classification salaryMin salaryMax')
        .populate('companyId', 'name logoUrl')
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),
      ApplicationModel.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const statusCounts: Record<string, number> = {};
    let totalAll = 0;
    for (const row of statusBuckets as Array<{ _id?: string; count: number }>) {
      const key = String(row._id || 'unknown');
      statusCounts[key] = row.count;
      totalAll += row.count;
    }

    const filtered = q
      ? raw.filter((app) => {
          const cand = app.candidateId as { fullName?: string; email?: string; phone?: string } | null;
          const job = app.jobId as { title?: string; location?: string; category?: string } | null;
          const comp = app.companyId as { name?: string } | null;
          return [
            app.applicationCode,
            app.applicantSnapshot?.fullName,
            app.applicantSnapshot?.email,
            app.applicantSnapshot?.phone,
            cand?.fullName,
            cand?.email,
            cand?.phone,
            job?.title,
            job?.location,
            job?.category,
            comp?.name,
          ]
            .filter(Boolean)
            .some((val) => String(val).toLowerCase().includes(q));
        })
      : raw;

    res.json({
      success: true,
      message: 'Applications fetched',
      data: filtered,
      meta: {
        totalAll,
        statusCounts,
      },
    });
  } catch (err) {
    next(err);
  }
});
