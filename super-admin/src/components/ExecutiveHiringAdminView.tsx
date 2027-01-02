import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Download,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { formatINR } from '@essprout/utils';
import { adminApi } from '../lib/api';

type MandateStatus =
  | 'submitted'
  | 'under_review'
  | 'searching'
  | 'cvs_delivered'
  | 'interviewing'
  | 'hired'
  | 'on_hold'
  | 'closed';

interface DocAttachment {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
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
  deliveryStatus: 'draft' | 'delivered' | 'withdrawn';
  maskContactDetails: boolean;
  deliveredAt?: string;
  employerStatus: string;
  employerFeedback?: string;
  preferredInterviewDate?: string;
  finalAnnualCTCINR?: number;
}

interface ExecutiveMandate {
  _id: string;
  referenceCode: string;
  companyId?: { _id: string; name?: string; email?: string; contactPhone?: string };
  requestedByUserId?: { _id: string; fullName?: string; email?: string; phone?: string };
  roleTitle: string;
  department?: string;
  seniorityLevel: string;
  openings: number;
  workLocation: string;
  workMode: string;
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
  genderPreference: string;
  genderPreferenceNote?: string;
  ageRangeMin?: number;
  ageRangeMax?: number;
  isConfidential: boolean;
  jdDocument?: DocAttachment;
  additionalRemarks?: string;
  status: MandateStatus;
  internalAdminNotes?: string;
  finalAnnualCTCINR?: number;
  totalCount?: number;
  draftCount?: number;
  deliveredCount?: number;
  shortlistedCount?: number;
  hiredCount?: number;
  candidates?: ExecutiveCandidate[];
  invoice?: {
    _id: string;
    invoiceNumber: string;
    subtotalINR: number;
    gstINR: number;
    totalINR: number;
    status: string;
    dueDate?: string;
  } | null;
  createdAt: string;
}

interface CandidateLeadItem {
  _id: string;
  fullName: string;
  email?: string;
  phone?: string;
  designation?: string;
  previousCompany?: string;
  location?: string;
  experienceYears?: number;
  qualification?: string;
  noticePeriod?: string;
}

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

function formatLakhs(n?: number): string {
  if (!n || n <= 0) return '—';
  if (n >= 10000000) return `₹${Number((n / 10000000).toFixed(2))} Cr`;
  if (n >= 100000) return `₹${Number((n / 100000).toFixed(2))} LPA`;
  return formatINR(n);
}

const EMPTY_CV_FORM = {
  sourceLeadId: '',
  fullName: '',
  anonymizedLabel: '',
  email: '',
  phone: '',
  currentTitle: '',
  currentCompany: '',
  location: '',
  totalExpYears: '',
  currentCTCINR: '',
  expectedCTCINR: '',
  noticePeriod: '',
  qualification: '',
  achievementsText: '',
  adminSummary: '',
  maskContactDetails: true,
  deliveryStatus: 'draft' as 'draft' | 'delivered',
};

