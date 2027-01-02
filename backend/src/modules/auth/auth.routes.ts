import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  forgotPasswordSchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
} from '@essprout/schemas';
import { getRolePermissions } from '@essprout/permissions';
import { normalizeIndianPhone } from '@essprout/utils';
import { UserModel } from '../../database/models/User.js';
import { OtpLogModel, RoleModel, SessionModel, UserRoleModel } from '../../database/models/Identity.js';
import { CandidateProfile } from '../../database/models/CandidateProfile.js';
import { CompanyModel } from '../../database/models/Company.js';
import { EmployerUserModel } from '../../database/models/EmployerExtras.js';
import { Payment } from '../../database/models/Payment.js';
import { Subscription, SubscriptionPlan } from '../../database/models/Subscription.js';
import { env } from '../../config/env.js';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import type { RequestWithId } from '../../middleware/requestId.middleware.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { dispatchNotification } from '../../services/notification.service.js';
import { resolveUserSecurityContext } from '../../services/rbac.service.js';

export const authRouter = Router();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function issueTokens(user: {
  id: string;
  role: string;
  companyId?: { toString(): string } | string;
}) {
  const accessToken = jwt.sign(
    { sub: user.id, role: user.role, companyId: user.companyId?.toString() },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
  const refreshToken = jwt.sign(
    { sub: user.id, jti: crypto.randomUUID() },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
  return { accessToken, refreshToken };
}

authRouter.post('/register', async (req: RequestWithId, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    if (!parsed.termsAccepted || !parsed.privacyAccepted) {
      res.status(400).json({
        success: false,
        message: 'Terms of Service and Privacy Policy acceptance are required',
      });
      return;
    }

    const existing = await UserModel.findOne({ email: parsed.email.toLowerCase() });
    if (existing) {
      res.status(409).json({ success: false, message: 'Email already registered' });
      return;
    }

    const normalizedPhone = normalizeIndianPhone(parsed.phone);
    if (parsed.role === 'company_owner') {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');
      const companyPhoneRaw = str(b.companyContactNumber);
      if (companyPhoneRaw && !/^[6-9]\d{9}$/.test(companyPhoneRaw.replace(/^\+?91/, '').replace(/\D/g, ''))) {
        res.status(400).json({
          success: false,
          message: 'Company contact number must be a valid 10-digit Indian mobile starting with 6–9.',
        });
        return;
      }
      const gstRaw = str(b.gstNumber).toUpperCase();
      if (gstRaw && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstRaw)) {
        res.status(400).json({
          success: false,
          message: 'Invalid GSTIN format. Expected 15 characters (e.g. 33ABCDE1234F1Z5).',
        });
        return;
      }
      const panRaw = str(b.panNumber).toUpperCase();
      if (b.fullRegistration && !panRaw) {
        res.status(400).json({
          success: false,
          message: 'PAN Number is required (10 characters, e.g. ABCDE1234F).',
        });
        return;
      }
      if (panRaw && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panRaw)) {
        res.status(400).json({
          success: false,
          message: 'Invalid PAN Number format. Expected 10 characters (e.g. ABCDE1234F).',
        });
        return;
      }
      const aadhaarRaw = str(b.aadhaarNumber).replace(/\D/g, '');
      if (b.fullRegistration && !aadhaarRaw) {
        res.status(400).json({
          success: false,
          message: 'Aadhaar Number is required (12 digits, e.g. 234567890123).',
        });
        return;
      }
      if (aadhaarRaw && !/^\d{12}$/.test(aadhaarRaw)) {
        res.status(400).json({
          success: false,
          message: 'Invalid Aadhaar Number format. Expected exactly 12 digits (e.g. 234567890123).',
        });
        return;
      }
      const cinRaw = str(b.registrationNumber).toUpperCase();
      if (cinRaw && !/^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/.test(cinRaw)) {
        res.status(400).json({
          success: false,
          message: 'Invalid CIN format. Expected exactly 21 characters (e.g. U12345TN2020PTC123456).',
        });
        return;
      }
      const tanRaw = str(b.tanNumber).toUpperCase();
      if (tanRaw && !/^[A-Z]{4}[0-9]{5}[A-Z]$/.test(tanRaw)) {
        res.status(400).json({
          success: false,
          message: 'Invalid TAN Number format. Expected 10-character TAN (e.g. ABCD12345E).',
        });
        return;
      }
    }
    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const useMockOtp =
      (env.NODE_ENV !== 'production' || process.env.ENABLE_MOCK_OTP === 'true') &&
      parsed.role === 'candidate';
    const otpCode = useMockOtp ? '123456' : String(crypto.randomInt(100000, 999999));
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const user = await UserModel.create({
      fullName: parsed.fullName,
      email: parsed.email.toLowerCase(),
      phone: normalizedPhone,
      passwordHash,
      role: parsed.role,
      designation: parsed.designation,
      isVerified: false,
      otpCode: hashToken(otpCode),
      otpExpiresAt,
      otpAttempts: 0,
      consents: {
        termsAccepted: parsed.termsAccepted,
        privacyAccepted: parsed.privacyAccepted,
        communicationConsent: parsed.communicationConsent,
        acceptedAt: new Date(),
      },
    });

    const [roleDoc] = await Promise.all([
      RoleModel.findOne({ code: parsed.role }).select('_id').lean(),
      OtpLogModel.create({
        userId: user._id,
        email: user.email,
        phone: user.phone,
        channel: 'dual',
        purpose: 'registration',
        status: 'sent',
        expiresAt: otpExpiresAt,
      }),
      parsed.role === 'candidate'
        ? CandidateProfile.create({
            userId: user._id,
            skills: [],
            preferredLocations: [],
          })
        : Promise.resolve(null),
    ]);

    if (roleDoc) {
      await UserRoleModel.create({
        userId: user._id,
        roleId: roleDoc._id,
        roleCode: parsed.role,
      });
    }

    if (parsed.role === 'company_owner' && parsed.companyName) {
      const b = req.body ?? {};
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
      const logoUrl = str(b.logoUrl);
      const city = str(b.city);
      const state = str(b.state);
      const fullAddress = [str(b.doorBuilding), str(b.streetAddress), city, state, str(b.country), str(b.pinCode)]
        .filter(Boolean)
        .join(', ');
      const company = await CompanyModel.create({
        name: parsed.companyName,
        legalName: parsed.companyName,
        displayName: parsed.companyName,
        email: str(b.officialCompanyEmail) || user.email,
        phone: str(b.companyContactNumber) || user.phone || normalizedPhone,
        industry: str(b.industry) || 'General',
        location: city || state || 'India',
        logoUrl,
        cinOrLlpin: str(b.registrationNumber)?.toUpperCase(),
        gstin: str(b.gstNumber)?.toUpperCase(),
        pan: str(b.panNumber)?.toUpperCase(),
        aadhaarNumber: str(b.aadhaarNumber)?.replace(/\D/g, '') || undefined,
        tan: str(b.tanNumber)?.toUpperCase(),
        businessType: str(b.companyType),
        website: str(b.website),
        yearOfEstablishment: b.yearOfEstablishment ? Number(b.yearOfEstablishment) : undefined,
        size: str(b.companySize),
        description: str(b.description),
        aboutCompany: str(b.aboutCompany),
        linkedinUrl: str(b.linkedinUrl),
        contactPersonName: parsed.fullName,
        contactPersonDesignation: str(b.ownerDesignation),
        contactPersonEmail: user.email,
        contactPersonPhone: user.phone ?? normalizedPhone,
        country: str(b.country) || 'India',
        state,
        district: str(b.district),
        city,
        areaStreet: [str(b.doorBuilding), str(b.streetAddress)].filter(Boolean).join(', ') || undefined,
        pinCode: str(b.pinCode),
        address: fullAddress || undefined,
        documents: Array.isArray(b.verificationDocuments)
          ? b.verificationDocuments
              .filter((d: any) => d && typeof d.fileName === 'string' && typeof d.dataUrl === 'string')
              .map((d: any) => ({
                docType: d.docType || 'other',
                fileName: d.fileName,
                url: d.dataUrl,
                s3Key: d.dataUrl,
              }))
          : [],
        profileStatus: b.fullRegistration ? 'completed' : 'incomplete',
        profileCompletionPercent: b.fullRegistration ? 100 : 20,
        ownerId: user._id,
        verificationStatus: 'pending',
      });
      user.companyId = company._id;
      await user.save();
      await EmployerUserModel.create({
        companyId: company._id,
        userId: user._id,
        role: 'company_owner',
      });

      const rzpOrderId = str(b.razorpayOrderId);
      const rzpPaymentId = str(b.razorpayPaymentId);
      const selectedPlanCode = str(b.selectedPlanCode);
      if (rzpOrderId || rzpPaymentId) {
        try {
          const paidAt = new Date();
          const planDoc = selectedPlanCode
            ? await SubscriptionPlan.findOne({ code: selectedPlanCode }).lean()
            : null;
          const validityDays = planDoc?.validityDays || 30;
          const endsAt = new Date(paidAt.getTime() + validityDays * 86400000);
          const basePrice = Number(planDoc?.basePriceINR ?? planDoc?.priceMonthlyINR ?? 0);
          const gstPercent = planDoc?.gstApplicable ? Number(planDoc?.gstPercent ?? 18) : 0;
          const gstAmount = Math.round((basePrice * gstPercent) / 100);
          const totalINR = basePrice + gstAmount;
          let payDoc = rzpOrderId
            ? await Payment.findOne({ razorpayOrderId: rzpOrderId })
            : null;
          if (!payDoc && rzpPaymentId) {
            payDoc = await Payment.findOne({ razorpayPaymentId: rzpPaymentId });
          }
          if (payDoc) {
            payDoc.userId = user._id;
            payDoc.companyId = company._id;
            payDoc.userRole = user.role;
            if (rzpPaymentId) payDoc.razorpayPaymentId = rzpPaymentId;
            if (selectedPlanCode && !payDoc.planCode) payDoc.planCode = selectedPlanCode;
            if (planDoc?._id && !payDoc.planId) payDoc.planId = planDoc._id;
            if (planDoc?.name && !payDoc.planName) payDoc.planName = planDoc.name;
            payDoc.status = 'paid';
            payDoc.paidAt = paidAt;
            await payDoc.save();
          } else {
            payDoc = await Payment.create({
              userId: user._id,
              companyId: company._id,
              userRole: user.role,
              planId: planDoc?._id,
              planCode: selectedPlanCode || planDoc?.code,
              planName: planDoc?.name || 'Company Subscription',
              purpose: 'company_subscription',
              amountINR: totalINR,
              currency: 'INR',
              billingCycle: 'monthly',
              validityDays,
              razorpayOrderId: rzpOrderId || `reg_${Date.now()}`,
              razorpayPaymentId: rzpPaymentId,
              invoiceNumber: `ESS-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
              status: 'paid',
              paidAt,
            });
          }

          await Subscription.findOneAndUpdate(
            { paymentId: payDoc._id },
            {
              $setOnInsert: {
                userId: user._id,
                companyId: company._id,
                planId: planDoc?._id ?? payDoc.planId,
                planCode: payDoc.planCode || planDoc?.code || 'EMPLOYER_PLAN',
                billingCycle: payDoc.billingCycle || 'monthly',
                paymentId: payDoc._id,
              },
              $set: {
                status: 'active',
                paymentStatus: 'paid',
                startsAt: paidAt,
                endsAt,
                razorpayOrderId: payDoc.razorpayOrderId,
                razorpayPaymentId: payDoc.razorpayPaymentId,
                invoiceNumber: payDoc.invoiceNumber,
                ...(planDoc
                  ? {
                      planSnapshot: {
                        name: planDoc.name,
                        category: planDoc.category,
                        basePriceINR: basePrice,
                        gstPercent,
                        gstAmountINR: gstAmount,
                        totalPriceINR: payDoc.amountINR,
                        validityDays,
                        features: planDoc.features ?? [],
                      },
                      credits: {
                        jobTotal: planDoc.credits?.jobCredits ?? 0,
                        jobUsed: 0,
                        candidateViewTotal: planDoc.credits?.candidateViews ?? 0,
                        candidateViewUsed: 0,
                        hotJobTotal: planDoc.credits?.hotJobCredits ?? 0,
                        hotJobUsed: 0,
                        leadTotal: planDoc.credits?.leadCredits ?? 0,
                        leadUsed: 0,
                      },
                    }
                  : {}),
              },
            },
            { upsert: true }
          );
        } catch (syncErr) {
          console.error('Registration payment sync failed:', syncErr);
        }
      }
    }

    void recordAuditLog({
      actorId: user.id,
      action: 'USER_REGISTERED',
      targetType: 'User',
      targetId: user.id,
      requestId: req.requestId,
      afterSummary: { role: user.role, termsAccepted: true },
    }).catch(() => {});

    void dispatchNotification({
      userId: user.id,
      eventKey: 'CANDIDATE_REGISTERED',
      title: 'Welcome to ESSPROUT',
      message: `Welcome ${user.fullName}! Your account is registered.`,
      type: 'system',
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Account registered. Please verify your OTP.',
      data: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isVerified: user.isVerified,
        devOtp: otpCode,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/register/candidate', async (req, res, next) => {
  req.body = { ...req.body, role: 'candidate' };
  const handler = authRouter.stack.find((l) => l.route?.path === '/register')?.route?.stack[0]
    ?.handle;
  if (handler) {
    return handler(req, res, next);
  }
  next();
});

authRouter.post('/otp/request', async (req, res, next) => {
  try {
    const parsed = otpRequestSchema.parse(req.body);
    const user = await UserModel.findOne({ email: parsed.email.toLowerCase(), isDeleted: false });
    if (!user) {
      res.status(404).json({ success: false, message: 'Account not found' });
      return;
    }

    const useMockOtp =
      (env.NODE_ENV !== 'production' || process.env.ENABLE_MOCK_OTP === 'true') &&
      user.role === 'candidate';
    const otpCode = useMockOtp ? '123456' : String(crypto.randomInt(100000, 999999));
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    user.otpCode = hashToken(otpCode);
    user.otpExpiresAt = otpExpiresAt;
    user.otpAttempts = 0;
    await user.save();

    await OtpLogModel.create({
      userId: user._id,
      email: user.email,
      phone: user.phone,
      channel: 'dual',
      purpose: 'verification',
      status: 'sent',
      expiresAt: otpExpiresAt,
    });

    res.json({
      success: true,
      message: 'OTP sent to registered email and mobile',
      data: {
        expiresInSeconds: 600,
        devOtp: otpCode,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/otp/verify', async (req: RequestWithId, res, next) => {
  try {
    const parsed = otpVerifySchema.parse(req.body);
    const user = await UserModel.findOne({ email: parsed.email.toLowerCase(), isDeleted: false });
    if (!user || !user.otpCode || !user.otpExpiresAt) {
      res.status(400).json({ success: false, message: 'No active OTP found' });
      return;
    }
    if (user.otpAttempts >= 5) {
      res.status(429).json({ success: false, message: 'Too many OTP attempts. Request a new OTP.' });
      return;
    }
    if (user.otpExpiresAt.getTime() < Date.now()) {
      res.status(400).json({ success: false, message: 'OTP has expired' });
      return;
    }
    if (hashToken(parsed.otp) !== user.otpCode) {
      user.otpAttempts += 1;
      await user.save();
      res.status(400).json({ success: false, message: 'Invalid OTP' });
      return;
    }

    user.isVerified = true;
    user.otpCode = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    await user.save();

    await OtpLogModel.findOneAndUpdate(
      { userId: user._id, status: 'sent' },
      { status: 'verified' },
      { sort: { createdAt: -1 } }
    );

    await recordAuditLog({
      actorId: user.id,
      action: 'USER_OTP_VERIFIED',
      targetType: 'User',
      targetId: user.id,
      requestId: req.requestId,
    });

    res.json({
      success: true,
      message: 'OTP verified successfully',
      data: { id: user.id, isVerified: user.isVerified },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', async (req, res, next) => {
  try {
    const parsed = forgotPasswordSchema.parse(req.body);
    const user = await UserModel.findOne({ email: parsed.email.toLowerCase(), isDeleted: false });
    if (!user) {
      res.json({ success: true, message: 'If an account exists, a recovery OTP has been sent.' });
      return;
    }

    const useMockOtp =
      (env.NODE_ENV !== 'production' || process.env.ENABLE_MOCK_OTP === 'true') &&
      user.role === 'candidate';
    const otpCode = useMockOtp ? '123456' : String(crypto.randomInt(100000, 999999));
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    user.otpCode = hashToken(otpCode);
    user.otpExpiresAt = otpExpiresAt;
    user.otpAttempts = 0;
    await user.save();

    await OtpLogModel.create({
      userId: user._id,
      email: user.email,
      phone: user.phone,
      channel: 'email',
      purpose: 'password_reset',
      status: 'sent',
      expiresAt: otpExpiresAt,
    });

    res.json({
      success: true,
      message: 'Password recovery OTP sent.',
      data: { devOtp: otpCode },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', async (req: RequestWithId, res, next) => {
  try {
    const parsed = resetPasswordSchema.parse(req.body);
    const user = await UserModel.findOne({ email: parsed.email.toLowerCase(), isDeleted: false });
    if (!user || !user.otpCode || !user.otpExpiresAt || user.otpExpiresAt.getTime() < Date.now()) {
      res.status(400).json({ success: false, message: 'Invalid or expired recovery OTP' });
      return;
    }
    if (hashToken(parsed.otp) !== user.otpCode) {
      user.otpAttempts += 1;
      await user.save();
      res.status(400).json({ success: false, message: 'Invalid recovery OTP' });
      return;
    }

    user.passwordHash = await bcrypt.hash(parsed.newPassword, 12);
    user.otpCode = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    user.refreshTokenHash = undefined;
    await user.save();

    await SessionModel.updateMany(
      { userId: user._id, isRevoked: false },
      { isRevoked: true, revokedAt: new Date() }
    );

    await recordAuditLog({
      actorId: user.id,
      action: 'USER_PASSWORD_RESET',
      targetType: 'User',
      targetId: user.id,
      requestId: req.requestId,
    });

    res.json({ success: true, message: 'Password updated. Please sign in with your new password.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req: RequestWithId, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const exactEmail = parsed.email.trim();
    const user = await UserModel.findOne({ email: exactEmail, isDeleted: false });
    if (!user || user.email !== exactEmail || !(await bcrypt.compare(parsed.password, user.passwordHash))) {
      res.status(401).json({ success: false, message: 'Invalid credentials' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_SUSPENDED',
        message: 'Account is suspended or inactive. Contact an administrator.',
      });
      return;
    }

    if (!user.isVerified) {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_UNVERIFIED',
        message: 'Account is not verified. Please verify your OTP.',
      });
      return;
    }

    if (
      user.companyId &&
      ['company_owner', 'employer_hr', 'recruitment_manager'].includes(user.role)
    ) {
      const company = await CompanyModel.findById(user.companyId)
        .select('verificationStatus verificationReason')
        .lean();
      if (!company || company.verificationStatus !== 'approved') {
        if (company?.verificationStatus === 'rejected') {
          res.status(403).json({
            success: false,
            code: 'COMPANY_REJECTED',
            message: `Your company registration was rejected${company.verificationReason ? `: ${company.verificationReason}` : '.'}`,
          });
          return;
        }
        res.status(403).json({
          success: false,
          code: 'COMPANY_PENDING_APPROVAL',
          message:
            'Your company registration is pending admin approval. You will be able to log in once your account is approved.',
        });
        return;
      }
    }

    const { accessToken, refreshToken } = issueTokens({
      id: user.id,
      role: user.role,
      companyId: user.companyId,
    });
    const refreshHash = hashToken(refreshToken);
    user.refreshTokenHash = refreshHash;
    user.lastLoginAt = new Date();
    const [, , securityContext] = await Promise.all([
      user.save(),
      SessionModel.create({
        userId: user._id,
        refreshTokenHash: refreshHash,
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      }),
      resolveUserSecurityContext({
        id: user.id,
        role: user.role,
        companyId: user.companyId,
      }),
    ]);

    void recordAuditLog({
      actorId: user.id,
      action: 'USER_LOGGED_IN',
      targetType: 'User',
      targetId: user.id,
      requestId: req.requestId,
      afterSummary: { role: user.role, portal: securityContext.portal },
    }).catch(() => {});

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          roles: securityContext.roles,
          permissions: securityContext.permissions,
          userType: securityContext.userType,
          portal: securityContext.portal,
          dashboardRoute: securityContext.dashboardRoute,
          employeeScope: securityContext.employeeScope,
          companyId: user.companyId?.toString(),
          branchId: user.branchId?.toString(),
          assignedBranchIds: (user.assignedBranchIds ?? []).map((b) => b.toString()),
          isVerified: user.isVerified,
          isActive: user.isActive,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const parsed = refreshTokenSchema.parse(req.body);
    let payload: { sub: string };
    try {
      payload = jwt.verify(parsed.refreshToken, env.JWT_REFRESH_SECRET) as { sub: string };
    } catch {
      res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
      return;
    }

    const oldHash = hashToken(parsed.refreshToken);
    const session = await SessionModel.findOne({
      userId: payload.sub,
      refreshTokenHash: oldHash,
      isRevoked: false,
    });
    const user = await UserModel.findOne({
      _id: payload.sub,
      isDeleted: false,
      isActive: true,
      isVerified: true,
    });
    if (!user || !session || session.expiresAt.getTime() < Date.now()) {
      res.status(401).json({ success: false, message: 'Refresh token revoked or invalid' });
      return;
    }

    const { accessToken, refreshToken } = issueTokens({
      id: user.id,
      role: user.role,
      companyId: user.companyId,
    });
    const newHash = hashToken(refreshToken);
    session.isRevoked = true;
    session.revokedAt = new Date();
    await session.save();

    await SessionModel.create({
      userId: user._id,
      refreshTokenHash: newHash,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    user.refreshTokenHash = newHash;
    await user.save();

    res.json({
      success: true,
      message: 'Token refreshed',
      data: { accessToken, refreshToken },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticate, async (req: AuthenticatedRequest & RequestWithId, res, next) => {
  try {
    await UserModel.findByIdAndUpdate(req.user!.id, { $unset: { refreshTokenHash: 1 } });
    await SessionModel.updateMany(
      { userId: req.user!.id, isRevoked: false },
      { isRevoked: true, revokedAt: new Date() }
    );
    await recordAuditLog({
      actorId: req.user!.id,
      action: 'USER_LOGGED_OUT',
      targetType: 'User',
      targetId: req.user!.id,
      requestId: req.requestId,
    });
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await UserModel.findOne({ _id: req.user!.id, isDeleted: false })
      .select('-passwordHash -refreshTokenHash -otpCode')
      .lean();
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const securityContext = await resolveUserSecurityContext({
      id: user._id.toString(),
      role: user.role,
      companyId: user.companyId,
    });
    res.json({
      success: true,
      message: 'Current user fetched',
      data: {
        id: user._id.toString(),
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        roles: securityContext.roles,
        permissions: securityContext.permissions,
        userType: securityContext.userType,
        portal: securityContext.portal,
        dashboardRoute: securityContext.dashboardRoute,
        employeeScope: securityContext.employeeScope,
        companyId: user.companyId?.toString(),
        branchId: user.branchId?.toString(),
        assignedBranchIds: (user.assignedBranchIds ?? []).map((b) => b.toString()),
        isVerified: user.isVerified,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});
