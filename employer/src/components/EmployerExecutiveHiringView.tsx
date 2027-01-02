import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Download,
  Eye,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatINR } from '@essprout/utils';
import { employerApi } from '../lib/api';

type MandateStatus =
  | 'submitted'
  | 'under_review'
  | 'searching'
  | 'cvs_delivered'
  | 'interviewing'
  | 'hired'
  | 'on_hold'
  | 'closed';

type EmployerFeedbackStatus =
  | 'pending_review'
  | 'shortlisted'
  | 'interview_requested'
  | 'on_hold'
  | 'rejected'
  | 'hired';

interface DocAttachment {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
}

interface InvoiceSummary {
  _id: string;
  invoiceNumber: string;
  subtotalINR: number;
  gstINR: number;
  totalINR: number;
  paidINR?: number;
  status: string;
  dueDate?: string;
  createdAt?: string;
  lines?: Array<{ description: string; amountINR: number }>;
}

interface ExecutiveMandate {
  _id: string;
  referenceCode: string;
  roleTitle: string;
  department?: string;
  seniorityLevel: string;
  openings: number;
  workLocation: string;
  workMode: 'On-site' | 'Hybrid' | 'Remote';
  relocationAllowed: boolean;
  expectedJoiningTimeline?: string;
  minTotalExpYears: number;
  maxTotalExpYears: number;
  minLeadershipExpYears?: number;
  teamSizeManaged?: string;
  pnlResponsibility?: string;
  preferredIndustries: string[];
  currentDesignationLevel?: string;
  minAnnualCTCINR: number;
  maxAnnualCTCINR: number;
  variableOrEquityNotes?: string;
  feePercentMin: number;
  feePercentMax: number;
  agreedFeePercent?: number;
  gstPercent: number;
  quoteStatus: 'pending' | 'quoted' | 'accepted';
  quoteNotes?: string;
  mustHaveAchievements: string[];
  leadershipCompetencies: string[];
  qualifications?: string;
  certifications?: string;
  noticePeriodPreference?: string;
  languages: string[];
  genderPreference: 'any' | 'male' | 'female' | 'other';
  genderPreferenceNote?: string;
  ageRangeMin?: number;
  ageRangeMax?: number;
  isConfidential: boolean;
  jdDocument?: DocAttachment;
  additionalRemarks?: string;
  status: MandateStatus;
  statusHistory: Array<{
    fromStatus?: string;
    toStatus: string;
    note?: string;
    actorRole: string;
    actorName?: string;
    changedAt: string;
  }>;
  finalAnnualCTCINR?: number;
  deliveredCount?: number;
  shortlistedCount?: number;
  hiredCount?: number;
  invoice?: InvoiceSummary | null;
  candidates?: ExecutiveCandidate[];
  createdAt: string;
}

interface ExecutiveCandidate {
  _id: string;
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
  cvDocument?: DocAttachment;
  isContactMasked?: boolean;
  deliveredAt?: string;
  employerStatus: EmployerFeedbackStatus;
  employerFeedback?: string;
  preferredInterviewDate?: string;
  feedbackUpdatedAt?: string;
  finalAnnualCTCINR?: number;
}

const ROLE_PRESETS = [
  'CEO',
  'COO',
  'CFO',
  'Branch Manager',
  'VP Sales',
  'Head of HR',
  'General Manager',
  'Plant Head',
];

const SENIORITY_LEVELS = [
  'C-Suite / CXO',
  'President / EVP / SVP',
  'Vice President (VP)',
  'Director / Head of Department',
  'General Manager / Branch Manager',
  'Associate VP / Principal',
];

const STATUS_LABEL: Record<MandateStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  searching: 'In Search',
  cvs_delivered: 'CVs Delivered',
  interviewing: 'Interviewing',
  hired: 'Hired',
  on_hold: 'On Hold',
  closed: 'Closed',
};

const FEEDBACK_LABEL: Record<EmployerFeedbackStatus, string> = {
  pending_review: 'Pending Review',
  shortlisted: 'Shortlisted',
  interview_requested: 'Interview Requested',
  on_hold: 'On Hold',
  rejected: 'Rejected',
  hired: 'Hired',
};

function statusTone(status: string): string {
  switch (status) {
    case 'hired':
    case 'shortlisted':
    case 'cvs_delivered':
    case 'Paid':
      return 'text-[#056B3C]';
    case 'rejected':
    case 'closed':
      return 'text-red-700';
    case 'interviewing':
    case 'interview_requested':
    case 'under_review':
    case 'searching':
      return 'text-[#2C4364]';
    default:
      return 'text-amber-700';
  }
}

function formatLakhs(amountINR: number): string {
  if (!amountINR || amountINR <= 0) return '₹0';
  if (amountINR >= 10000000) {
    const cr = amountINR / 10000000;
    return `₹${Number(cr.toFixed(2))} Cr`;
  }
  if (amountINR >= 100000) {
    const lpa = amountINR / 100000;
    return `₹${Number(lpa.toFixed(2))} LPA`;
  }
  return formatINR(amountINR);
}

const INITIAL_FORM = {
  roleTitle: '',
  department: '',
  seniorityLevel: 'C-Suite / CXO',
  openings: '1',
  workLocation: '',
  workMode: 'On-site' as 'On-site' | 'Hybrid' | 'Remote',
  relocationAllowed: false,
  expectedJoiningTimeline: 'Within 60 Days',
  minTotalExpYears: '',
  maxTotalExpYears: '',
  minLeadershipExpYears: '',
  teamSizeManaged: '',
  pnlResponsibility: '',
  preferredIndustries: '',
  currentDesignationLevel: '',
  minAnnualCTCINR: '',
  maxAnnualCTCINR: '',
  variableOrEquityNotes: '',
  achievementInput: '',
  mustHaveAchievements: [] as string[],
  leadershipCompetencies: '',
  qualifications: '',
  certifications: '',
  noticePeriodPreference: '',
  languages: '',
  genderPreference: 'any' as 'any' | 'male' | 'female' | 'other',
  genderPreferenceNote: '',
  ageRangeMin: '',
  ageRangeMax: '',
  isConfidential: false,
  additionalRemarks: '',
};

