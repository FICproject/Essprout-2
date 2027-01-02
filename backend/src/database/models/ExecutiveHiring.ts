import mongoose, { Schema, type Document } from 'mongoose';

export type ExecutiveMandateStatus =
  | 'submitted'
  | 'under_review'
  | 'searching'
  | 'cvs_delivered'
  | 'interviewing'
  | 'hired'
  | 'on_hold'
  | 'closed';

export type ExecutiveQuoteStatus = 'pending' | 'quoted' | 'accepted';

export type ExecutiveDeliveryStatus = 'draft' | 'delivered' | 'withdrawn';

export type ExecutiveEmployerFeedbackStatus =
  | 'pending_review'
  | 'shortlisted'
  | 'interview_requested'
  | 'on_hold'
  | 'rejected'
  | 'hired';

export interface IExecutiveDocAttachment {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface IExecutiveStatusHistory {
  fromStatus?: string;
  toStatus: string;
  note?: string;
  actorId: mongoose.Types.ObjectId;
  actorRole: string;
  actorName?: string;
  changedAt: Date;
}

export interface IExecutiveHiringRequest extends Document {
  referenceCode: string;
  companyId: mongoose.Types.ObjectId;
  requestedByUserId: mongoose.Types.ObjectId;
  assignedAdminId?: mongoose.Types.ObjectId;

  // Role & Mandate
  roleTitle: string;
  department?: string;
  seniorityLevel: string;
  openings: number;
  workLocation: string;
  workMode: 'On-site' | 'Hybrid' | 'Remote';
  relocationAllowed: boolean;
  expectedJoiningTimeline?: string;

  // Experience & Leadership Scope
  minTotalExpYears: number;
  maxTotalExpYears: number;
  minLeadershipExpYears?: number;
  teamSizeManaged?: string;
  pnlResponsibility?: string;
  preferredIndustries: string[];
  currentDesignationLevel?: string;

  // Compensation & Fee Terms
  minAnnualCTCINR: number;
  maxAnnualCTCINR: number;
  variableOrEquityNotes?: string;
  feePercentMin: number;
  feePercentMax: number;
  agreedFeePercent?: number;
  gstPercent: number;
  quoteStatus: ExecutiveQuoteStatus;
  quoteNotes?: string;

  // Achievements & Criteria
  mustHaveAchievements: string[];
  leadershipCompetencies: string[];
  qualifications?: string;
  certifications?: string;
  noticePeriodPreference?: string;
  languages: string[];

  // Preferences & Confidentiality
  genderPreference: 'any' | 'male' | 'female' | 'other';
  genderPreferenceNote?: string;
  ageRangeMin?: number;
  ageRangeMax?: number;
  isConfidential: boolean;
  jdDocument?: IExecutiveDocAttachment;
  additionalRemarks?: string;