export function ExecutiveHiringAdminView() {
  const [mandates, setMandates] = useState<ExecutiveMandate[]>([]);
  const [selected, setSelected] = useState<ExecutiveMandate | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [confidentialOnly, setConfidentialOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Admin mandate edit state
  const [editStatus, setEditStatus] = useState<MandateStatus>('submitted');
  const [statusNote, setStatusNote] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [feePercent, setFeePercent] = useState('10');
  const [gstPercent, setGstPercent] = useState('18');
  const [quoteStatus, setQuoteStatus] = useState<'pending' | 'quoted' | 'accepted'>('pending');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [savingMandate, setSavingMandate] = useState(false);

  // Curate CV modal state
  const [cvModalOpen, setCvModalOpen] = useState(false);
  const [cvSourceTab, setCvSourceTab] = useState<'upload' | 'lead'>('upload');
  const [cvForm, setCvForm] = useState(EMPTY_CV_FORM);
  const [cvDoc, setCvDoc] = useState<DocAttachment | null>(null);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [savingCv, setSavingCv] = useState(false);

  // Lead search for attach
  const [leadQuery, setLeadQuery] = useState('');
  const [leads, setLeads] = useState<CandidateLeadItem[]>([]);

  // Invoice modal state
  const [invoiceModal, setInvoiceModal] = useState<{
    candidate: ExecutiveCandidate;
    finalCTC: string;
    feePercent: string;
    gstPercent: string;
    dueDays: string;
  } | null>(null);
  const [issuingInvoice, setIssuingInvoice] = useState(false);

  // Preview modal
  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
  } | null>(null);

  const flash = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  };

  const loadMandates = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (confidentialOnly) params.set('confidential', 'true');
      if (search.trim()) params.set('search', search.trim());
      const { data } = await adminApi.get(`/executive-hiring/admin/requests?${params.toString()}`);
      setMandates(Array.isArray(data?.data) ? data.data : []);
    } catch {
      flash('error', 'Failed to load executive hiring mandates.');
    } finally {
      setLoading(false);
    }
  };

  const openDetail = async (id: string) => {
    try {
      const { data } = await adminApi.get(`/executive-hiring/admin/requests/${id}`);
      const doc: ExecutiveMandate = data?.data;
      setSelected(doc);
      setEditStatus(doc.status);
      setStatusNote('');
      setInternalNotes(doc.internalAdminNotes || '');
      setFeePercent(String(doc.agreedFeePercent ?? 10));
      setGstPercent(String(doc.gstPercent ?? 18));
      setQuoteStatus(doc.quoteStatus || 'pending');
      setQuoteNotes(doc.quoteNotes || '');
    } catch {
      flash('error', 'Failed to load mandate details.');
    }
  };

  useEffect(() => {
    loadMandates();
  }, [statusFilter, confidentialOnly]);

  const searchLeads = async (q: string) => {
    setLeadQuery(q);
    try {
      const { data } = await adminApi.get(`/admin/leads?q=${encodeURIComponent(q)}`);
      const items = data?.data?.items || data?.data || [];
      setLeads(Array.isArray(items) ? items : []);
    } catch {
      setLeads([]);
    }
  };

  const saveMandateUpdates = async () => {
    if (!selected) return;
    setSavingMandate(true);
    try {
      await adminApi.patch(`/executive-hiring/admin/requests/${selected._id}`, {
        status: editStatus,
        statusNote: statusNote.trim() || undefined,
        internalAdminNotes: internalNotes,
        agreedFeePercent: Number(feePercent || 10),
        gstPercent: Number(gstPercent || 18),
        quoteStatus,
        quoteNotes: quoteNotes.trim() || undefined,
      });
      flash('success', 'Mandate & fee quote updated.');
      await openDetail(selected._id);
      loadMandates();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not update mandate.';
      flash('error', msg);
    } finally {
      setSavingMandate(false);
    }
  };

  const handleUploadCv = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      flash('error', 'CV file must be under 5 MB.');
      return;
    }
    setUploadingCv(true);
    try {
      const mimeType = file.type || 'application/pdf';
      const { data } = await adminApi.post('/storage/signed-upload', {
        category: 'resume',
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
      });
      const signed = data?.data;
      if (!signed?.url || !signed?.key) throw new Error('Missing upload URL');
      const res = await fetch(signed.url, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      });
      if (!res.ok) throw new Error('Upload failed');
      setCvDoc({ key: signed.key, fileName: file.name, mimeType, sizeBytes: file.size });
      flash('success', 'CV uploaded.');
    } catch {
      flash('error', 'CV upload failed. Use PDF/DOC/DOCX under 5 MB.');
    } finally {
      setUploadingCv(false);
    }
  };

  const openDocument = async (doc: DocAttachment, inline = true) => {
    try {
      const { data } = await adminApi.post('/storage/signed-download', { key: doc.key });
      const baseUrl: string = data?.data?.url;
      if (!baseUrl) throw new Error('Missing download URL');
      if (inline && (doc.mimeType === 'application/pdf' || doc.mimeType.startsWith('image/'))) {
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
      flash('error', 'Could not open document.');
    }
  };

  const submitCuratedCv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingCv(true);
    try {
      const payload = {
        sourceLeadId: cvForm.sourceLeadId || undefined,
        fullName: cvForm.fullName.trim(),
        anonymizedLabel: cvForm.anonymizedLabel.trim() || undefined,
        email: cvForm.email.trim() || undefined,
        phone: cvForm.phone.trim() || undefined,
        currentTitle: cvForm.currentTitle.trim(),
        currentCompany: cvForm.currentCompany.trim() || undefined,
        location: cvForm.location.trim() || undefined,
        totalExpYears: Number(cvForm.totalExpYears || 0),
        currentCTCINR: cvForm.currentCTCINR ? Number(cvForm.currentCTCINR) : undefined,
        expectedCTCINR: cvForm.expectedCTCINR ? Number(cvForm.expectedCTCINR) : undefined,
        noticePeriod: cvForm.noticePeriod.trim() || undefined,
        qualification: cvForm.qualification.trim() || undefined,
        keyAchievements: cvForm.achievementsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        adminSummary: cvForm.adminSummary.trim() || undefined,
        cvDocument: cvDoc || undefined,
        maskContactDetails: cvForm.maskContactDetails,
        deliveryStatus: cvForm.deliveryStatus,
      };
      await adminApi.post(`/executive-hiring/admin/requests/${selected._id}/candidates`, payload);
      flash(
        'success',
        cvForm.deliveryStatus === 'delivered' ? 'CV delivered to employer.' : 'CV saved as draft.'
      );
      setCvModalOpen(false);
      setCvForm(EMPTY_CV_FORM);
      setCvDoc(null);
      await openDetail(selected._id);
      loadMandates();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not save executive CV.';
      flash('error', msg);
    } finally {
      setSavingCv(false);
    }
  };

  const deliverAllDrafts = async () => {
    if (!selected) return;
    try {
      const { data } = await adminApi.post(
        `/executive-hiring/admin/requests/${selected._id}/candidates/deliver`,
        {}
      );
      flash('success', data?.message || 'Draft CVs delivered.');
      await openDetail(selected._id);
      loadMandates();
    } catch {
      flash('error', 'Failed to deliver CVs.');
    }
  };

  const updateCandidateRow = async (
    candId: string,
    patch: Partial<{ deliveryStatus: 'draft' | 'delivered' | 'withdrawn'; maskContactDetails: boolean }>
  ) => {
    if (!selected) return;
    try {
      await adminApi.patch(
        `/executive-hiring/admin/requests/${selected._id}/candidates/${candId}`,
        patch
      );
      flash('success', 'Candidate updated.');
      await openDetail(selected._id);
      loadMandates();
    } catch {
      flash('error', 'Could not update candidate.');
    }
  };

  const handleGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !invoiceModal) return;
    setIssuingInvoice(true);
    try {
      const { data } = await adminApi.post(
        `/executive-hiring/admin/requests/${selected._id}/generate-invoice`,
        {
          candidateId: invoiceModal.candidate._id,
          finalAnnualCTCINR: Number(invoiceModal.finalCTC),
          agreedFeePercent: Number(invoiceModal.feePercent),
          gstPercent: Number(invoiceModal.gstPercent),
          dueDateDays: Number(invoiceModal.dueDays || 15),
        }
      );
      flash('success', data?.message || 'GST invoice issued.');
      setInvoiceModal(null);
      await openDetail(selected._id);
      loadMandates();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not generate invoice.';
      flash('error', msg);
    } finally {
      setIssuingInvoice(false);
    }
  };

  const counts = {
    total: mandates.length,
    submitted: mandates.filter((m) => m.status === 'submitted').length,
    searching: mandates.filter((m) => ['under_review', 'searching'].includes(m.status)).length,
    delivered: mandates.filter((m) => ['cvs_delivered', 'interviewing'].includes(m.status)).length,
    hired: mandates.filter((m) => m.status === 'hired').length,
  };

  const invSubtotal = invoiceModal
    ? Math.round((Number(invoiceModal.finalCTC || 0) * Number(invoiceModal.feePercent || 0)) / 100)
    : 0;
  const invGst = invoiceModal
    ? Math.round((invSubtotal * Number(invoiceModal.gstPercent || 0)) / 100)
    : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E6E3] pb-4">
        <div>
          {selected && (
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E354D] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Queue
            </button>
          )}
          <h1 className="font-serif text-2xl font-bold text-[#151515] sm:text-3xl">
            {selected ? `${selected.roleTitle} (${selected.referenceCode})` : 'Executive Hiring'}
          </h1>
          <p className="mt-1 text-xs text-[#5C6460]">
            {selected
              ? `${selected.companyId?.name || 'Employer'} · ${selected.workLocation}${
                  selected.isConfidential ? ' · Confidential Search' : ''
                }`
              : 'Review leadership briefs, quote 10–12% Annual CTC fees, curate and deliver CVs, and issue GST invoices on hire.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (selected ? openDetail(selected._id) : loadMandates())}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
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

      {!selected ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2E6E3] bg-white p-4 sm:grid-cols-5">
            {[
              { label: 'Total Mandates', value: counts.total },
              { label: 'New Briefs', value: counts.submitted },
              { label: 'In Search', value: counts.searching },
              { label: 'CVs / Interviewing', value: counts.delivered },
              { label: 'Hired', value: counts.hired },
            ].map((s) => (
              <div key={s.label}>
                <p className="text-[11px] text-[#5C6460]">{s.label}</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-[#151515]">{s.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#E2E6E3]/50 p-1">
              {[
                { key: 'all', label: 'All' },
                { key: 'submitted', label: 'New' },
                { key: 'searching', label: 'In Search' },
                { key: 'cvs_delivered', label: 'CVs Delivered' },
                { key: 'interviewing', label: 'Interviewing' },
                { key: 'hired', label: 'Hired' },
                { key: 'closed', label: 'Closed' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatusFilter(t.key)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                    statusFilter === t.key
                      ? 'bg-white text-[#151515] shadow-sm'
                      : 'text-[#5C6460] hover:text-[#151515]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfidentialOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  confidentialOnly
                    ? 'border-[#1E354D] bg-[#1E354D] text-white'
                    : 'border-[#E2E6E3] bg-white text-[#151515]'
                }`}
              >
                <Lock className="h-3 w-3" />
                Confidential Only
              </button>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#5C6460]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadMandates()}
                  placeholder="Search role, code, city..."
                  className="w-52 rounded-lg border border-[#E2E6E3] bg-white py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E2E6E3] bg-white">
            {loading ? (
              <div className="p-6 text-xs text-[#5C6460]">Loading executive mandates...</div>
            ) : mandates.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5C6460]">
                No executive hiring mandates match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Reference</th>
                      <th className="px-3 py-2.5 font-semibold">Role &amp; Employer</th>
                      <th className="px-3 py-2.5 font-semibold">CTC / Exp</th>
                      <th className="px-3 py-2.5 text-center font-semibold">CVs (D / Del)</th>
                      <th className="px-3 py-2.5 font-semibold">Fee Quote</th>
                      <th className="px-3 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6E3]">
                    {mandates.map((m) => (
                      <tr key={m._id} className="hover:bg-[#F7F8F6]/60">
                        <td className="px-4 py-3 font-medium tabular-nums text-[#151515]">
                          {m.referenceCode}
                          {m.isConfidential && (
                            <span className="ml-1.5 inline-flex items-center text-[11px] text-[#5C6460]">
                              <Lock className="h-3 w-3" />
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-[#151515]">{m.roleTitle}</div>
                          <div className="text-[11px] text-[#5C6460]">
                            {m.companyId?.name || '—'} · {m.workLocation}
                          </div>
                        </td>
                        <td className="px-3 py-3 tabular-nums">
                          <div>
                            {formatLakhs(m.minAnnualCTCINR)} – {formatLakhs(m.maxAnnualCTCINR)}
                          </div>
                          <div className="text-[11px] text-[#5C6460]">
                            {m.minTotalExpYears}–{m.maxTotalExpYears} yrs
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center tabular-nums">
                          {m.draftCount ?? 0} / {m.deliveredCount ?? 0}
                        </td>
                        <td className="px-3 py-3 tabular-nums">
                          {m.agreedFeePercent != null
                            ? `${m.agreedFeePercent}% + ${m.gstPercent}% GST`
                            : '10–12% + GST'}
                        </td>
                        <td className="px-3 py-3 font-semibold text-[#1E354D]">
                          {STATUS_LABEL[m.status] || m.status}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openDetail(m._id)}
                            className="rounded-lg border border-[#1E354D] px-3 py-1 text-xs font-semibold text-[#1E354D] hover:bg-[#EAEFF5]"
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* LEFT: Brief + Status + Fee Quote */}
          <div className="space-y-5 lg:col-span-1">
            {selected.isConfidential && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                <Lock className="h-4 w-4 shrink-0" />
                Confidential Search — do not disclose employer name during initial candidate outreach.
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-[#E2E6E3] bg-white p-5 text-xs">
              <h2 className="font-serif text-lg font-bold text-[#151515]">Mandate Brief</h2>
              <div className="space-y-1.5 text-[#5C6460]">
                <p><strong className="text-[#151515]">CTC Budget:</strong> {formatLakhs(selected.minAnnualCTCINR)} – {formatLakhs(selected.maxAnnualCTCINR)}</p>
                <p><strong className="text-[#151515]">Experience:</strong> {selected.minTotalExpYears}–{selected.maxTotalExpYears} yrs (Lead: {selected.minLeadershipExpYears ?? '—'} yrs)</p>
                <p><strong className="text-[#151515]">Team / P&amp;L:</strong> {selected.teamSizeManaged || '—'} · {selected.pnlResponsibility || '—'}</p>
                <p><strong className="text-[#151515]">Gender Pref:</strong> {selected.genderPreference === 'any' ? 'No Preference' : selected.genderPreference}{selected.genderPreferenceNote ? ` (${selected.genderPreferenceNote})` : ''}</p>
                <p><strong className="text-[#151515]">Age / Notice:</strong> {selected.ageRangeMin || selected.ageRangeMax ? `${selected.ageRangeMin ?? '—'}–${selected.ageRangeMax ?? '—'} yrs` : 'Any'} · {selected.noticePeriodPreference || 'Any'}</p>
                <p><strong className="text-[#151515]">Industries:</strong> {selected.preferredIndustries?.join(', ') || '—'}</p>
                <p><strong className="text-[#151515]">Qualifications:</strong> {selected.qualifications || '—'}</p>
              </div>
              <div>
                <p className="font-semibold text-[#151515]">Must-Have Achievements</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#5C6460]">
                  {selected.mustHaveAchievements.map((a, i) => (
                    <li key={`${a}-${i}`}>{a}</li>
                  ))}
                </ul>
              </div>
              {selected.additionalRemarks && (
                <div>
                  <p className="font-semibold text-[#151515]">Remarks</p>
                  <p className="mt-0.5 text-[#5C6460]">{selected.additionalRemarks}</p>
                </div>
              )}
              {selected.jdDocument && (
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => openDocument(selected.jdDocument!, true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1E354D] px-2.5 py-1 text-[11px] font-semibold text-[#1E354D]"
                  >
                    <Eye className="h-3 w-3" /> Preview JD
                  </button>
                  <button
                    type="button"
                    onClick={() => openDocument(selected.jdDocument!, false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E3] px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <Download className="h-3 w-3" /> Download
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-[#E2E6E3] bg-white p-5 text-xs">
              <h2 className="font-serif text-lg font-bold text-[#151515]">Status &amp; Fee Quote</h2>
              <div>
                <label className="block font-semibold text-[#151515]">Mandate Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as MandateStatus)}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs"
                >
                  {(Object.keys(STATUS_LABEL) as MandateStatus[]).map((s) => (
                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#151515]">Status Note (visible to employer)</label>
                <input
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Optional update message"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#151515]">Agreed Fee (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={feePercent}
                    onChange={(e) => setFeePercent(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#151515]">GST (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#151515]">Quote Status</label>
                <select
                  value={quoteStatus}
                  onChange={(e) => setQuoteStatus(e.target.value as 'pending' | 'quoted' | 'accepted')}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs"
                >
                  <option value="pending">Pending</option>
                  <option value="quoted">Quoted</option>
                  <option value="accepted">Accepted</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#151515]">Quote Notes</label>
                <input
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  placeholder="e.g. 11% payable within 15 days of joining"
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#151515]">Internal Admin Notes (Private)</label>
                <textarea
                  rows={2}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={savingMandate}
                onClick={saveMandateUpdates}
                className="w-full rounded-lg bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#152638] disabled:opacity-60"
              >
                {savingMandate ? 'Saving...' : 'Save Updates'}
              </button>
            </div>
          </div>

          {/* RIGHT: Curated CVs + Invoice */}
          <div className="space-y-5 lg:col-span-2">
            {selected.invoice && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 text-xs tabular-nums">
                <div>
                  <p className="font-semibold text-emerald-800">
                    Invoice Issued: {selected.invoice.invoiceNumber}
                  </p>
                  <p className="text-emerald-700">
                    Subtotal {formatINR(selected.invoice.subtotalINR)} + GST {formatINR(selected.invoice.gstINR)} ={' '}
                    <strong>{formatINR(selected.invoice.totalINR)}</strong> ({selected.invoice.status})
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-4 rounded-xl border border-[#E2E6E3] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl font-bold text-[#151515]">
                    Curated Executive CVs ({selected.candidates?.length ?? 0})
                  </h2>
                  <p className="text-xs text-[#5C6460]">
                    Draft CVs stay hidden from the employer until delivered.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(selected.candidates || []).some((c) => c.deliveryStatus === 'draft') && (
                    <button
                      type="button"
                      onClick={deliverAllDrafts}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#079B55] bg-white px-3 py-1.5 text-xs font-semibold text-[#056B3C] hover:bg-emerald-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Deliver All Drafts
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCvForm({
                        ...EMPTY_CV_FORM,
                        anonymizedLabel: `Executive Profile #${(selected.candidates?.length ?? 0) + 1}`,
                      });
                      setCvDoc(null);
                      setCvSourceTab('upload');
                      setCvModalOpen(true);
                      searchLeads('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E354D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#152638]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add CV / Attach Lead
                  </button>
                </div>
              </div>

              {(selected.candidates?.length ?? 0) === 0 ? (
                <p className="py-8 text-center text-xs text-[#5C6460]">
                  No CVs added yet. Upload a new executive CV or attach a candidate lead.
                </p>
              ) : (
                <div className="space-y-3">
                  {selected.candidates!.map((c) => (
                    <div
                      key={c._id}
                      className="space-y-2.5 rounded-xl border border-[#E2E6E3] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[#151515]">
                            {c.fullName}{' '}
                            <span className="font-normal text-[#5C6460]">({c.anonymizedLabel})</span>
                          </div>
                          <div className="text-[#5C6460] tabular-nums">
                            {c.currentTitle} {c.currentCompany ? `· ${c.currentCompany}` : ''} · {c.totalExpYears} yrs · {c.location || '—'}
                          </div>
                          <div className="text-[#5C6460] tabular-nums">
                            {c.email || '—'} · {c.phone || '—'} · Expected: {formatLakhs(c.expectedCTCINR)}
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold capitalize text-[#1E354D]">
                            {c.deliveryStatus}
                          </p>
                          <p className="text-[11px] capitalize text-[#5C6460]">
                            Employer: {c.employerStatus.replace(/_/g, ' ')}
                          </p>
                        </div>
                      </div>
                      {c.adminSummary && <p className="text-[#151515]">{c.adminSummary}</p>}
                      {(c.employerFeedback || c.preferredInterviewDate) && (
                        <div className="rounded-lg bg-[#F7F8F6] px-3 py-2 text-[11px] text-[#151515]">
                          {c.preferredInterviewDate && <p><strong>Interview Pref:</strong> {c.preferredInterviewDate}</p>}
                          {c.employerFeedback && <p><strong>Employer Feedback:</strong> {c.employerFeedback}</p>}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6E3] pt-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {c.cvDocument && (
                            <button
                              type="button"
                              onClick={() => openDocument(c.cvDocument!, true)}
                              className="inline-flex items-center gap-1 rounded border border-[#E2E6E3] px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <Eye className="h-3 w-3" /> Preview CV
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateCandidateRow(c._id, {
                                maskContactDetails: !c.maskContactDetails,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-[#E2E6E3] px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <Lock className="h-3 w-3" />
                            {c.maskContactDetails ? 'Masked' : 'Visible'}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {c.deliveryStatus === 'draft' && (
                            <button
                              type="button"
                              onClick={() => updateCandidateRow(c._id, { deliveryStatus: 'delivered' })}
                              className="rounded bg-[#1E354D] px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Deliver Now
                            </button>
                          )}
                          {c.deliveryStatus === 'delivered' && (
                            <button
                              type="button"
                              onClick={() => updateCandidateRow(c._id, { deliveryStatus: 'withdrawn' })}
                              className="rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                            >
                              Withdraw
                            </button>
                          )}
                          {!selected.invoice && (
                            <button
                              type="button"
                              onClick={() =>
                                setInvoiceModal({
                                  candidate: c,
                                  finalCTC: String(
                                    c.finalAnnualCTCINR ||
                                      selected.finalAnnualCTCINR ||
                                      c.expectedCTCINR ||
                                      selected.maxAnnualCTCINR ||
                                      ''
                                  ),
                                  feePercent: String(selected.agreedFeePercent ?? 10),
                                  gstPercent: String(selected.gstPercent ?? 18),
                                  dueDays: '15',
                                })
                              }
                              className="rounded bg-[#079B55] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#056B3C]"
                            >
                              Mark Hired &amp; Invoice
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD CV / ATTACH LEAD MODAL */}
      {cvModalOpen && selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCvModalOpen(false)}
        >
          <form
            onSubmit={submitCuratedCv}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto space-y-4 rounded-xl bg-white p-6 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-[#151515]">
                Add Executive CV
              </h3>
              <button type="button" onClick={() => setCvModalOpen(false)}>
                <X className="h-4 w-4 text-[#5C6460]" />
              </button>
            </div>

            <div className="flex gap-1 rounded-lg bg-[#F7F8F6] p-1">
              <button
                type="button"
                onClick={() => setCvSourceTab('upload')}
                className={`flex-1 rounded-md px-3 py-1.5 font-semibold ${
                  cvSourceTab === 'upload' ? 'bg-white shadow-sm' : 'text-[#5C6460]'
                }`}
              >
                Upload New Profile
              </button>
              <button
                type="button"
                onClick={() => setCvSourceTab('lead')}
                className={`flex-1 rounded-md px-3 py-1.5 font-semibold ${
                  cvSourceTab === 'lead' ? 'bg-white shadow-sm' : 'text-[#5C6460]'
                }`}
              >
                Attach Existing Lead
              </button>
            </div>

            {cvSourceTab === 'lead' && (
              <div className="space-y-2 rounded-lg border border-[#E2E6E3] p-3">
                <input
                  value={leadQuery}
                  onChange={(e) => searchLeads(e.target.value)}
                  placeholder="Search Candidate Leads by name, role, city..."
                  className="w-full rounded-lg border border-[#E2E6E3] px-3 py-1.5 text-xs"
                />
                <div className="max-h-36 divide-y divide-[#E2E6E3] overflow-y-auto">
                  {leads.map((l) => (
                    <button
                      key={l._id}
                      type="button"
                      onClick={() => {
                        setCvForm((prev) => ({
                          ...prev,
                          sourceLeadId: l._id,
                          fullName: l.fullName || '',
                          email: l.email || '',
                          phone: l.phone || '',
                          currentTitle: l.designation || '',
                          currentCompany: l.previousCompany || '',
                          location: l.location || '',
                          totalExpYears: String(l.experienceYears ?? 0),
                          noticePeriod: l.noticePeriod || '',
                          qualification: l.qualification || '',
                        }));
                        setCvSourceTab('upload');
                        flash('success', `Loaded ${l.fullName} from Candidate Leads.`);
                      }}
                      className="flex w-full items-center justify-between py-2 text-left hover:bg-[#F7F8F6]"
                    >
                      <span>
                        <strong>{l.fullName}</strong> · {l.designation || '—'} · {l.location || '—'}
                      </span>
                      <span className="text-[11px] font-semibold text-[#1E354D]">Select</span>
                    </button>
                  ))}
                  {leads.length === 0 && (
                    <p className="py-3 text-center text-[#5C6460]">No matching leads found.</p>
                  )}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block font-semibold">Full Name *</label>
                <input
                  required
                  value={cvForm.fullName}
                  onChange={(e) => setCvForm({ ...cvForm, fullName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Anonymized Label (if masked)</label>
                <input
                  value={cvForm.anonymizedLabel}
                  onChange={(e) => setCvForm({ ...cvForm, anonymizedLabel: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Current Role / Title *</label>
                <input
                  required
                  value={cvForm.currentTitle}
                  onChange={(e) => setCvForm({ ...cvForm, currentTitle: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Current Company</label>
                <input
                  value={cvForm.currentCompany}
                  onChange={(e) => setCvForm({ ...cvForm, currentCompany: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Email</label>
                <input
                  type="email"
                  value={cvForm.email}
                  onChange={(e) => setCvForm({ ...cvForm, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Phone</label>
                <input
                  value={cvForm.phone}
                  onChange={(e) => setCvForm({ ...cvForm, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Experience (yrs)</label>
                <input
                  type="number"
                  min={0}
                  value={cvForm.totalExpYears}
                  onChange={(e) => setCvForm({ ...cvForm, totalExpYears: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold">Location</label>
                <input
                  value={cvForm.location}
                  onChange={(e) => setCvForm({ ...cvForm, location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Current Annual CTC (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={cvForm.currentCTCINR}
                  onChange={(e) => setCvForm({ ...cvForm, currentCTCINR: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold">Expected Annual CTC (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={cvForm.expectedCTCINR}
                  onChange={(e) => setCvForm({ ...cvForm, expectedCTCINR: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold">Notice Period</label>
                <input
                  value={cvForm.noticePeriod}
                  onChange={(e) => setCvForm({ ...cvForm, noticePeriod: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold">Qualification</label>
                <input
                  value={cvForm.qualification}
                  onChange={(e) => setCvForm({ ...cvForm, qualification: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold">Key Achievements (one per line)</label>
                <textarea
                  rows={3}
                  value={cvForm.achievementsText}
                  onChange={(e) => setCvForm({ ...cvForm, achievementsText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold">Executive Summary for Employer</label>
                <textarea
                  rows={2}
                  value={cvForm.adminSummary}
                  onChange={(e) => setCvForm({ ...cvForm, adminSummary: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3.5 py-2 font-semibold">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingCv ? 'Uploading...' : cvDoc ? `Replace: ${cvDoc.fileName}` : 'Upload CV PDF/DOCX'}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    className="hidden"
                    disabled={uploadingCv}
                    onChange={(e) => handleUploadCv(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={cvForm.maskContactDetails}
                  onChange={(e) => setCvForm({ ...cvForm, maskContactDetails: e.target.checked })}
                />
                Mask candidate name, company &amp; contact details until hired
              </label>
              <div className="sm:col-span-2 flex gap-4">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={cvForm.deliveryStatus === 'draft'}
                    onChange={() => setCvForm({ ...cvForm, deliveryStatus: 'draft' })}
                  />
                  Save as Draft
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={cvForm.deliveryStatus === 'delivered'}
                    onChange={() => setCvForm({ ...cvForm, deliveryStatus: 'delivered' })}
                  />
                  Deliver Immediately to Employer
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCvModalOpen(false)}
                className="rounded-lg border border-[#E2E6E3] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCv || uploadingCv}
                className="rounded-lg bg-[#1E354D] px-5 py-2 font-semibold text-white hover:bg-[#152638] disabled:opacity-60"
              >
                {savingCv ? 'Saving...' : 'Save Executive CV'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* GENERATE GST INVOICE MODAL */}
      {invoiceModal && selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setInvoiceModal(null)}
        >
          <form
            onSubmit={handleGenerateInvoice}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-[#151515]">
                Mark Hired &amp; Generate Invoice
              </h3>
              <button type="button" onClick={() => setInvoiceModal(null)}>
                <X className="h-4 w-4 text-[#5C6460]" />
              </button>
            </div>
            <p className="text-[#5C6460]">
              Hired Candidate: <strong className="text-[#151515]">{invoiceModal.candidate.fullName}</strong>
            </p>
            <div>
              <label className="block font-semibold">Confirmed Final Annual CTC (₹) *</label>
              <input
                type="number"
                min={1}
                required
                value={invoiceModal.finalCTC}
                onChange={(e) => setInvoiceModal({ ...invoiceModal, finalCTC: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold">Fee %</label>
                <input
                  type="number"
                  min={0.1}
                  max={100}
                  step={0.5}
                  required
                  value={invoiceModal.feePercent}
                  onChange={(e) => setInvoiceModal({ ...invoiceModal, feePercent: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold">GST %</label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  required
                  value={invoiceModal.gstPercent}
                  onChange={(e) => setInvoiceModal({ ...invoiceModal, gstPercent: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold">Due (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  required
                  value={invoiceModal.dueDays}
                  onChange={(e) => setInvoiceModal({ ...invoiceModal, dueDays: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1.5 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] p-3.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#5C6460]">Placement Fee ({invoiceModal.feePercent}%)</span>
                <span>{formatINR(invSubtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6460]">GST ({invoiceModal.gstPercent}%)</span>
                <span>{formatINR(invGst)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E2E6E3] pt-1.5 text-sm font-bold text-[#151515]">
                <span>Total Invoice Amount</span>
                <span>{formatINR(invSubtotal + invGst)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInvoiceModal(null)}
                className="rounded-lg border border-[#E2E6E3] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={issuingInvoice}
                className="rounded-lg bg-[#079B55] px-5 py-2 font-semibold text-white hover:bg-[#056B3C] disabled:opacity-60"
              >
                {issuingInvoice ? 'Issuing...' : 'Generate GST Invoice'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PREVIEW MODAL */}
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
              <button type="button" onClick={() => setPreviewDoc(null)}>
                <X className="h-4 w-4 text-[#5C6460]" />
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
