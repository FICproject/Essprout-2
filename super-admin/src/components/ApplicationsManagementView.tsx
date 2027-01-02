import React, { useEffect, useState } from 'react';
import { Building2, Download, Eye, FileText, RotateCcw, Search, X } from 'lucide-react';
import { adminApi } from '../lib/api';
import {
  downloadDocFile,
  getPreviewBlobUrl,
  isImageDocUrl,
  isPdfDocUrl,
  revokePreviewUrl,
  type PreviewUrlResult,
} from '../lib/docPreview';

interface ApplicationRow {
  _id: string;
  applicationCode?: string;
  status: string;
  hiringChannel?: string;
  resumeFileName?: string;
  resumeKey?: string;
  coverNote?: string;
  rejectionReason?: string;
  createdAt?: string;
  candidateId?: { _id?: string; fullName?: string; email?: string; phone?: string } | null;
  jobId?: {
    _id?: string;
    title?: string;
    location?: string;
    jobType?: string;
    category?: string;
    classification?: string;
    salaryMin?: number;
    salaryMax?: number;
  } | null;
  companyId?: { _id?: string; name?: string; logoUrl?: string } | null;
  applicantSnapshot?: {
    fullName?: string;
    email?: string;
    phone?: string;
    dateOfBirth?: string;
    gender?: string;
    currentLocation?: string;
    highestQualification?: string;
    college?: string;
    yearOfPassing?: string;
    experienceLevel?: string;
    currentCompany?: string;
  };
  additionalDetails?: {
    expectedSalary?: string;
    noticePeriod?: string;
    currentCompany?: string;
    relevantExperience?: string;
    technicalSkills?: string;
    interestReason?: string;
  };
  questionAnswers?: Array<{
    questionId: string;
    prompt: string;
    answer: string;
  }>;
}

const STATUS_LABELS: Record<string, string> = {
  applied: 'Applied',
  under_review: 'Under Review',
  screening: 'Screening',
  shortlisted: 'Shortlisted',
  interview_scheduled: 'Interview Scheduled',
  interview_completed: 'Interview Completed',
  selected: 'Selected',
  offer_released: 'Offer Released',
  offer_accepted: 'Offer Accepted',
  joined: 'Joined',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  on_hold: 'On Hold',
  not_attended: 'Not Attended',
};

function getStatusBadgeClass(status: string): string {
  switch (String(status || '').toLowerCase()) {
    case 'selected':
    case 'offer_accepted':
    case 'joined':
      return 'border border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'withdrawn':
    case 'rejected':
    case 'not_attended':
      return 'border border-red-200 bg-red-50 text-red-700';
    case 'shortlisted':
    case 'interview_scheduled':
    case 'interview_completed':
    case 'offer_released':
      return 'border border-blue-200 bg-blue-50 text-blue-700';
    case 'on_hold':
      return 'border border-slate-200 bg-slate-100 text-slate-700';
    default:
      return 'border border-amber-200 bg-[#FFF4DC] text-[#152638]';
  }
}