export function EmployerExecutiveHiringView() {
  const [mode, setMode] = useState<'list' | 'create' | 'detail'>('list');
  const [mandates, setMandates] = useState<ExecutiveMandate[]>([]);
  const [selectedMandate, setSelectedMandate] = useState<ExecutiveMandate | null>(null);
  const [detailTab, setDetailTab] = useState<'brief' | 'cvs' | 'activity'>('cvs');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Brief form state
  const [form, setForm] = useState(INITIAL_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [jdDoc, setJdDoc] = useState<DocAttachment | null>(null);
  const [uploadingJd, setUploadingJd] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Feedback state
  const [feedbackModal, setFeedbackModal] = useState<{
    candidate: ExecutiveCandidate;
    targetStatus: Exclude<EmployerFeedbackStatus, 'pending_review'>;
    note: string;
    interviewDate: string;
    finalCTC: string;
  } | null>(null);
  const [savingFeedback, setSavingFeedback] = useState(false);

  // In-app document preview modal
  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
  } | null>(null);

  const flash = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  };

  const loadMandates = async () => {
    setLoading(true);
    try {
      const { data } = await employerApi.get('/executive-hiring/requests');
      setMandates(Array.isArray(data?.data) ? data.data : []);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Unable to load executive hiring mandates.';
      flash('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const openMandateDetail = async (id: string, tab: 'brief' | 'cvs' | 'activity' = 'cvs') => {
    try {
      const { data } = await employerApi.get(`/executive-hiring/requests/${id}`);
      setSelectedMandate(data?.data || null);
      setDetailTab(tab);
      setMode('detail');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Unable to load mandate details.';
      flash('error', msg);
    }
  };

  useEffect(() => {
    loadMandates();
  }, []);

  const filteredMandates = useMemo(() => {
    return mandates.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        m.roleTitle.toLowerCase().includes(q) ||
        m.referenceCode.toLowerCase().includes(q) ||
        m.workLocation.toLowerCase().includes(q)
      );
    });
  }, [mandates, statusFilter, search]);

  const handleUploadJd = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      flash('error', 'JD document must be 5 MB or smaller.');
      return;
    }
    setUploadingJd(true);
    try {
      const mimeType = file.type || 'application/pdf';
      const { data } = await employerApi.post('/storage/signed-upload', {
        category: 'company_doc',
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
      });
      const signed = data?.data;
      if (!signed?.url || !signed?.key) throw new Error('Could not obtain upload URL');
      const uploadRes = await fetch(signed.url, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      });
      if (!uploadRes.ok) throw new Error('Upload failed');
      setJdDoc({ key: signed.key, fileName: file.name, mimeType, sizeBytes: file.size });
      flash('success', 'JD document uploaded.');
    } catch {
      flash('error', 'Failed to upload JD document. Use PDF, DOC, DOCX, PNG, or JPG under 5 MB.');
    } finally {
      setUploadingJd(false);
    }
  };

  const openDocument = async (doc: DocAttachment, inline = true) => {
    try {
      const { data } = await employerApi.post('/storage/signed-download', { key: doc.key });
      const baseUrl: string = data?.data?.url;
      if (!baseUrl) throw new Error('Missing download URL');
      const isInlineable =
        inline && (doc.mimeType === 'application/pdf' || doc.mimeType.startsWith('image/'));
      if (isInlineable) {
        const sep = baseUrl.includes('?') ? '&' : '?';
        setPreviewDoc({
          url: `${baseUrl}${sep}inline=1`,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
        });
      } else {
        const a = document.createElement('a');
        a.href = baseUrl;
        a.download = doc.fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch {
      flash('error', 'Could not open document. Please try again.');
    }
  };

  const addAchievement = () => {
    const val = form.achievementInput.trim();
    if (!val) return;
    if (form.mustHaveAchievements.includes(val)) {
      setForm((prev) => ({ ...prev, achievementInput: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      mustHaveAchievements: [...prev.mustHaveAchievements, val],
      achievementInput: '',
    }));
    setFormErrors((prev) => ({ ...prev, mustHaveAchievements: '' }));
  };

  const removeAchievement = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      mustHaveAchievements: prev.mustHaveAchievements.filter((_, i) => i !== idx),
    }));
  };

  const validateBrief = () => {
    const errs: Record<string, string> = {};
    if (form.roleTitle.trim().length < 2) errs.roleTitle = 'Enter the leader role title.';
    if (form.workLocation.trim().length < 2) errs.workLocation = 'Enter the work location.';
    const minExp = Number(form.minTotalExpYears);
    const maxExp = Number(form.maxTotalExpYears);
    if (form.minTotalExpYears === '' || Number.isNaN(minExp) || minExp < 0)
      errs.minTotalExpYears = 'Enter minimum experience.';
    if (form.maxTotalExpYears === '' || Number.isNaN(maxExp) || maxExp < minExp)
      errs.maxTotalExpYears = 'Max experience must be >= min.';
    const minCtc = Number(form.minAnnualCTCINR);
    const maxCtc = Number(form.maxAnnualCTCINR);
    if (form.minAnnualCTCINR === '' || Number.isNaN(minCtc) || minCtc < 0)
      errs.minAnnualCTCINR = 'Enter minimum annual CTC.';
    if (form.maxAnnualCTCINR === '' || Number.isNaN(maxCtc) || maxCtc <= 0 || maxCtc < minCtc)
      errs.maxAnnualCTCINR = 'Max CTC must be >= min CTC.';

    const pendingAch = form.achievementInput.trim();
    const allAch = pendingAch
      ? [...form.mustHaveAchievements, pendingAch]
      : form.mustHaveAchievements;
    if (allAch.length === 0) {
      errs.mustHaveAchievements = 'Add at least one key achievement required for this leader role.';
    }

    if (form.ageRangeMin && form.ageRangeMax && Number(form.ageRangeMax) < Number(form.ageRangeMin)) {
      errs.ageRangeMax = 'Max age must be >= min age.';
    }

    setFormErrors(errs);
    return { valid: Object.keys(errs).length === 0, allAch };
  };

  const handleSubmitBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    const { valid, allAch } = validateBrief();
    if (!valid) return;

    setSubmitting(true);
    try {
      const payload = {
        roleTitle: form.roleTitle.trim(),
        department: form.department.trim() || undefined,
        seniorityLevel: form.seniorityLevel,
        openings: Math.max(1, Number(form.openings || 1)),
        workLocation: form.workLocation.trim(),
        workMode: form.workMode,
        relocationAllowed: form.relocationAllowed,
        expectedJoiningTimeline: form.expectedJoiningTimeline.trim() || undefined,
        minTotalExpYears: Number(form.minTotalExpYears),
        maxTotalExpYears: Number(form.maxTotalExpYears),
        minLeadershipExpYears:
          form.minLeadershipExpYears !== '' ? Number(form.minLeadershipExpYears) : undefined,
        teamSizeManaged: form.teamSizeManaged.trim() || undefined,
        pnlResponsibility: form.pnlResponsibility.trim() || undefined,
        preferredIndustries: form.preferredIndustries
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        currentDesignationLevel: form.currentDesignationLevel.trim() || undefined,
        minAnnualCTCINR: Number(form.minAnnualCTCINR),
        maxAnnualCTCINR: Number(form.maxAnnualCTCINR),
        variableOrEquityNotes: form.variableOrEquityNotes.trim() || undefined,
        mustHaveAchievements: allAch,
        leadershipCompetencies: form.leadershipCompetencies
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        qualifications: form.qualifications.trim() || undefined,
        certifications: form.certifications.trim() || undefined,
        noticePeriodPreference: form.noticePeriodPreference.trim() || undefined,
        languages: form.languages
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        genderPreference: form.genderPreference,
        genderPreferenceNote: form.genderPreferenceNote.trim() || undefined,
        ageRangeMin: form.ageRangeMin ? Number(form.ageRangeMin) : undefined,
        ageRangeMax: form.ageRangeMax ? Number(form.ageRangeMax) : undefined,
        isConfidential: form.isConfidential,
        jdDocument: jdDoc || undefined,
        additionalRemarks: form.additionalRemarks.trim() || undefined,
      };
      const { data } = await employerApi.post('/executive-hiring/requests', payload);
      flash('success', data?.message || 'Executive hiring brief submitted.');
      setForm(INITIAL_FORM);
      setJdDoc(null);
      await loadMandates();
      if (data?.data?._id) {
        await openMandateDetail(data.data._id, 'brief');
      } else {
        setMode('list');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not submit executive hiring brief.';
      flash('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMandate || !feedbackModal) return;
    setSavingFeedback(true);
    try {
      const payload = {
        employerStatus: feedbackModal.targetStatus,
        employerFeedback: feedbackModal.note.trim() || undefined,
        preferredInterviewDate: feedbackModal.interviewDate || undefined,
        finalAnnualCTCINR:
          feedbackModal.targetStatus === 'hired' && feedbackModal.finalCTC
            ? Number(feedbackModal.finalCTC)
            : undefined,
      };
      await employerApi.post(
        `/executive-hiring/requests/${selectedMandate._id}/candidates/${feedbackModal.candidate._id}/feedback`,
        payload
      );
      flash('success', `Feedback saved: ${FEEDBACK_LABEL[feedbackModal.targetStatus]}.`);
      setFeedbackModal(null);
      await openMandateDetail(selectedMandate._id, 'cvs');
      loadMandates();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not save candidate feedback.';
      flash('error', msg);
    } finally {
      setSavingFeedback(false);
    }
  };

  const liveFeeLow = Math.round((Number(form.minAnnualCTCINR || 0) * 10) / 100);
  const liveFeeHigh = Math.round((Number(form.maxAnnualCTCINR || 0) * 12) / 100);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E6E3] pb-5">
        <div className="min-w-0 flex-1">
          {mode !== 'list' && (
            <button
              type="button"
              onClick={() => {
                setMode('list');
                setSelectedMandate(null);
              }}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2C4364] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Mandates
            </button>
          )}
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#151515]">
            {mode === 'create'
              ? 'New Executive Hiring Brief'
              : mode === 'detail' && selectedMandate
              ? selectedMandate.roleTitle
              : 'Executive Hiring'}
          </h1>
          <p className="mt-1 text-sm text-[#5C6460]">
            {mode === 'create'
              ? 'Share your leadership requirements. ESSPROUT curates and delivers executive CVs; professional charges of 10–12% Annual CTC + GST apply only on hire.'
              : mode === 'detail' && selectedMandate
              ? `${selectedMandate.referenceCode} · ${selectedMandate.seniorityLevel} · ${selectedMandate.workLocation}${
                  selectedMandate.isConfidential ? ' · Confidential Search' : ''
                }`
              : 'Request curated leadership candidates for CEO, CXO, Branch Manager, and critical senior roles.'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {mode === 'list' && (
            <>
              <button
                type="button"
                onClick={loadMandates}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => {
                  setForm(INITIAL_FORM);
                  setFormErrors({});
                  setJdDoc(null);
                  setMode('create');
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Hiring Request
              </button>
            </>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`flex w-fit max-w-full items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* LIST VIEW */}
      {mode === 'list' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EAEFF5]/70 p-1">
              {[
                { key: 'all', label: 'All' },
                { key: 'submitted', label: 'Submitted' },
                { key: 'searching', label: 'In Search' },
                { key: 'cvs_delivered', label: 'CVs Delivered' },
                { key: 'interviewing', label: 'Interviewing' },
                { key: 'hired', label: 'Hired' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatusFilter(t.key)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusFilter === t.key
                      ? 'bg-white text-[#151515] shadow-sm'
                      : 'text-[#5C6460] hover:text-[#151515]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5C6460]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search role, reference, city..."
                className="w-full rounded-lg border border-[#E2E6E3] bg-white py-2 pl-8 pr-3 text-xs focus:border-[#2C4364] focus:outline-none"
              />
            </div>
          </div>

          {loading ? (
            <div className="space-y-2 rounded-xl border border-[#E2E6E3] bg-white p-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-lg bg-[#F7F8F6]" />
              ))}
            </div>
          ) : filteredMandates.length === 0 ? (
            <div className="rounded-xl border border-[#E2E6E3] bg-white px-6 py-12 text-center">
              <h2 className="font-serif text-xl font-bold text-[#151515]">
                No Executive Hiring Mandates Yet
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-[#5C6460]">
                Submit a confidential or open leadership brief — our team curates vetted executive CVs for your review. Professional charges (10–12% on Annual CTC + GST) are billed only upon successful hiring.
              </p>
              <button
                type="button"
                onClick={() => {
                  setForm(INITIAL_FORM);
                  setFormErrors({});
                  setJdDoc(null);
                  setMode('create');
                }}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#2C4364] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1F3048]"
              >
                <Plus className="h-4 w-4" />
                Submit First Leadership Brief
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E2E6E3] bg-white">
              <div className="divide-y divide-[#E2E6E3]">
                {filteredMandates.map((m) => (
                  <button
                    key={m._id}
                    type="button"
                    onClick={() => openMandateDetail(m._id, (m.deliveredCount ?? 0) > 0 ? 'cvs' : 'brief')}
                    className="flex w-full flex-col justify-between gap-3 px-5 py-4 text-left transition hover:bg-[#F7F8F6]/70 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif text-lg font-bold text-[#151515]">
                          {m.roleTitle}
                        </span>
                        {m.isConfidential && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6460]">
                            <Lock className="h-3 w-3" />
                            Confidential
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C6460] tabular-nums">
                        <span>{m.referenceCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.workLocation}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {m.minTotalExpYears}–{m.maxTotalExpYears} yrs
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatLakhs(m.minAnnualCTCINR)} – {formatLakhs(m.maxAnnualCTCINR)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{m.deliveredCount ?? 0} CV(s) delivered</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-6 text-right text-xs tabular-nums">
                      <div>
                        <p className="text-[11px] text-[#5C6460]">Fee Terms</p>
                        <p className="font-semibold text-[#151515]">
                          {m.agreedFeePercent != null
                            ? `${m.agreedFeePercent}% + GST`
                            : '10–12% + GST'}
                        </p>
                      </div>
                      <div className="min-w-[92px]">
                        <p className="text-[11px] text-[#5C6460]">Status</p>
                        <p className={`font-semibold ${statusTone(m.status)}`}>
                          {STATUS_LABEL[m.status] || m.status}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE BRIEF FORM */}
      {mode === 'create' && (
        <form
          onSubmit={handleSubmitBrief}
          className="space-y-8 rounded-xl border border-[#E2E6E3] bg-white p-6 sm:p-8"
        >
          {/* 1. Role & Mandate */}
          <section className="space-y-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#151515]">1. Role &amp; Mandate</h2>
              <p className="text-xs text-[#5C6460]">Pick a common leadership role or enter a custom designation.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_PRESETS.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, roleTitle: role }));
                    setFormErrors((prev) => ({ ...prev, roleTitle: '' }));
                  }}
                  className={`whitespace-nowrap rounded-md border px-3 py-1 text-xs font-medium transition ${
                    form.roleTitle === role
                      ? 'border-[#2C4364] bg-[#2C4364] text-white'
                      : 'border-[#E2E6E3] bg-[#F7F8F6] text-[#151515] hover:border-[#2C4364]'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Role Title *</label>
                <input
                  type="text"
                  value={form.roleTitle}
                  onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                  placeholder="e.g. Chief Executive Officer, Branch Manager"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
                {formErrors.roleTitle && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.roleTitle}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Department / Function</label>
                <input
                  type="text"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="e.g. Executive, Sales, Operations"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Seniority Level</label>
                <select
                  value={form.seniorityLevel}
                  onChange={(e) => setForm({ ...form, seniorityLevel: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                >
                  {SENIORITY_LEVELS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Work Location *</label>
                <input
                  type="text"
                  value={form.workLocation}
                  onChange={(e) => setForm({ ...form, workLocation: e.target.value })}
                  placeholder="e.g. Chennai, Bengaluru, Pan India"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
                {formErrors.workLocation && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.workLocation}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Work Mode</label>
                <select
                  value={form.workMode}
                  onChange={(e) =>
                    setForm({ ...form, workMode: e.target.value as 'On-site' | 'Hybrid' | 'Remote' })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                >
                  <option value="On-site">On-site</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Remote">Remote</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">No. of Openings</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={form.openings}
                  onChange={(e) => setForm({ ...form, openings: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Expected Joining Timeline</label>
                <input
                  type="text"
                  value={form.expectedJoiningTimeline}
                  onChange={(e) => setForm({ ...form, expectedJoiningTimeline: e.target.value })}
                  placeholder="e.g. Immediate, 30 Days, 60 Days"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-xs text-[#151515]">
                <input
                  type="checkbox"
                  checked={form.relocationAllowed}
                  onChange={(e) => setForm({ ...form, relocationAllowed: e.target.checked })}
                />
                Open to relocating candidates
              </label>
            </div>
          </section>

          <hr className="border-[#E2E6E3]" />

          {/* 2. Experience & Leadership Scope */}
          <section className="space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#151515]">
              2. Experience &amp; Leadership Scope
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Min Total Experience (yrs) *</label>
                <input
                  type="number"
                  min={0}
                  value={form.minTotalExpYears}
                  onChange={(e) => setForm({ ...form, minTotalExpYears: e.target.value })}
                  placeholder="e.g. 10"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
                {formErrors.minTotalExpYears && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.minTotalExpYears}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Max Total Experience (yrs) *</label>
                <input
                  type="number"
                  min={0}
                  value={form.maxTotalExpYears}
                  onChange={(e) => setForm({ ...form, maxTotalExpYears: e.target.value })}
                  placeholder="e.g. 18"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
                {formErrors.maxTotalExpYears && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.maxTotalExpYears}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Min Leadership Experience (yrs)</label>
                <input
                  type="number"
                  min={0}
                  value={form.minLeadershipExpYears}
                  onChange={(e) => setForm({ ...form, minLeadershipExpYears: e.target.value })}
                  placeholder="e.g. 5"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Team Size Managed</label>
                <input
                  type="text"
                  value={form.teamSizeManaged}
                  onChange={(e) => setForm({ ...form, teamSizeManaged: e.target.value })}
                  placeholder="e.g. 25–100 members"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">P&amp;L / Revenue Responsibility</label>
                <input
                  type="text"
                  value={form.pnlResponsibility}
                  onChange={(e) => setForm({ ...form, pnlResponsibility: e.target.value })}
                  placeholder="e.g. ₹25 Cr annual branch revenue"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Current Designation Level</label>
                <input
                  type="text"
                  value={form.currentDesignationLevel}
                  onChange={(e) => setForm({ ...form, currentDesignationLevel: e.target.value })}
                  placeholder="e.g. Regional Manager / AVP or above"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-[#151515]">Preferred Industries (comma separated)</label>
                <input
                  type="text"
                  value={form.preferredIndustries}
                  onChange={(e) => setForm({ ...form, preferredIndustries: e.target.value })}
                  placeholder="e.g. BFSI, NBFC, Manufacturing, IT Services, Retail"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <hr className="border-[#E2E6E3]" />

          {/* 3. Compensation & Fee Band */}
          <section className="space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#151515]">
              3. Annual CTC Budget &amp; Fee Terms
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Min Annual CTC (₹) *</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={form.minAnnualCTCINR}
                  onChange={(e) => setForm({ ...form, minAnnualCTCINR: e.target.value })}
                  placeholder="e.g. 1800000"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
                {form.minAnnualCTCINR && (
                  <p className="mt-1 text-[11px] text-[#5C6460]">
                    {formatLakhs(Number(form.minAnnualCTCINR))}
                  </p>
                )}
                {formErrors.minAnnualCTCINR && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.minAnnualCTCINR}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Max Annual CTC (₹) *</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={form.maxAnnualCTCINR}
                  onChange={(e) => setForm({ ...form, maxAnnualCTCINR: e.target.value })}
                  placeholder="e.g. 2500000"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
                {form.maxAnnualCTCINR && (
                  <p className="mt-1 text-[11px] text-[#5C6460]">
                    {formatLakhs(Number(form.maxAnnualCTCINR))}
                  </p>
                )}
                {formErrors.maxAnnualCTCINR && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.maxAnnualCTCINR}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Variable / Equity / ESOP Notes</label>
                <input
                  type="text"
                  value={form.variableOrEquityNotes}
                  onChange={(e) => setForm({ ...form, variableOrEquityNotes: e.target.value })}
                  placeholder="e.g. 15% performance bonus + ESOP"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
            </div>
            <div className="rounded-lg border border-[#DCE3EB] bg-[#F7F8F6] px-4 py-3 text-xs text-[#151515] tabular-nums">
              <span className="font-semibold">Indicative Placement Fee:</span> 10–12% on final Annual CTC + 18% GST (invoiced only after hiring).
              {liveFeeHigh > 0 && (
                <span className="ml-1 text-[#2C4364]">
                  Estimated range: {formatINR(liveFeeLow)} – {formatINR(liveFeeHigh)} + GST.
                </span>
              )}
            </div>
          </section>

          <hr className="border-[#E2E6E3]" />

          {/* 4. Must-Have Achievements & Criteria */}
          <section className="space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#151515]">
              4. Key Achievements &amp; Selection Criteria
            </h2>
            <div>
              <label className="block text-xs font-semibold text-[#151515]">
                Must-Have Achievements *
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={form.achievementInput}
                  onChange={(e) => setForm({ ...form, achievementInput: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addAchievement();
                    }
                  }}
                  placeholder="e.g. Scaled branch revenue 3x in 2 years"
                  className="min-w-0 flex-1 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addAchievement}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-[#2C4364] px-4 py-2 text-xs font-semibold text-[#2C4364] hover:bg-[#EAEFF5]"
                >
                  Add
                </button>
              </div>
              {formErrors.mustHaveAchievements && (
                <p className="mt-1 text-[11px] text-red-600">{formErrors.mustHaveAchievements}</p>
              )}
              {form.mustHaveAchievements.length > 0 && (
                <ul className="mt-3 divide-y divide-[#E2E6E3] rounded-lg border border-[#E2E6E3] bg-[#F7F8F6]/60">
                  {form.mustHaveAchievements.map((item, idx) => (
                    <li key={`${item}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span className="text-[#151515]">{item}</span>
                      <button
                        type="button"
                        onClick={() => removeAchievement(idx)}
                        className="text-[#5C6460] hover:text-red-600"
                        aria-label="Remove achievement"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-[#151515]">
                  Core Leadership Competencies (comma separated)
                </label>
                <input
                  type="text"
                  value={form.leadershipCompetencies}
                  onChange={(e) => setForm({ ...form, leadershipCompetencies: e.target.value })}
                  placeholder="e.g. P&L Ownership, Stakeholder Management, Business Expansion"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Educational Qualifications</label>
                <input
                  type="text"
                  value={form.qualifications}
                  onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
                  placeholder="e.g. MBA, CA, B.Tech"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Certifications (Optional)</label>
                <input
                  type="text"
                  value={form.certifications}
                  onChange={(e) => setForm({ ...form, certifications: e.target.value })}
                  placeholder="e.g. Six Sigma, PMP, CFP"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Notice Period Preference</label>
                <input
                  type="text"
                  value={form.noticePeriodPreference}
                  onChange={(e) => setForm({ ...form, noticePeriodPreference: e.target.value })}
                  placeholder="e.g. Immediate – 45 Days"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-[#151515]">Languages Known (comma separated)</label>
                <input
                  type="text"
                  value={form.languages}
                  onChange={(e) => setForm({ ...form, languages: e.target.value })}
                  placeholder="e.g. English, Tamil, Hindi"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <hr className="border-[#E2E6E3]" />

          {/* 5. Preferences & Confidentiality */}
          <section className="space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#151515]">
              5. Preferences, Confidentiality &amp; JD Upload
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Gender Preference</label>
                <select
                  value={form.genderPreference}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      genderPreference: e.target.value as 'any' | 'male' | 'female' | 'other',
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                >
                  <option value="any">No Preference</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-[#151515]">Preference Rationale / Note (Optional)</label>
                <input
                  type="text"
                  value={form.genderPreferenceNote}
                  onChange={(e) => setForm({ ...form, genderPreferenceNote: e.target.value })}
                  placeholder="Optional context for our search team"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Age Min (Optional)</label>
                <input
                  type="number"
                  min={18}
                  max={80}
                  value={form.ageRangeMin}
                  onChange={(e) => setForm({ ...form, ageRangeMin: e.target.value })}
                  placeholder="e.g. 32"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#151515]">Age Max (Optional)</label>
                <input
                  type="number"
                  min={18}
                  max={85}
                  value={form.ageRangeMax}
                  onChange={(e) => setForm({ ...form, ageRangeMax: e.target.value })}
                  placeholder="e.g. 52"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums focus:border-[#2C4364] focus:outline-none"
                />
                {formErrors.ageRangeMax && (
                  <p className="mt-1 text-[11px] text-red-600">{formErrors.ageRangeMax}</p>
                )}
              </div>
              <div className="flex flex-col justify-end">
                <label className="flex items-start gap-2 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={form.isConfidential}
                    onChange={(e) => setForm({ ...form, isConfidential: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-[#151515]">Confidential Search</strong>
                    <span className="block text-[11px] text-[#5C6460]">
                      Do not reveal company name during initial executive outreach.
                    </span>
                  </span>
                </label>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-[#151515]">
                  Job Description / Mandate Document (Optional, PDF/DOCX up to 5 MB)
                </label>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3.5 py-2 text-xs font-semibold text-[#151515] hover:bg-white">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingJd ? 'Uploading...' : jdDoc ? 'Replace Document' : 'Upload JD File'}
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                      className="hidden"
                      disabled={uploadingJd}
                      onChange={(e) => handleUploadJd(e.target.files?.[0] || null)}
                    />
                  </label>
                  {jdDoc && (
                    <span className="inline-flex items-center gap-2 text-xs text-[#2C4364]">
                      <FileText className="h-3.5 w-3.5" />
                      {jdDoc.fileName}
                      <button
                        type="button"
                        onClick={() => setJdDoc(null)}
                        className="text-[#5C6460] hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  )}
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-[#151515]">Additional Remarks</label>
                <textarea
                  rows={3}
                  value={form.additionalRemarks}
                  onChange={(e) => setForm({ ...form, additionalRemarks: e.target.value })}
                  placeholder="Share reporting structure, cultural fit expectations, target companies, or interview rounds."
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#2C4364] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E2E6E3] pt-5">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="rounded-lg border border-[#E2E6E3] px-4 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingJd}
              className="rounded-lg bg-[#2C4364] px-6 py-2 text-xs font-semibold text-white hover:bg-[#1F3048] disabled:opacity-60"
            >
              {submitting ? 'Submitting Brief...' : 'Submit Executive Brief'}
            </button>
          </div>
        </form>
      )}

      {/* DETAIL VIEW */}
      {mode === 'detail' && selectedMandate && (
        <div className="space-y-5">
          {/* Status + Segmented Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#EAEFF5]/70 p-1">
              {[
                { key: 'cvs' as const, label: `Curated CVs (${selectedMandate.candidates?.length ?? 0})` },
                { key: 'brief' as const, label: 'Brief Details' },
                { key: 'activity' as const, label: 'Activity & Fee' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setDetailTab(t.key)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    detailTab === t.key
                      ? 'bg-white text-[#151515] shadow-sm'
                      : 'text-[#5C6460] hover:text-[#151515]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="text-[#5C6460]">
                Fee:{' '}
                <strong className="text-[#151515]">
                  {selectedMandate.agreedFeePercent != null
                    ? `${selectedMandate.agreedFeePercent}% + ${selectedMandate.gstPercent}% GST`
                    : `${selectedMandate.feePercentMin}–${selectedMandate.feePercentMax}% + ${selectedMandate.gstPercent}% GST`}
                </strong>
              </span>
              <span aria-hidden="true" className="text-[#C7D1DC]">·</span>
              <span className={`font-semibold ${statusTone(selectedMandate.status)}`}>
                {STATUS_LABEL[selectedMandate.status] || selectedMandate.status}
              </span>
            </div>
          </div>

          {detailTab === 'cvs' && (
            <div className="space-y-4">
              {(selectedMandate.candidates?.length ?? 0) === 0 ? (
                <div className="rounded-xl border border-[#E2E6E3] bg-white px-6 py-10 text-center text-sm text-[#5C6460]">
                  Our executive search team is reviewing your mandate and curating suitable leaders. You will be notified as soon as CVs are delivered here.
                </div>
              ) : (
                <div className="space-y-4">
                  {selectedMandate.candidates!.map((cand) => (
                    <div
                      key={cand._id}
                      className="space-y-4 rounded-xl border border-[#E2E6E3] bg-white p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-serif text-xl font-bold text-[#151515]">
                              {cand.fullName}
                            </h3>
                            {cand.isContactMasked && (
                              <span className="inline-flex items-center gap-1 text-xs text-[#5C6460]">
                                <Lock className="h-3 w-3" />
                                Contact masked until hire
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5C6460] tabular-nums">
                            {cand.currentTitle}
                            {cand.currentCompany ? ` at ${cand.currentCompany}` : ''}
                            <span aria-hidden="true"> · </span>
                            {cand.totalExpYears} yrs exp
                            {cand.location ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                {cand.location}
                              </>
                            ) : null}
                            {cand.noticePeriod ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                Notice: {cand.noticePeriod}
                              </>
                            ) : null}
                          </p>
                        </div>
                        <span className={`text-xs font-semibold ${statusTone(cand.employerStatus)}`}>
                          {FEEDBACK_LABEL[cand.employerStatus]}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-6 gap-y-1 border-y border-[#E2E6E3] py-2.5 text-xs tabular-nums">
                        {cand.currentCTCINR ? (
                          <span>
                            <span className="text-[#5C6460]">Current CTC:</span>{' '}
                            <strong className="text-[#151515]">{formatLakhs(cand.currentCTCINR)}</strong>
                          </span>
                        ) : null}
                        {cand.expectedCTCINR ? (
                          <span>
                            <span className="text-[#5C6460]">Expected CTC:</span>{' '}
                            <strong className="text-[#151515]">{formatLakhs(cand.expectedCTCINR)}</strong>
                          </span>
                        ) : null}
                        {cand.qualification && (
                          <span>
                            <span className="text-[#5C6460]">Qualification:</span>{' '}
                            <strong className="text-[#151515]">{cand.qualification}</strong>
                          </span>
                        )}
                        {!cand.isContactMasked && cand.email && (
                          <span>
                            <span className="text-[#5C6460]">Email:</span> {cand.email}
                          </span>
                        )}
                        {!cand.isContactMasked && cand.phone && (
                          <span>
                            <span className="text-[#5C6460]">Phone:</span> {cand.phone}
                          </span>
                        )}
                      </div>

                      {cand.adminSummary && (
                        <p className="text-xs leading-relaxed text-[#151515]">{cand.adminSummary}</p>
                      )}

                      {cand.keyAchievements?.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-[#151515]">Key Achievements</p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#5C6460]">
                            {cand.keyAchievements.map((a, i) => (
                              <li key={`${a}-${i}`}>{a}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(cand.employerFeedback || cand.preferredInterviewDate) && (
                        <div className="rounded-lg bg-[#F7F8F6] px-3.5 py-2.5 text-xs text-[#151515]">
                          {cand.preferredInterviewDate && (
                            <p>
                              <span className="font-semibold">Requested Interview:</span>{' '}
                              {cand.preferredInterviewDate}
                            </p>
                          )}
                          {cand.employerFeedback && (
                            <p>
                              <span className="font-semibold">Your Feedback:</span>{' '}
                              {cand.employerFeedback}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {cand.cvDocument ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openDocument(cand.cvDocument!, true)}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Preview CV
                              </button>
                              <button
                                type="button"
                                onClick={() => openDocument(cand.cvDocument!, false)}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-[#5C6460]">No CV file attached</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(
                            [
                              { key: 'shortlisted', label: 'Shortlist' },
                              { key: 'interview_requested', label: 'Request Interview' },
                              { key: 'on_hold', label: 'Hold' },
                              { key: 'rejected', label: 'Reject' },
                              { key: 'hired', label: 'Confirm Hire' },
                            ] as const
                          ).map((btn) => (
                            <button
                              key={btn.key}
                              type="button"
                              onClick={() =>
                                setFeedbackModal({
                                  candidate: cand,
                                  targetStatus: btn.key,
                                  note: cand.employerFeedback || '',
                                  interviewDate: cand.preferredInterviewDate || '',
                                  finalCTC: String(
                                    cand.finalAnnualCTCINR || cand.expectedCTCINR || ''
                                  ),
                                })
                              }
                              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                btn.key === 'hired'
                                  ? 'bg-[#079B55] text-white hover:bg-[#056B3C]'
                                  : btn.key === 'shortlisted' || btn.key === 'interview_requested'
                                  ? 'bg-[#2C4364] text-white hover:bg-[#1F3048]'
                                  : btn.key === 'rejected'
                                  ? 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
                                  : 'border border-[#E2E6E3] bg-white text-[#151515] hover:bg-[#F7F8F6]'
                              }`}
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {detailTab === 'brief' && (
            <div className="space-y-6 rounded-xl border border-[#E2E6E3] bg-white p-6 text-xs">
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <p className="text-[#5C6460]">Department</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">{selectedMandate.department || '—'}</p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Work Mode / Relocation</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {selectedMandate.workMode} · {selectedMandate.relocationAllowed ? 'Relocation OK' : 'Local Preferred'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Openings / Timeline</p>
                  <p className="mt-0.5 font-semibold text-[#151515] tabular-nums">
                    {selectedMandate.openings} · {selectedMandate.expectedJoiningTimeline || 'Flexible'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Total Experience</p>
                  <p className="mt-0.5 font-semibold text-[#151515] tabular-nums">
                    {selectedMandate.minTotalExpYears}–{selectedMandate.maxTotalExpYears} yrs
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Leadership Exp / Team Size</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {selectedMandate.minLeadershipExpYears ?? '—'} yrs · {selectedMandate.teamSizeManaged || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Annual CTC Budget</p>
                  <p className="mt-0.5 font-semibold text-[#151515] tabular-nums">
                    {formatLakhs(selectedMandate.minAnnualCTCINR)} – {formatLakhs(selectedMandate.maxAnnualCTCINR)}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">P&amp;L Responsibility</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">{selectedMandate.pnlResponsibility || '—'}</p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Gender Preference</p>
                  <p className="mt-0.5 font-semibold capitalize text-[#151515]">
                    {selectedMandate.genderPreference === 'any' ? 'No Preference' : selectedMandate.genderPreference}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Age Range / Notice Period</p>
                  <p className="mt-0.5 font-semibold text-[#151515] tabular-nums">
                    {selectedMandate.ageRangeMin || selectedMandate.ageRangeMax
                      ? `${selectedMandate.ageRangeMin ?? '—'}–${selectedMandate.ageRangeMax ?? '—'} yrs`
                      : 'Any'}{' '}
                    · {selectedMandate.noticePeriodPreference || 'Any'}
                  </p>
                </div>
              </div>

              <hr className="border-[#E2E6E3]" />

              <div className="space-y-2">
                <p className="font-semibold text-[#151515]">Must-Have Achievements</p>
                <ul className="list-disc space-y-1 pl-4 text-[#5C6460]">
                  {selectedMandate.mustHaveAchievements.map((a, i) => (
                    <li key={`${a}-${i}`}>{a}</li>
                  ))}
                </ul>
              </div>

              {(selectedMandate.preferredIndustries.length > 0 ||
                selectedMandate.leadershipCompetencies.length > 0) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-[#151515]">Preferred Industries</p>
                    <p className="mt-1 text-[#5C6460]">
                      {selectedMandate.preferredIndustries.join(', ') || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#151515]">Leadership Competencies</p>
                    <p className="mt-1 text-[#5C6460]">
                      {selectedMandate.leadershipCompetencies.join(', ') || '—'}
                    </p>
                  </div>
                </div>
              )}

              {selectedMandate.additionalRemarks && (
                <div>
                  <p className="font-semibold text-[#151515]">Additional Remarks</p>
                  <p className="mt-1 text-[#5C6460]">{selectedMandate.additionalRemarks}</p>
                </div>
              )}

              {selectedMandate.jdDocument && (
                <div className="flex items-center gap-3 border-t border-[#E2E6E3] pt-4">
                  <button
                    type="button"
                    onClick={() => openDocument(selectedMandate.jdDocument!, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C4364] px-3 py-1.5 text-xs font-semibold text-[#2C4364] hover:bg-[#EAEFF5]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview JD ({selectedMandate.jdDocument.fileName})
                  </button>
                  <button
                    type="button"
                    onClick={() => openDocument(selectedMandate.jdDocument!, false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6E3] px-3 py-1.5 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              )}
            </div>
          )}

          {detailTab === 'activity' && (
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-4 rounded-xl border border-[#E2E6E3] bg-white p-6">
                <h3 className="font-serif text-lg font-bold text-[#151515]">Fee Quote &amp; Invoice</h3>
                <div className="space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#5C6460]">Fee Structure</span>
                    <span className="font-semibold text-[#151515]">
                      {selectedMandate.agreedFeePercent != null
                        ? `${selectedMandate.agreedFeePercent}% on Annual CTC + ${selectedMandate.gstPercent}% GST`
                        : `${selectedMandate.feePercentMin}–${selectedMandate.feePercentMax}% on Annual CTC + ${selectedMandate.gstPercent}% GST`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5C6460]">Quote Status</span>
                    <span className="font-semibold capitalize text-[#151515]">
                      {selectedMandate.quoteStatus}
                    </span>
                  </div>
                  {selectedMandate.quoteNotes && (
                    <p className="rounded-lg bg-[#F7F8F6] px-3 py-2 text-[#5C6460]">
                      {selectedMandate.quoteNotes}
                    </p>
                  )}
                </div>

                {selectedMandate.invoice ? (
                  <div className="space-y-2 border-t border-[#E2E6E3] pt-4 text-xs tabular-nums">
                    <p className="font-semibold text-[#056B3C]">
                      Invoice Issued: {selectedMandate.invoice.invoiceNumber}
                    </p>
                    <div className="flex justify-between">
                      <span className="text-[#5C6460]">Subtotal</span>
                      <span>{formatINR(selectedMandate.invoice.subtotalINR)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C6460]">GST ({selectedMandate.gstPercent}%)</span>
                      <span>{formatINR(selectedMandate.invoice.gstINR)}</span>
                    </div>
                    <div className="flex justify-between border-t border-[#E2E6E3] pt-2 text-sm font-bold text-[#151515]">
                      <span>Total Payable</span>
                      <span>{formatINR(selectedMandate.invoice.totalINR)}</span>
                    </div>
                    <div className="flex justify-between pt-1">
                      <span className="text-[#5C6460]">Status</span>
                      <span className="font-semibold">{selectedMandate.invoice.status}</span>
                    </div>
                    {selectedMandate.invoice.dueDate && (
                      <div className="flex justify-between">
                        <span className="text-[#5C6460]">Due Date</span>
                        <span>{new Date(selectedMandate.invoice.dueDate).toLocaleDateString('en-IN')}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="border-t border-[#E2E6E3] pt-4 text-xs text-[#5C6460]">
                    No invoice issued yet. An invoice is generated only after a candidate is confirmed as hired.
                  </p>
                )}
              </div>

              <div className="space-y-4 rounded-xl border border-[#E2E6E3] bg-white p-6">
                <h3 className="font-serif text-lg font-bold text-[#151515]">Status Timeline</h3>
                <ol className="space-y-3 text-xs">
                  {[...(selectedMandate.statusHistory || [])].reverse().map((h, i) => (
                    <li key={`${h.changedAt}-${i}`} className="border-b border-[#E2E6E3] pb-2.5 last:border-b-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#151515]">
                          {STATUS_LABEL[h.toStatus as MandateStatus] || h.toStatus}
                        </span>
                        <span className="text-[11px] text-[#5C6460] tabular-nums">
                          {new Date(h.changedAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      {h.note && <p className="mt-0.5 text-[#5C6460]">{h.note}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      )}

      {/* FEEDBACK MODAL */}
      {feedbackModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setFeedbackModal(null)}
        >
          <form
            onSubmit={submitFeedback}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-[#151515]">
                {FEEDBACK_LABEL[feedbackModal.targetStatus]}
              </h3>
              <button
                type="button"
                onClick={() => setFeedbackModal(null)}
                className="text-[#5C6460] hover:text-[#151515]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#5C6460]">
              Candidate: <strong className="text-[#151515]">{feedbackModal.candidate.fullName}</strong>
            </p>
            {feedbackModal.targetStatus === 'interview_requested' && (
              <div>
                <label className="block text-xs font-semibold text-[#151515]">
                  Preferred Interview Date / Time
                </label>
                <input
                  type="text"
                  value={feedbackModal.interviewDate}
                  onChange={(e) =>
                    setFeedbackModal({ ...feedbackModal, interviewDate: e.target.value })
                  }
                  placeholder="e.g. 12 Jan 2027, 3:00 PM IST"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
            )}
            {feedbackModal.targetStatus === 'hired' && (
              <div>
                <label className="block text-xs font-semibold text-[#151515]">
                  Proposed Final Annual CTC (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={feedbackModal.finalCTC}
                  onChange={(e) =>
                    setFeedbackModal({ ...feedbackModal, finalCTC: e.target.value })
                  }
                  placeholder="e.g. 2400000"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#151515]">
                Feedback / Notes {feedbackModal.targetStatus === 'rejected' ? '(Optional reason)' : '(Optional)'}
              </label>
              <textarea
                rows={3}
                value={feedbackModal.note}
                onChange={(e) => setFeedbackModal({ ...feedbackModal, note: e.target.value })}
                placeholder="Share notes with the ESSPROUT search team..."
                className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFeedbackModal(null)}
                className="rounded-lg border border-[#E2E6E3] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFeedback}
                className="rounded-lg bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048] disabled:opacity-60"
              >
                {savingFeedback ? 'Saving...' : 'Save Feedback'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* IN-APP DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E6E3] px-5 py-3">
              <span className="truncate text-sm font-semibold text-[#151515]">
                {previewDoc.fileName}
              </span>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg border border-[#E2E6E3] p-1.5 text-[#5C6460] hover:text-[#151515]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 bg-[#F7F8F6]">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.fileName}
                  className="mx-auto max-h-full max-w-full object-contain p-4"
                />
              ) : (
                <iframe
                  title={previewDoc.fileName}
                  src={previewDoc.url}
                  className="h-full w-full border-0"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
