import React, { useEffect, useState } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { adminApi } from '../lib/api';

interface JobRow {
  _id: string;
  title: string;
  category: string;
  location: string;
  classification: string;
  status: string;
  companyId?: { name: string };
}

export function JobsView({ hotOnly = false }: { hotOnly?: boolean }) {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [jobTypeFilter, setJobTypeFilter] = useState<'all' | 'normal' | 'hot'>(
    hotOnly ? 'hot' : 'all'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [packages, setPackages] = useState<any[]>([]);
  const [pkgForm, setPkgForm] = useState({ name: '', durationDays: 7, priceINR: 499 });
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [appFilter, setAppFilter] = useState('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'shortlisted' | 'selected'>('all');
  const [openMenu, setOpenMenu] = useState<{ jobId: string; top: number; left: number; openUp: boolean } | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [openMenu]);

  const openJobDetail = async (jobId: string) => {
    setDetailLoading(true);
    setError('');
    try {
      const { data } = await adminApi.get(`/admin/jobs/${jobId}/details`);
      setSelectedDetail(data?.data ?? null);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load job details.');
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!feedback && !error) return;
    const timer = setTimeout(() => {
      setFeedback('');
      setError('');
    }, 5000);
    return () => clearTimeout(timer);
  }, [feedback, error]);

  const loadPackages = () => {
    if (!hotOnly) return;
    adminApi
      .get('/admin/hot-packages')
      .then((res) => setPackages(res.data?.data ?? []))
      .catch(() => {});
  };

  useEffect(() => {
    loadPackages();
  }, [hotOnly]);

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.post('/admin/hot-packages', {
        name: pkgForm.name,
        durationDays: Number(pkgForm.durationDays),
        priceINR: Number(pkgForm.priceINR),
        isActive: true,
      });
      setPkgForm({ name: '', durationDays: 7, priceINR: 499 });
      setFeedback('Hot Job package created.');
      loadPackages();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to create package.');
    }
  };

  const handleEditPackage = async (pkg: any) => {
    const priceStr = window.prompt(`New price (INR) for ${pkg.name}:`, String(pkg.priceINR));
    if (!priceStr) return;
    const daysStr = window.prompt(`New duration (days) for ${pkg.name}:`, String(pkg.durationDays));
    if (!daysStr) return;
    try {
      await adminApi.patch(`/admin/hot-packages/${pkg._id}`, {
        priceINR: Number(priceStr),
        durationDays: Number(daysStr),
      });
      setFeedback(`Updated ${pkg.name}.`);
      loadPackages();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update package.');
    }
  };

  const handleTogglePackage = async (pkg: any) => {
    try {
      await adminApi.patch(`/admin/hot-packages/${pkg._id}`, { isActive: !pkg.isActive });
      setFeedback(`${pkg.name} ${pkg.isActive ? 'deactivated' : 'activated'}.`);
      loadPackages();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update package.');
    }
  };

  const handleDeletePackage = async (pkg: any) => {
    if (!window.confirm(`Delete "${pkg.name}" package? This action cannot be undone.`)) return;
    try {
      await adminApi.delete(`/admin/hot-packages/${pkg._id}`);
      setFeedback(`Deleted ${pkg.name}.`);
      loadPackages();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to delete package.');
    }
  };

  const loadJobs = () => {
    setLoading(true);
    setError('');
    const params: Record<string, string> = {};
    if (search) params.q = search;
    if (statusFilter) params.status = statusFilter;
    if (hotOnly) {
      params.classification = 'hot';
    } else if (jobTypeFilter !== 'all') {
      params.classification = jobTypeFilter;
    }

    adminApi
      .get('/admin/jobs', { params })
      .then((res) => setJobs(res.data?.data ?? []))
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load jobs.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadJobs();
  }, [search, statusFilter, jobTypeFilter, hotOnly]);

  const handleDecision = async (
    jobId: string,
    action: 'approve' | 'publish' | 'reject' | 'pause' | 'close',
    labelOverride?: string
  ) => {
    const reason =
      action === 'reject' ? window.prompt('Enter rejection / change request reason:') || 'Rejected by Admin' : undefined;
    try {
      await adminApi.patch(`/jobs/${jobId}/decision`, { action, reason });
      const labelMap: Record<string, string> = {
        approve: 'approved',
        publish: 'published',
        reject: 'rejected',
        pause: 'paused',
        close: 'closed',
      };
      setFeedback(`Job ${labelOverride || labelMap[action] || 'updated'} successfully.`);
      loadJobs();
      if (selectedDetail?.job?._id === jobId) {
        openJobDetail(jobId);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || `Could not ${action} job.`);
    }
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'paused':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'closed':
        return 'bg-slate-100 text-slate-700 border-slate-200';
      case 'rejected':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'approved':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'pending_approval':
        return 'bg-[#FFF4DC] text-[#152638] border-[#1E354D]/25';
      default:
        return 'bg-[#F7F8F6] text-[#5C6460] border-[#E2E6E3]';
    }
  };

  const getJobActionItems = (j: JobRow): Array<{
    key: string;
    label: string;
    action: 'approve' | 'publish' | 'reject' | 'pause' | 'close';
    labelOverride?: string;
    tone: 'primary' | 'amber' | 'danger' | 'neutral';
  }> => {
    const isHot = j.classification === 'hot';
    const items: Array<{
      key: string;
      label: string;
      action: 'approve' | 'publish' | 'reject' | 'pause' | 'close';
      labelOverride?: string;
      tone: 'primary' | 'amber' | 'danger' | 'neutral';
    }> = [];

    if (j.status === 'pending_approval' || j.status === 'draft') {
      if (!isHot) {
        items.push({ key: 'approve', label: 'Approve', action: 'approve', labelOverride: 'approved & published', tone: 'primary' });
      }
      items.push({ key: 'reject', label: 'Reject', action: 'reject', tone: 'danger' });
      items.push({ key: 'close', label: 'Close', action: 'close', tone: 'neutral' });
    } else if (j.status === 'approved') {
      if (!isHot) {
        items.push({ key: 'publish', label: 'Publish', action: 'publish', labelOverride: 'published', tone: 'primary' });
      }
      items.push({ key: 'pause', label: 'Pause', action: 'pause', tone: 'amber' });
      items.push({ key: 'close', label: 'Close', action: 'close', tone: 'neutral' });
    } else if (j.status === 'published') {
      items.push({ key: 'pause', label: 'Pause', action: 'pause', tone: 'amber' });
      items.push({ key: 'close', label: 'Close', action: 'close', tone: 'neutral' });
      items.push({ key: 'reject', label: 'Reject', action: 'reject', tone: 'danger' });
    } else if (j.status === 'paused') {
      if (!isHot) {
        items.push({ key: 'resume', label: 'Resume', action: 'publish', labelOverride: 'resumed', tone: 'primary' });
      }
      items.push({ key: 'close', label: 'Close', action: 'close', tone: 'danger' });
    } else if (j.status === 'closed' || j.status === 'expired') {
      items.push({ key: 'reopen', label: 'Reopen', action: 'publish', labelOverride: 'reopened', tone: 'primary' });
      items.push({ key: 'pause', label: 'Pause', action: 'pause', tone: 'amber' });
      items.push({ key: 'reject', label: 'Reject', action: 'reject', tone: 'danger' });
    } else if (j.status === 'rejected') {
      items.push({ key: 'reopen', label: 'Reopen', action: 'publish', labelOverride: 'reopened', tone: 'primary' });
      items.push({ key: 'close', label: 'Close', action: 'close', tone: 'neutral' });
    }

    return items;
  };

  const renderJobActions = (j: JobRow, isDetail = false) => {
    const items = getJobActionItems(j);
    const btnPad = isDetail ? 'px-3 py-1.5' : 'px-2.5 py-1';
    const toneClass = {
      primary: 'bg-[#1E354D] text-white font-semibold hover:bg-[#152638]',
      amber: 'border border-amber-300 bg-white font-medium text-amber-800 hover:bg-amber-50',
      danger: 'border border-red-300 bg-white font-medium text-red-700 hover:bg-red-50',
      neutral: 'border border-[#E2E6E3] bg-white font-medium text-[#151515] hover:border-[#1E354D]',
    };

    if (items.length === 0) {
      return (
        <span className="whitespace-nowrap text-[11px] text-[#5C6460]">
          HR managed
        </span>
      );
    }

    if (isDetail) {
      return items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDecision(j._id, item.action, item.labelOverride);
          }}
          className={`whitespace-nowrap rounded-lg ${btnPad} ${toneClass[item.tone]}`}
        >
          {item.label}
        </button>
      ));
    }

    const isOpen = openMenu?.jobId === j._id;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (isOpen) {
            setOpenMenu(null);
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          const menuWidth = 148;
          const estimatedHeight = items.length * 36 + 12;
          const openUp = window.innerHeight - rect.bottom < estimatedHeight && rect.top > estimatedHeight;
          const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
          setOpenMenu({
            jobId: j._id,
            top: openUp ? rect.top - 6 : rect.bottom + 6,
            left,
            openUp,
          });
        }}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E354D] transition hover:border-[#1E354D] hover:bg-[#F7F8F6]"
      >
        <span>Actions</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
    );
  };

  if (detailLoading) {
    return (
      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-8 text-sm text-[#5C6460]">
        Loading job details...
      </div>
    );
  }

  if (selectedDetail?.job) {
    const job = selectedDetail.job;
    const company = job.companyId || {};
    const stats = selectedDetail.stats || { total: 0, shortlisted: 0, selected: 0, rejected: 0 };
    const applications: any[] = selectedDetail.applications || [];
    const filteredApps =
      appFilter === 'all'
        ? applications
        : applications.filter((a) => String(a.status || '').toLowerCase() === appFilter);
    const shortlisted = applications.filter((a) => a.status === 'shortlisted');
    const selected = applications.filter((a) => a.status === 'selected');

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedDetail(null)}
            className="rounded-xl border border-[#E2E6E3] bg-white px-4 py-2 text-xs font-semibold text-[#1E354D] hover:border-[#1E354D]"
          >
            ← Back to Jobs
          </button>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {renderJobActions(job, true)}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] text-base font-bold text-[#1E354D]">
                {company.logoUrl ? (
                  <img src={company.logoUrl} alt={company.name} className="h-full w-full object-contain p-1" />
                ) : (
                  (company.name || 'C').charAt(0).toUpperCase()
                )}
              </div>
              <div>
                <h1 className="font-serif text-2xl font-bold text-[#151515]">{job.title}</h1>
                <p className="mt-0.5 text-xs text-[#5C6460]">
                  {company.name || '—'} • {job.category} • {job.location} • {job.jobType || 'Full-Time'}
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-[#5C6460]">Status:</span> <span className="font-semibold capitalize">{job.status}</span></div>
              <div><span className="text-[#5C6460]">Type:</span> <span className="font-semibold">{job.classification === 'hot' ? 'Hot Job' : 'Normal Job'}</span></div>
              <div><span className="text-[#5C6460]">Job Location:</span> <span className="font-semibold">{job.location || '—'}</span></div>
              <div>
                <span className="text-[#5C6460]">Salary:</span>{' '}
                <span className="font-semibold">
                  {job.salaryMin || job.salaryMax ? `₹${job.salaryMin ?? 0} – ₹${job.salaryMax ?? 0}` : 'Not disclosed'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[#5C6460]">Posted:</span>{' '}
                <span className="font-semibold">{job.createdAt ? new Date(job.createdAt).toLocaleDateString() : '—'}</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6 text-xs">
            <h2 className="font-serif text-lg font-bold">Company Details</h2>
            <div className="mt-3 space-y-2">
              <p><span className="text-[#5C6460]">Company:</span> <span className="font-semibold">{company.name || '—'}</span></p>
              <p><span className="text-[#5C6460]">Email:</span> <span className="font-semibold">{company.email || '—'}</span></p>
              <p><span className="text-[#5C6460]">Phone:</span> <span className="font-semibold">{company.phone || '—'}</span></p>
              <p><span className="text-[#5C6460]">Company HQ:</span> <span className="font-semibold">{company.location || '—'}</span></p>
              <p><span className="text-[#5C6460]">Owner:</span> <span className="font-semibold">{company.ownerId?.fullName || '—'}</span></p>
              <p><span className="text-[#5C6460]">Posted By:</span> <span className="font-semibold">{job.createdBy?.fullName || '—'} ({job.createdBy?.role || '—'})</span></p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4">
            <p className="text-xs text-[#5C6460]">Total Applications</p>
            <p className="mt-1 font-sans text-2xl font-bold lining-nums tabular-nums">{stats.total}</p>
          </div>
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4">
            <p className="text-xs text-[#5C6460]">Shortlisted Candidates</p>
            <p className="mt-1 font-sans text-2xl font-bold lining-nums tabular-nums text-[#1E354D]">{stats.shortlisted}</p>
          </div>
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4">
            <p className="text-xs text-[#5C6460]">Selected Candidates</p>
            <p className="mt-1 font-sans text-2xl font-bold lining-nums tabular-nums text-emerald-700">{stats.selected}</p>
          </div>
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4">
            <p className="text-xs text-[#5C6460]">Rejected Candidates</p>
            <p className="mt-1 font-sans text-2xl font-bold lining-nums tabular-nums text-red-700">{stats.rejected}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-lg font-bold">
              Candidate Applications ({filteredApps.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={appFilter}
                onChange={(e) => setAppFilter(e.target.value)}
                className="rounded-xl border border-[#E2E6E3] px-3 py-1.5 text-xs focus:border-[#1E354D] focus:outline-none"
              >
                <option value="all">All Candidates</option>
                <option value="applied">Applied</option>
                <option value="under_review">Under Review</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="interview_scheduled">Interview Scheduled</option>
                <option value="selected">Selected</option>
                <option value="rejected">Rejected</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  const header = ['Candidate', 'Email', 'Phone', 'Experience', 'Skills', 'Applied Date', 'Status'];
                  const rows = filteredApps.map((a) => [
                    a.candidateId?.fullName || '',
                    a.candidateId?.email || '',
                    a.candidateId?.phone || '',
                    `${a.profile?.experienceYears ?? 0} yrs`,
                    (a.profile?.skills ?? []).join('; '),
                    a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '',
                    a.status || '',
                  ]);
                  const csv = [header, ...rows]
                    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
                    .join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `${(job.title || 'job').replace(/[^a-z0-9]+/gi, '_')}_applications.csv`;
                  link.click();
                  URL.revokeObjectURL(url);
                }}
                className="rounded-xl bg-[#1E354D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#152638]"
              >
                Export CSV
              </button>
            </div>
          </div>
          {filteredApps.length === 0 ? (
            <p className="mt-2 text-xs text-[#5C6460]">No matching applications found.</p>
          ) : (
            <>
              <div className="mt-3 space-y-2.5 md:hidden">
                {filteredApps.map((a) => (
                  <div
                    key={a._id}
                    className="space-y-1.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#151515]">{a.candidateId?.fullName || '—'}</p>
                        <p className="break-all text-[11px] text-[#5C6460]">{a.candidateId?.email || '—'}</p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#E2E6E3] bg-white px-2 py-0.5 text-[10px] font-semibold capitalize">
                        {String(a.status || '').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#5C6460]">
                      <span>{a.candidateId?.phone || '—'}</span>
                      <span>{a.profile?.experienceYears ?? 0} yrs</span>
                      <span>{a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '—'}</span>
                    </div>
                    {(a.profile?.skills ?? []).length > 0 && (
                      <p className="text-[11px] text-[#151515]">
                        <span className="text-[#5C6460]">Skills: </span>
                        {(a.profile?.skills ?? []).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                    <tr>
                      <th className="px-2 py-2.5 pr-3">Candidate</th>
                      <th className="py-2.5 pr-3">Email</th>
                      <th className="py-2.5 pr-3">Phone</th>
                      <th className="py-2.5 pr-3">Exp</th>
                      <th className="py-2.5 pr-3">Skills</th>
                      <th className="py-2.5 pr-3">Applied</th>
                      <th className="px-2 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredApps.map((a) => (
                      <tr key={a._id} className="border-b border-[#E2E6E3]/70">
                        <td className="px-2 py-2.5 pr-3 font-semibold">{a.candidateId?.fullName || '—'}</td>
                        <td className="py-2.5 pr-3">{a.candidateId?.email || '—'}</td>
                        <td className="py-2.5 pr-3">{a.candidateId?.phone || '—'}</td>
                        <td className="py-2.5 pr-3">{a.profile?.experienceYears ?? 0} yrs</td>
                        <td className="py-2.5 pr-3">{(a.profile?.skills ?? []).join(', ') || '—'}</td>
                        <td className="py-2.5 pr-3">{a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '—'}</td>
                        <td className="px-2 py-2.5 capitalize">{String(a.status || '').replace(/_/g, ' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#151515]">
          {hotOnly ? 'Hot Jobs Management' : 'Job Management'}
        </h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          Review submitted jobs, reject, pause, or close listings across categories and locations.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] px-4 py-3 text-xs text-[#152638]">
          {feedback}
        </div>
      )}

      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:items-end lg:gap-3">
          <div className="sm:col-span-2 lg:flex-1">
            <label htmlFor="jobs-search-input" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
              Search Jobs
            </label>
            <div className="relative">
              <svg
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C6460]"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"
                />
              </svg>
              <input
                id="jobs-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by job title, company, or location..."
                className="w-full rounded-xl border border-[#E2E6E3] py-2 pl-9 pr-3.5 text-sm focus:border-[#1E354D] focus:outline-none"
              />
            </div>
          </div>
          {!hotOnly && (
            <div className="lg:w-44">
              <label htmlFor="jobs-type-filter" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
                Job Type
              </label>
              <select
                id="jobs-type-filter"
                value={jobTypeFilter}
                onChange={(e) => setJobTypeFilter(e.target.value as 'all' | 'normal' | 'hot')}
                className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2 text-sm focus:border-[#1E354D] focus:outline-none"
              >
                <option value="all">All Jobs</option>
                <option value="normal">Normal Jobs</option>
                <option value="hot">Hot Jobs</option>
              </select>
            </div>
          )}
          <div className="lg:w-48">
            <label htmlFor="jobs-status-filter" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
              Status
            </label>
            <select
              id="jobs-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2 text-sm focus:border-[#1E354D] focus:outline-none"
            >
              <option value="">All Status</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="published">Published</option>
              <option value="paused">Paused</option>
              <option value="rejected">Rejected</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:w-auto">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('');
                setJobTypeFilter(hotOnly ? 'hot' : 'all');
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E6E3] bg-white px-4 py-2 text-sm font-medium text-[#151515] transition hover:border-[#1E354D] lg:w-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Mobile cards */}
        <div className="mt-4 space-y-3 md:hidden">
          {loading ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">Loading jobs...</p>
          ) : jobs.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">No jobs found.</p>
          ) : (
            jobs.map((j) => (
              <div
                key={j._id}
                className="space-y-2.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#151515]">
                      {j.title}{' '}
                      {j.classification === 'hot' && (
                        <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          HOT
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[#5C6460]">
                      {j.companyId?.name || '—'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C6460]">
                      {j.category} • {j.location}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${getStatusBadgeClass(j.status)}`}
                  >
                    {j.status.replace('_', ' ')}
                  </span>
                </div>
                <div
                  className="flex items-center justify-end gap-2 border-t border-[#E2E6E3] pt-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openJobDetail(j._id);
                    }}
                    className="flex-1 rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E354D] hover:border-[#1E354D]"
                  >
                    Details
                  </button>
                  {renderJobActions(j, false)}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop table */}
        <div className="mt-4 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-xs font-semibold uppercase text-[#5C6460]">
                <th className="min-w-[160px] px-3 py-3">Title</th>
                <th className="min-w-[140px] px-3 py-3">Company</th>
                <th className="min-w-[150px] px-3 py-3">Category / Location</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-[#5C6460]">
                    Loading jobs...
                  </td>
                </tr>
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-[#5C6460]">
                    No jobs found.
                  </td>
                </tr>
              ) : (
                jobs.map((j) => (
                  <tr
                    key={j._id}
                    className="border-b border-[#E2E6E3] transition last:border-0 hover:bg-[#F7F8F6]"
                  >
                    <td className="px-3 py-3 font-medium text-[#151515]">
                      {j.title}{' '}
                      {j.classification === 'hot' && (
                        <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          HOT
                        </span>
                      )}
                    </td>
                    <td className="min-w-[140px] px-3 py-3 text-xs text-[#5C6460]">{j.companyId?.name || '—'}</td>
                    <td className="min-w-[150px] px-3 py-3 text-xs text-[#5C6460]">
                      {j.category} • {j.location}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span
                        className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${getStatusBadgeClass(j.status)}`}
                      >
                        {j.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td
                      className="px-3 py-3 text-right text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openJobDetail(j._id);
                          }}
                          className="whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E354D] transition hover:border-[#1E354D] hover:bg-[#1E354D]/5"
                        >
                          Details
                        </button>
                        {renderJobActions(j, false)}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {openMenu && (() => {
        const activeJob = jobs.find((x) => x._id === openMenu.jobId);
        if (!activeJob) return null;
        const items = getJobActionItems(activeJob);
        const itemTextClass = {
          primary: 'text-[#1E354D] font-semibold hover:bg-[#1E354D]/5',
          amber: 'text-amber-800 font-medium hover:bg-amber-50',
          danger: 'text-red-700 font-medium hover:bg-red-50',
          neutral: 'text-[#151515] font-medium hover:bg-[#F7F8F6]',
        };
        return (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed z-50 w-[148px] overflow-hidden rounded-xl border border-[#E2E6E3] bg-white py-1 shadow-lg"
            style={{
              top: openMenu.top,
              left: openMenu.left,
              transform: openMenu.openUp ? 'translateY(-100%)' : undefined,
            }}
          >
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenu(null);
                  handleDecision(activeJob._id, item.action, item.labelOverride);
                }}
                className={`block w-full px-3.5 py-2 text-left text-xs transition ${itemTextClass[item.tone]}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        );
      })()}
    </div>
  );
}