export function ApplicationsManagementView() {
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [meta, setMeta] = useState<{ totalAll?: number; statusCounts?: Record<string, number> } | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<ApplicationRow | null>(null);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string } | null>(null);
  const [previewResolved, setPreviewResolved] = useState<PreviewUrlResult | null>(null);

  useEffect(() => {
    if (!previewDoc?.url) {
      setPreviewResolved(null);
      return;
    }
    const next = getPreviewBlobUrl(previewDoc.url);
    setPreviewResolved(next);
    return () => revokePreviewUrl(next);
  }, [previewDoc?.url]);

  const loadApplications = (
    overrideStatus?: string,
    overrideSearch?: string,
    overrideStartDate?: string,
    overrideEndDate?: string
  ) => {
    const nextStatus = overrideStatus ?? statusFilter;
    const nextSearch = overrideSearch ?? search;
    const nextStart = overrideStartDate ?? startDate;
    const nextEnd = overrideEndDate ?? endDate;
    setLoading(true);
    setError('');
    const params: Record<string, string> = {};
    if (nextStatus && nextStatus !== 'all') params.status = nextStatus;
    if (nextSearch.trim()) params.q = nextSearch.trim();
    if (nextStart) params.startDate = nextStart;
    if (nextEnd) params.endDate = nextEnd;
    adminApi
      .get('/admin/applications', { params })
      .then((res) => {
        setApplications(Array.isArray(res.data?.data) ? res.data.data : []);
        if (res.data?.meta) setMeta(res.data.meta);
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load applications.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadApplications();
  }, [statusFilter, startDate, endDate]);

  useEffect(() => {
    if (!selected) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selected]);

  const handleReset = () => {
    setSearch('');
    setStatusFilter('all');
    setStartDate('');
    setEndDate('');
    loadApplications('all', '', '', '');
  };

  const resolveResumeUrl = async (app: ApplicationRow): Promise<string | null> => {
    const key = app.resumeKey?.trim();
    if (!key) return null;
    if (/^(data:|https?:\/\/|\/)/i.test(key)) return key;
    const { data } = await adminApi.post('/storage/signed-download', { key });
    return data?.data?.downloadUrl || data?.data?.url || null;
  };

  const handleResumeAction = async (app: ApplicationRow, mode: 'view' | 'download') => {
    setResumeBusy(true);
    setError('');
    try {
      const url = await resolveResumeUrl(app);
      if (!url) {
        setError('Resume file is unavailable for this application.');
        return;
      }
      const label = app.resumeFileName || 'resume.pdf';
      if (mode === 'view') {
        setPreviewDoc({ label, url });
      } else {
        downloadDocFile(url, label);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not access resume file.');
    } finally {
      setResumeBusy(false);
    }
  };

  const visibleApps = applications.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [
      a.applicationCode,
      a.candidateId?.fullName,
      a.candidateId?.email,
      a.candidateId?.phone,
      a.applicantSnapshot?.fullName,
      a.applicantSnapshot?.email,
      a.jobId?.title,
      a.jobId?.location,
      a.companyId?.name,
    ]
      .filter(Boolean)
      .some((val) => String(val).toLowerCase().includes(q));
  });

  const sc = meta?.statusCounts;
  const sumKeys = (keys: string[]) =>
    sc ? keys.reduce((acc, k) => acc + Number(sc[k] ?? 0), 0) : 0;

  const stats = sc
    ? {
        total: Number(meta?.totalAll ?? Object.values(sc).reduce((a, b) => a + Number(b || 0), 0)),
        applied: sumKeys(['applied', 'under_review', 'screening']),
        shortlisted: sumKeys(['shortlisted', 'interview_scheduled', 'interview_completed']),
        selected: sumKeys(['selected', 'offer_released', 'offer_accepted', 'joined']),
        withdrawnOrRejected: sumKeys(['withdrawn', 'rejected']),
      }
    : {
        total: applications.length,
        applied: applications.filter((a) => ['applied', 'under_review', 'screening'].includes(a.status)).length,
        shortlisted: applications.filter((a) => ['shortlisted', 'interview_scheduled', 'interview_completed'].includes(a.status)).length,
        selected: applications.filter((a) => ['selected', 'offer_released', 'offer_accepted', 'joined'].includes(a.status)).length,
        withdrawnOrRejected: applications.filter((a) => ['withdrawn', 'rejected'].includes(a.status)).length,
      };

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#151515] sm:text-3xl">
          Application Management
        </h1>
        <p className="mt-1 text-xs text-[#5C6460] sm:text-sm">
          Track and inspect all job applications submitted by registered candidates across employers.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#5C6460]">Total Applications</p>
          <p className="mt-1 font-sans text-xl font-bold tabular-nums text-[#151515]">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#5C6460]">Applied / Review</p>
          <p className="mt-1 font-sans text-xl font-bold tabular-nums text-[#152638]">{stats.applied}</p>
        </div>
        <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#5C6460]">Shortlisted / Interview</p>
          <p className="mt-1 font-sans text-xl font-bold tabular-nums text-blue-700">{stats.shortlisted}</p>
        </div>
        <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#5C6460]">Selected / Joined</p>
          <p className="mt-1 font-sans text-xl font-bold tabular-nums text-emerald-700">{stats.selected}</p>
        </div>
        <div className="col-span-2 rounded-xl border border-[#E2E6E3] bg-white p-3.5 sm:col-span-1">
          <p className="text-[11px] font-medium text-[#5C6460]">Withdrawn / Rejected</p>
          <p className="mt-1 font-sans text-xl font-bold tabular-nums text-red-700">{stats.withdrawnOrRejected}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="w-full min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto] lg:items-end">
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="app-search" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
              Search Applications
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C6460]" />
              <input
                id="app-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Candidate name, email, job title, company, or ID..."
                className="w-full rounded-xl border border-[#E2E6E3] py-2 pl-9 pr-3.5 text-sm focus:border-[#1E354D] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label htmlFor="app-status" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
              Status
            </label>
            <select
              id="app-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2 text-sm focus:border-[#1E354D] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="applied">Applied</option>
              <option value="under_review">Under Review</option>
              <option value="screening">Screening</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="interview_scheduled">Interview Scheduled</option>
              <option value="selected">Selected</option>
              <option value="offer_released">Offer Released</option>
              <option value="joined">Joined</option>
              <option value="rejected">Rejected</option>
              <option value="withdrawn">Withdrawn</option>
            </select>
          </div>
          <div>
            <label htmlFor="app-start-date" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
              From Date
            </label>
            <input
              id="app-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#1E354D] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="app-end-date" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
              To Date
            </label>
            <input
              id="app-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#1E354D] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E2E6E3] px-4 py-2 text-sm font-medium text-[#151515] hover:border-[#1E354D] lg:flex-none"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="mt-4 space-y-3 md:hidden">
          {loading ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">Loading applications...</p>
          ) : visibleApps.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">No applications found.</p>
          ) : (
            visibleApps.map((app) => {
              const candName = app.applicantSnapshot?.fullName || app.candidateId?.fullName || 'Candidate';
              const candEmail = app.applicantSnapshot?.email || app.candidateId?.email || '—';
              const jobTitle = app.jobId?.title || 'Job Unavailable';
              const compName = app.companyId?.name || '—';
              return (
                <div
                  key={app._id}
                  onClick={() => setSelected(app)}
                  className="cursor-pointer space-y-2.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 transition hover:border-[#1E354D]/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#151515]">{candName}</p>
                      <p className="truncate text-[11px] text-[#5C6460]">{candEmail}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${getStatusBadgeClass(app.status)}`}
                    >
                      {STATUS_LABELS[app.status] || String(app.status || '').replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-xs">
                    <p className="font-semibold text-[#1E354D]">{jobTitle}</p>
                    <p className="text-[11px] text-[#5C6460]">
                      {[compName, app.jobId?.location].filter(Boolean).join(' • ')}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E2E6E3] pt-2 text-[11px] text-[#5C6460]">
                    <span>{app.createdAt ? new Date(app.createdAt).toLocaleDateString('en-IN') : '—'}</span>
                    <span className="font-semibold text-[#1E354D]">View Details →</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="mt-4 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E6E3] text-xs font-semibold uppercase text-[#5C6460]">
                <th className="px-3 py-3">Candidate</th>
                <th className="px-3 py-3">Job Title</th>
                <th className="px-3 py-3">Company</th>
                <th className="px-3 py-3">Applied Date</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-xs text-[#5C6460]">
                    Loading applications...
                  </td>
                </tr>
              ) : visibleApps.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-xs text-[#5C6460]">
                    No applications found.
                  </td>
                </tr>
              ) : (
                visibleApps.map((app) => {
                  const candName = app.applicantSnapshot?.fullName || app.candidateId?.fullName || 'Candidate';
                  const candEmail = app.applicantSnapshot?.email || app.candidateId?.email || '—';
                  const candPhone = app.applicantSnapshot?.phone || app.candidateId?.phone || '';
                  return (
                    <tr
                      key={app._id}
                      onClick={() => setSelected(app)}
                      className="cursor-pointer transition hover:bg-[#F7F8F6]"
                    >
                      <td className="px-3 py-3">
                        <p className="font-semibold text-[#151515]">{candName}</p>
                        <p className="text-xs text-[#5C6460]">
                          {[candEmail, candPhone].filter(Boolean).join(' • ')}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#151515]">{app.jobId?.title || 'Job Unavailable'}</p>
                        <p className="text-xs text-[#5C6460]">
                          {[app.jobId?.location, app.jobId?.jobType].filter(Boolean).join(' • ') || '—'}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E6E3] bg-white">
                            {app.companyId?.logoUrl ? (
                              <img src={app.companyId.logoUrl} alt={app.companyId.name || ''} className="h-full w-full object-contain p-0.5" />
                            ) : (
                              <Building2 className="h-3.5 w-3.5 text-[#1E354D]" />
                            )}
                          </div>
                          <span className="text-xs font-medium text-[#151515]">{app.companyId?.name || '—'}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#5C6460]">
                        {app.createdAt ? new Date(app.createdAt).toLocaleDateString('en-IN') : '—'}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${getStatusBadgeClass(app.status)}`}
                        >
                          {STATUS_LABELS[app.status] || String(app.status || '').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(app);
                          }}
                          className="rounded-lg border border-[#E2E6E3] px-3 py-1 text-xs font-semibold text-[#1E354D] hover:border-[#1E354D]"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E6E3] px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate font-serif text-lg font-bold text-[#151515]">
                    {selected.jobId?.title || 'Application Details'}
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${getStatusBadgeClass(selected.status)}`}
                  >
                    {STATUS_LABELS[selected.status] || selected.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#5C6460]">
                  {selected.companyId?.name || '—'} • ID: {selected.applicationCode || selected._id.slice(-8).toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close application details"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#5C6460] hover:bg-[#F7F8F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs sm:p-5">
              <div className="grid gap-3 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3.5 sm:grid-cols-2">
                <div>
                  <p className="font-bold uppercase tracking-wide text-[#5C6460]">Candidate Details</p>
                  <div className="mt-2 space-y-1">
                    <p><span className="font-semibold text-[#151515]">Name:</span> {selected.applicantSnapshot?.fullName || selected.candidateId?.fullName || '—'}</p>
                    <p className="break-all"><span className="font-semibold text-[#151515]">Email:</span> {selected.applicantSnapshot?.email || selected.candidateId?.email || '—'}</p>
                    <p><span className="font-semibold text-[#151515]">Phone:</span> {selected.applicantSnapshot?.phone || selected.candidateId?.phone || '—'}</p>
                    <p><span className="font-semibold text-[#151515]">Location:</span> {selected.applicantSnapshot?.currentLocation || '—'}</p>
                  </div>
                </div>
                <div>
                  <p className="font-bold uppercase tracking-wide text-[#5C6460]">Education &amp; Experience</p>
                  <div className="mt-2 space-y-1">
                    <p><span className="font-semibold text-[#151515]">Qualification:</span> {selected.applicantSnapshot?.highestQualification || '—'}</p>
                    <p><span className="font-semibold text-[#151515]">College:</span> {selected.applicantSnapshot?.college || '—'}</p>
                    <p><span className="font-semibold text-[#151515]">Passing Year:</span> {selected.applicantSnapshot?.yearOfPassing || '—'}</p>
                    <p className="capitalize"><span className="font-semibold text-[#151515]">Level:</span> {selected.applicantSnapshot?.experienceLevel || '—'}</p>
                  </div>
                </div>
              </div>

              {(selected.resumeFileName || selected.resumeKey) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-[#1E354D]" />
                    <span className="truncate font-medium text-[#151515]">
                      Resume: {selected.resumeFileName || selected.resumeKey}
                    </span>
                  </div>
                  {selected.resumeKey && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={resumeBusy}
                        onClick={() => handleResumeAction(selected, 'view')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1E354D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#152638] disabled:opacity-50"
                      >
                        <Eye className="h-3 w-3" /> View
                      </button>
                      <button
                        type="button"
                        disabled={resumeBusy}
                        onClick={() => handleResumeAction(selected, 'download')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E354D] hover:border-[#1E354D] disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" /> Download
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selected.additionalDetails &&
                Object.values(selected.additionalDetails).some(Boolean) && (
                  <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
                    <p className="mb-2 font-bold uppercase tracking-wide text-[#5C6460]">Additional Details</p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {selected.additionalDetails.expectedSalary && (
                        <p><span className="font-semibold">Expected Salary:</span> {selected.additionalDetails.expectedSalary}</p>
                      )}
                      {selected.additionalDetails.noticePeriod && (
                        <p><span className="font-semibold">Notice Period:</span> {selected.additionalDetails.noticePeriod}</p>
                      )}
                      {selected.additionalDetails.currentCompany && (
                        <p><span className="font-semibold">Current Company:</span> {selected.additionalDetails.currentCompany}</p>
                      )}
                      {selected.additionalDetails.relevantExperience && (
                        <p><span className="font-semibold">Relevant Exp:</span> {selected.additionalDetails.relevantExperience}</p>
                      )}
                      {selected.additionalDetails.technicalSkills && (
                        <p className="sm:col-span-2"><span className="font-semibold">Skills:</span> {selected.additionalDetails.technicalSkills}</p>
                      )}
                      {selected.additionalDetails.interestReason && (
                        <p className="sm:col-span-2"><span className="font-semibold">Interest Reason:</span> {selected.additionalDetails.interestReason}</p>
                      )}
                    </div>
                  </div>
                )}

              {Array.isArray(selected.questionAnswers) && selected.questionAnswers.length > 0 && (
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
                  <p className="mb-2 font-bold uppercase tracking-wide text-[#5C6460]">Screening Answers</p>
                  <div className="space-y-2">
                    {selected.questionAnswers.map((qa, idx) => (
                      <div key={qa.questionId || idx} className="rounded-lg bg-[#F7F8F6] px-3 py-2">
                        <p className="font-semibold text-[#151515]">{qa.prompt}</p>
                        <p className="mt-0.5 text-[#5C6460]">{qa.answer || '—'}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selected.coverNote && (
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
                  <p className="mb-1 font-bold uppercase tracking-wide text-[#5C6460]">Cover Note</p>
                  <p className="whitespace-pre-line text-[#151515]">{selected.coverNote}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {previewDoc && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6E3] px-4 py-3 sm:px-5">
              <h3 className="truncate font-serif text-base font-bold text-[#151515] sm:text-lg">
                {previewDoc.label}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadDocFile(previewDoc.url, previewDoc.label)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1E354D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#152638]"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg border border-[#E2E6E3] px-3 py-1.5 text-xs font-semibold text-[#5C6460] hover:bg-[#F7F8F6]"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#F7F8F6] p-3 sm:p-4">
              {!previewResolved?.url ? (
                <p className="text-xs text-[#5C6460]">Preparing preview...</p>
              ) : isImageDocUrl(previewDoc.url, previewDoc.label) ? (
                <img
                  src={previewResolved.url}
                  alt={previewDoc.label}
                  className="max-h-full max-w-full rounded-lg border border-[#E2E6E3] bg-white object-contain shadow-sm"
                />
              ) : isPdfDocUrl(previewDoc.url, previewDoc.label) ? (
                <iframe
                  title={previewDoc.label}
                  src={previewResolved.url}
                  className="h-full w-full rounded-lg border border-[#E2E6E3] bg-white"
                />
              ) : (
                <div className="max-w-md space-y-3 rounded-xl border border-[#E2E6E3] bg-white p-6 text-center text-xs text-[#5C6460]">
                  <p>Inline preview is not available for this file type. Use Download to inspect it.</p>
                  <button
                    type="button"
                    onClick={() => downloadDocFile(previewDoc.url, previewDoc.label)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E354D] px-4 py-2 font-semibold text-white hover:bg-[#152638]"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Resume
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
