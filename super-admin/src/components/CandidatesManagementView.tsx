import React, { useEffect, useState } from 'react';
import { Search, ArrowLeft, Building2, Download, Eye } from 'lucide-react';
import { adminApi } from '../lib/api';
import {
  downloadDocFile,
  getPreviewBlobUrl,
  isImageDocUrl,
  isPdfDocUrl,
  revokePreviewUrl,
  type PreviewUrlResult,
} from '../lib/docPreview';

interface CandidateRow {
  _id: string;
  fullName: string;
  email: string;
  phone?: string;
  isVerified?: boolean;
  planType?: 'Free' | 'Paid';
  isActive?: boolean;
  jobType?: string;
  classification?: string;
  createdAt?: string;
}

export function CandidatesManagementView() {
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [candidateDetails, setCandidateDetails] = useState<any>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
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

  async function handleResumeAction(resume: any, mode: 'view' | 'download') {
    setResumeBusy(true);
    setError(null);
    try {
      let url: string | null = resume?.url || null;
      const key = resume?.s3Key || resume?.key;
      if (!url && key) {
        if (/^(data:|https?:\/\/|\/)/i.test(String(key))) {
          url = String(key);
        } else {
          const { data } = await adminApi.post('/storage/signed-download', { key });
          url = data?.data?.downloadUrl || data?.data?.url || null;
        }
      }
      if (!url) {
        setError('Resume file is unavailable for this candidate.');
        return;
      }
      const label = resume?.fileName || 'resume.pdf';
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
  }

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(t);
  }, [feedback]);

  async function openCandidateDetails(candidateId: string) {
    setSelectedCandidateId(candidateId);
    setDetailsLoading(true);
    setCandidateDetails(null);
    setExpandedAppId(null);
    try {
      const { data } = await adminApi.get(`/admin/candidates/${candidateId}/details`);
      setCandidateDetails(data?.data || null);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to load candidate details.';
      setError(msg);
    } finally {
      setDetailsLoading(false);
    }
  }

  async function loadCandidates() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await adminApi.get('/admin/users', {
        params: { role: 'candidate' },
      });
      setCandidates(Array.isArray(data?.data) ? data.data : []);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to load candidates.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCandidates();
  }, []);

  async function toggleStatus(user: CandidateRow) {
    const nextActive = user.isActive === false;
    setTogglingId(user._id);
    setError(null);
    setFeedback(null);
    try {
      const { data } = await adminApi.patch(`/admin/users/${user._id}`, {
        isActive: nextActive,
      });
      const updatedActive =
        typeof data?.data?.isActive === 'boolean' ? data.data.isActive : nextActive;
      setCandidates((prev) =>
        prev.map((c) => (c._id === user._id ? { ...c, isActive: updatedActive } : c))
      );
      setFeedback(
        `${user.fullName || 'Candidate'} ${updatedActive ? 'activated' : 'suspended'} successfully.`
      );
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        `Failed to ${nextActive ? 'activate' : 'suspend'} candidate.`;
      setError(msg);
    } finally {
      setTogglingId(null);
    }
  }

  function getApplicationStatusBadgeClass(status: string): string {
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

  const filtered = candidates.filter((c) => {
    const matchesSearch =
      !search.trim() ||
      c.fullName?.toLowerCase().includes(search.toLowerCase()) ||
      c.email?.toLowerCase().includes(search.toLowerCase()) ||
      c.phone?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && c.isActive !== false) ||
      (statusFilter === 'suspended' && c.isActive === false);
    const matchesPlan =
      planFilter === 'all' ||
      (planFilter === 'paid' && c.planType === 'Paid') ||
      (planFilter === 'free' && c.planType !== 'Paid');
    return matchesSearch && matchesStatus && matchesPlan;
  });

  if (selectedCandidateId) {
    const u = candidateDetails?.user;
    const p = candidateDetails?.profile;
    const sub = candidateDetails?.subscription;
    const apps: any[] = candidateDetails?.applications || [];
    const planType = candidateDetails?.planType || 'Free';
    const latestResume =
      Array.isArray(p?.resumes) && p.resumes.length > 0
        ? p.resumes[p.resumes.length - 1]
        : null;

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => {
            setSelectedCandidateId(null);
            setCandidateDetails(null);
          }}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C6460] hover:text-[#1E354D]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Candidates Management
        </button>

        {detailsLoading ? (
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-10 text-center text-sm text-[#5C6460]">
            Loading candidate profile...
          </div>
        ) : !u ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            {error || 'Candidate details not found.'}
          </div>
        ) : (
          <>
            {/* Profile Header */}
            <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#1E354D] text-lg font-bold text-white">
                    {(u.fullName || 'C').charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h1 className="font-serif text-2xl font-bold text-[#151515]">{u.fullName}</h1>
                    <p className="text-xs text-[#5C6460]">
                      {u.email} {u.phone ? `• ${u.phone}` : ''}
                    </p>
                    {p?.headline && (
                      <p className="mt-1 text-xs font-medium text-[#1E354D]">{p.headline}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      planType === 'Paid'
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {planType} Plan
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      u.isActive !== false
                        ? 'bg-[#FFF4DC] text-[#152638]'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {u.isActive !== false ? 'Active' : 'Suspended'}
                  </span>
                </div>
              </div>

              <div className="mt-6 grid gap-4 border-t border-[#E2E6E3] pt-5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <p className="text-[#5C6460]">Current City</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">{p?.currentCity || '—'}</p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Preferred Locations</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {p?.preferredLocations?.length ? p.preferredLocations.join(', ') : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Qualification</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">{p?.qualification || '—'}</p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Experience</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {p?.experienceYears != null ? `${p.experienceYears} years` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Expected Salary</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {p?.expectedSalaryINR
                      ? `₹${Number(p.expectedSalaryINR).toLocaleString('en-IN')}`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Languages</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {p?.languages?.length ? p.languages.join(', ') : '—'}
                  </p>
                </div>
              </div>

              {p?.skills?.length > 0 && (
                <div className="mt-5 border-t border-[#E2E6E3] pt-4">
                  <p className="text-xs font-semibold text-[#151515]">Skills</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.skills.map((s: string) => (
                      <span
                        key={s}
                        className="rounded-full bg-[#EAEFF5] px-2.5 py-0.5 text-[11px] font-medium text-[#1E354D]"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {latestResume && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] px-4 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#151515]">Resume: {latestResume.fileName || 'Candidate Resume'}</p>
                    {latestResume.uploadedAt && (
                      <p className="text-[11px] text-[#5C6460]">
                        Uploaded {new Date(latestResume.uploadedAt).toLocaleDateString('en-IN')}
                      </p>
                    )}
                  </div>
                  {latestResume.url || latestResume.s3Key || latestResume.key ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={resumeBusy}
                        onClick={() => handleResumeAction(latestResume, 'view')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1E354D] px-3 py-1.5 font-semibold text-white hover:bg-[#152638] disabled:opacity-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      <button
                        type="button"
                        disabled={resumeBusy}
                        onClick={() => handleResumeAction(latestResume, 'download')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 font-semibold text-[#1E354D] hover:border-[#1E354D] disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#5C6460]">File not available</span>
                  )}
                </div>
              )}
            </div>

            {/* Subscription Details */}
            <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
              <h2 className="font-serif text-lg font-bold text-[#151515]">Subscription Details</h2>
              <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-[#5C6460]">Current Plan Type</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">{planType}</p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Plan Name</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {sub?.planName || sub?.planCode || (planType === 'Paid' ? 'Premium Plan' : 'Free Plan')}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Start Date</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {sub?.startsAt || sub?.startDate
                      ? new Date(sub.startsAt || sub.startDate).toLocaleDateString('en-IN')
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6460]">Expiry Date</p>
                  <p className="mt-0.5 font-semibold text-[#151515]">
                    {sub?.endsAt || sub?.endDate
                      ? new Date(sub.endsAt || sub.endDate).toLocaleDateString('en-IN')
                      : '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Applied Jobs */}
            <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
              <h2 className="font-serif text-lg font-bold text-[#151515]">
                Applied Jobs ({apps.length})
              </h2>
              {apps.length === 0 ? (
                <p className="mt-3 text-xs text-[#5C6460]">
                  This candidate has not applied to any jobs yet.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {apps.map((app) => {
                    const job = app.jobId || {};
                    const company = job.companyId || {};
                    const isExpanded = expandedAppId === app._id;
                    return (
                      <div
                        key={app._id}
                        className="rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-4"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setExpandedAppId(isExpanded ? null : app._id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              setExpandedAppId(isExpanded ? null : app._id);
                            }
                          }}
                          className="flex cursor-pointer flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E2E6E3] bg-white">
                              {company.logoUrl ? (
                                <img
                                  src={company.logoUrl}
                                  alt={company.name || 'Company'}
                                  className="h-full w-full object-contain p-1"
                                />
                              ) : (
                                <Building2 className="h-5 w-5 text-[#1E354D]" />
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#151515]">
                                {job.title || 'Job Unavailable'}
                              </p>
                              <p className="text-xs text-[#5C6460]">
                                {[company.name, job.location, job.jobType, job.category]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-[#5C6460]">
                              {app.createdAt
                                ? new Date(app.createdAt).toLocaleDateString('en-IN')
                                : ''}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${getApplicationStatusBadgeClass(app.status)}`}
                            >
                              {String(app.status || 'applied').replace(/_/g, ' ')}
                            </span>
                          </div>
                        </div>
                        {isExpanded && job.description && (
                          <div className="mt-3 border-t border-[#E2E6E3] pt-3 text-xs text-[#5C6460]">
                            <p className="font-semibold text-[#151515]">Job Description</p>
                            <p className="mt-1 whitespace-pre-line">{job.description}</p>
                            {job.salaryMin != null && job.salaryMax != null && (
                              <p className="mt-2 font-semibold text-[#151515]">
                                Salary: ₹{Number(job.salaryMin).toLocaleString('en-IN')} – ₹
                                {Number(job.salaryMax).toLocaleString('en-IN')}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#151515]">Candidates Management</h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          View, filter, and manage registered candidate accounts on ESSPROUT.
        </p>
      </div>

      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative w-full sm:min-w-[240px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C6460]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate by name, email, or phone..."
              className="w-full rounded-xl border border-[#E2E6E3] py-2 pl-10 pr-3.5 text-sm focus:border-[#1E354D] focus:outline-none"
            />
          </div>
          <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:items-center sm:gap-3">
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value as 'all' | 'free' | 'paid')}
              className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-xs font-medium focus:border-[#1E354D] focus:outline-none sm:w-auto sm:px-3.5 sm:text-sm"
            >
              <option value="all">All Plans</option>
              <option value="free">Free</option>
              <option value="paid">Paid</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
              className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-xs font-medium focus:border-[#1E354D] focus:outline-none sm:w-auto sm:px-3.5 sm:text-sm"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setPlanFilter('all');
              setStatusFilter('all');
              loadCandidates();
            }}
            className="w-full rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6] sm:w-auto sm:text-sm"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}
        {feedback && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
            {feedback}
          </div>
        )}

        {/* Mobile card list */}
        <div className="mt-4 space-y-3 md:hidden">
          {loading ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">Loading candidates...</p>
          ) : filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">No candidates found.</p>
          ) : (
            filtered.map((c) => (
              <div
                key={c._id}
                onClick={() => openCandidateDetails(c._id)}
                className="cursor-pointer space-y-2.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs transition hover:border-[#1E354D]/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#151515]">{c.fullName}</p>
                    <p className="break-all text-[11px] text-[#5C6460]">{c.email}</p>
                    <p className="mt-0.5 text-[11px] text-[#5C6460]">{c.phone || '—'}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        c.planType === 'Paid'
                          ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {c.planType === 'Paid' ? 'Paid' : 'Free'}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        c.isActive !== false
                          ? 'bg-[#FFF4DC] text-[#152638]'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {c.isActive !== false ? 'Active' : 'Suspended'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-[#E2E6E3] pt-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openCandidateDetails(c._id)}
                    className="flex-1 rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#151515]"
                  >
                    View Profile
                  </button>
                  <button
                    type="button"
                    disabled={togglingId === c._id}
                    onClick={() => toggleStatus(c)}
                    className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                      c.isActive !== false
                        ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {togglingId === c._id
                      ? 'Saving...'
                      : c.isActive !== false
                      ? 'Suspend'
                      : 'Activate'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop table */}
        <div className="mt-5 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E6E3] text-xs font-semibold uppercase tracking-wide text-[#5C6460]">
                <th className="py-3 pr-4">Name</th>
                <th className="py-3 pr-4">Email</th>
                <th className="py-3 pr-4">Phone</th>
                <th className="py-3 pr-4">Plan Type</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6E3]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#5C6460]">
                    Loading candidates...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#5C6460]">
                    No candidates found.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr
                    key={c._id}
                    onClick={() => openCandidateDetails(c._id)}
                    className="cursor-pointer hover:bg-[#F7F8F6]"
                  >
                    <td className="py-3 pr-4 font-semibold text-[#151515] hover:text-[#1E354D] hover:underline">
                      {c.fullName}
                    </td>
                    <td className="py-3 pr-4 text-[#5C6460]">{c.email}</td>
                    <td className="whitespace-nowrap py-3 pr-4 text-[#5C6460]">{c.phone || '—'}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          c.planType === 'Paid'
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {c.planType === 'Paid' ? 'Paid' : 'Free'}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          c.isActive !== false
                            ? 'bg-[#FFF4DC] text-[#152638]'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {c.isActive !== false ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={togglingId === c._id}
                        onClick={() => toggleStatus(c)}
                        className={`rounded-lg border px-3 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                          c.isActive !== false
                            ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {togglingId === c._id
                          ? 'Saving...'
                          : c.isActive !== false
                          ? 'Suspend'
                          : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