  // Workflow & Billing
  status: ExecutiveMandateStatus;
  internalAdminNotes?: string;
  statusHistory: IExecutiveStatusHistory[];
  hiredCandidateId?: mongoose.Types.ObjectId;
  finalAnnualCTCINR?: number;
  invoiceId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ExecutiveDocAttachmentSchema = new Schema<IExecutiveDocAttachment>(
  {
    key: { type: String, required: true, trim: true },
    fileName: { type: String, required: true, trim: true },
    mimeType: { type: String, default: 'application/pdf' },
    sizeBytes: { type: Number },
  },
  { _id: false }
);

const ExecutiveStatusHistorySchema = new Schema<IExecutiveStatusHistory>(
  {
    fromStatus: { type: String },
    toStatus: { type: String, required: true },
    note: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, required: true },
    actorName: { type: String, trim: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ExecutiveHiringRequestSchema = new Schema<IExecutiveHiringRequest>(
  {
    referenceCode: { type: String, required: true, unique: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    requestedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assignedAdminId: { type: Schema.Types.ObjectId, ref: 'User' },

    roleTitle: { type: String, required: true, trim: true },
    department: { type: String, trim: true },
    seniorityLevel: { type: String, default: 'CXO / Director', trim: true },
    openings: { type: Number, default: 1, min: 1 },
    workLocation: { type: String, required: true, trim: true },
    workMode: { type: String, enum: ['On-site', 'Hybrid', 'Remote'], default: 'On-site' },
    relocationAllowed: { type: Boolean, default: false },
    expectedJoiningTimeline: { type: String, trim: true },

    minTotalExpYears: { type: Number, required: true, min: 0 },
    maxTotalExpYears: { type: Number, required: true, min: 0 },
    minLeadershipExpYears: { type: Number, min: 0 },
    teamSizeManaged: { type: String, trim: true },
    pnlResponsibility: { type: String, trim: true },
    preferredIndustries: [{ type: String, trim: true }],
    currentDesignationLevel: { type: String, trim: true },

    minAnnualCTCINR: { type: Number, required: true, min: 0 },
    maxAnnualCTCINR: { type: Number, required: true, min: 0 },
    variableOrEquityNotes: { type: String, trim: true },
    feePercentMin: { type: Number, default: 10, min: 0, max: 100 },
    feePercentMax: { type: Number, default: 12, min: 0, max: 100 },
    agreedFeePercent: { type: Number, min: 0, max: 100 },
    gstPercent: { type: Number, default: 18, min: 0, max: 28 },
    quoteStatus: {
      type: String,
      enum: ['pending', 'quoted', 'accepted'],
      default: 'pending',
    },
    quoteNotes: { type: String, trim: true },

    mustHaveAchievements: [{ type: String, trim: true }],
    leadershipCompetencies: [{ type: String, trim: true }],
    qualifications: { type: String, trim: true },
    certifications: { type: String, trim: true },
    noticePeriodPreference: { type: String, trim: true },
    languages: [{ type: String, trim: true }],

    genderPreference: {
      type: String,
      enum: ['any', 'male', 'female', 'other'],
      default: 'any',
    },
    genderPreferenceNote: { type: String, trim: true },
    ageRangeMin: { type: Number, min: 18, max: 90 },
    ageRangeMax: { type: Number, min: 18, max: 90 },
    isConfidential: { type: Boolean, default: false },
    jdDocument: { type: ExecutiveDocAttachmentSchema },
    additionalRemarks: { type: String, trim: true },

    status: {
      type: String,
      enum: [
        'submitted',
        'under_review',
        'searching',
        'cvs_delivered',
        'interviewing',
        'hired',
        'on_hold',
        'closed',
      ],
      default: 'submitted',
      index: true,
    },
    internalAdminNotes: { type: String, trim: true },
    statusHistory: [ExecutiveStatusHistorySchema],
    hiredCandidateId: { type: Schema.Types.ObjectId, ref: 'ExecutiveHiringCandidate' },
    finalAnnualCTCINR: { type: Number, min: 0 },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'EmployerInvoice' },
  },
  { timestamps: true }
);

export const ExecutiveHiringRequestModel = mongoose.model<IExecutiveHiringRequest>(
  'ExecutiveHiringRequest',
  ExecutiveHiringRequestSchema
);

export interface IExecutiveHiringCandidate extends Document {
  requestId: mongoose.Types.ObjectId;
  companyId: mongoose.Types.ObjectId;
  sourceLeadId?: mongoose.Types.ObjectId;

  fullName: string;
  anonymizedLabel: string;
  email?: string;
  phone?: string;
  currentTitle: string;
  currentCompany?: string;
  location?: string;
  totalExpYears: number;
  currentCTCINR?: number;
  expectedCTCINR?: number;
  noticePeriod?: string;
  qualification?: string;
  keyAchievements: string[];
  adminSummary?: string;
  cvDocument?: IExecutiveDocAttachment;

  deliveryStatus: ExecutiveDeliveryStatus;
  maskContactDetails: boolean;
  deliveredAt?: Date;
  curatedByUserId: mongoose.Types.ObjectId;

  employerStatus: ExecutiveEmployerFeedbackStatus;
  employerFeedback?: string;
  preferredInterviewDate?: string;
  feedbackUpdatedAt?: Date;
  finalAnnualCTCINR?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ExecutiveHiringCandidateSchema = new Schema<IExecutiveHiringCandidate>(
  {
    requestId: {
      type: Schema.Types.ObjectId,
      ref: 'ExecutiveHiringRequest',
      required: true,
      index: true,
    },
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    sourceLeadId: { type: Schema.Types.ObjectId, ref: 'CandidateLead' },

    fullName: { type: String, required: true, trim: true },
    anonymizedLabel: { type: String, default: 'Executive Profile', trim: true },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    currentTitle: { type: String, required: true, trim: true },
    currentCompany: { type: String, trim: true },
    location: { type: String, trim: true },
    totalExpYears: { type: Number, default: 0, min: 0 },
    currentCTCINR: { type: Number, min: 0 },
    expectedCTCINR: { type: Number, min: 0 },
    noticePeriod: { type: String, trim: true },
    qualification: { type: String, trim: true },
    keyAchievements: [{ type: String, trim: true }],
    adminSummary: { type: String, trim: true },
    cvDocument: { type: ExecutiveDocAttachmentSchema },

    deliveryStatus: {
      type: String,
      enum: ['draft', 'delivered', 'withdrawn'],
      default: 'draft',
      index: true,
    },
    maskContactDetails: { type: Boolean, default: true },
    deliveredAt: { type: Date },
    curatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    employerStatus: {
      type: String,
      enum: [
        'pending_review',
        'shortlisted',
        'interview_requested',
        'on_hold',
        'rejected',
        'hired',
      ],
      default: 'pending_review',
      index: true,
    },
    employerFeedback: { type: String, trim: true },
    preferredInterviewDate: { type: String, trim: true },
    feedbackUpdatedAt: { type: Date },
    finalAnnualCTCINR: { type: Number, min: 0 },
  },
  { timestamps: true }
);

export const ExecutiveHiringCandidateModel = mongoose.model<IExecutiveHiringCandidate>(
  'ExecutiveHiringCandidate',
  ExecutiveHiringCandidateSchema
);
