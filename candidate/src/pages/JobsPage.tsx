import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, MapPin, Bookmark, Briefcase, CheckCircle2, Share2, Building2, Clock, Calendar } from 'lucide-react';
import { JOB_CATEGORIES, JOB_TYPES } from '@essprout/constants';
import { formatINR, formatDate } from '@essprout/utils';
import type { JobSummary } from '@essprout/types';
import { candidateApi, getStoredUser } from '../lib/api';
import SiteHeader from '../components/SiteHeader';
import JobApplicationModal from '../components/JobApplicationModal';

export default function JobsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  const [activeAppJobId, setActiveAppJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!copiedJobId) return;
    const timer = setTimeout(() => setCopiedJobId(null), 2500);
    return () => clearTimeout(timer);
  }, [copiedJobId]);

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [location, setLocation] = useState(searchParams.get('location') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [jobType, setJobType] = useState(searchParams.get('jobType') || '');
  const [salaryMin, setSalaryMin] = useState(searchParams.get('salaryMin') || '');
  const [classification, setClassification] = useState(searchParams.get('classification') || '');
  const [targetJobId, setTargetJobId] = useState(searchParams.get('jobId') || '');
  const [selectedJob, setSelectedJob] = useState<JobSummary | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [detailJob, setDetailJob] = useState<JobSummary | null>(null);
  const [applyConsent, setApplyConsent] = useState(true);
  const [coverNote, setCoverNote] = useState('');

  const user = getStoredUser();

  async function loadJobs() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await candidateApi.get('/jobs', {
        params: {
          q: q || undefined,
          jobId: targetJobId || undefined,
          location: location || undefined,
          category: category || undefined,
          jobType: jobType || undefined,
          salaryMin: salaryMin || undefined,
          classification: classification || undefined,
        },
      });
      setJobs(Array.isArray(data?.data) ? data.data : []);
    } catch {
      setError('Unable to load jobs right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setClassification(searchParams.get('classification') || '');
    setTargetJobId(searchParams.get('jobId') || '');
  }, [searchParams]);

  useEffect(() => {
    candidateApi
      .get('/jobs/locations')
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data)) {
          setLocations(res.data.data);
        }
      })
      .catch(() => {});

    if (user?.role === 'candidate') {
      candidateApi
        .get('/candidates/me/saved-jobs')
        .then((res) => {
          const list = (res.data?.data ?? []) as Array<{ _id: string }>;
          setSavedIds(new Set(list.map((j) => j._id)));
        })
        .catch(() => {});
      candidateApi
        .get('/applications/me')
        .then((res) => {
          const list = (res.data?.data ?? []) as Array<{
            status?: string;
            jobId?: { _id?: string } | string;
          }>;
          const ids = list
            .filter((a) => a.status !== 'withdrawn')
            .map((a) => (typeof a.jobId === 'string' ? a.jobId : a.jobId?._id))
            .filter(Boolean) as string[];
          setAppliedIds(new Set(ids));
          const active = list.find(
            (a) => a.status && !['withdrawn', 'rejected'].includes(a.status)
          );
          const activeId = active
            ? typeof active.jobId === 'string'
              ? active.jobId
              : active.jobId?._id || null
            : null;
          setActiveAppJobId(activeId);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (selectedJob) {
      try {
        sessionStorage.setItem('essprout_active_apply_job', JSON.stringify(selectedJob));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [selectedJob]);

  useEffect(() => {
    if (selectedJob || !user) return;
    try {
      const cached = sessionStorage.getItem('essprout_active_apply_job');
      if (cached) {
        const parsed = JSON.parse(cached) as JobSummary;
        if (parsed?._id) setSelectedJob(parsed);
      }
    } catch {
      // ignore corrupted cache
    }
  }, []);


  useEffect(() => {
    const applyId = searchParams.get('apply');
    if (!applyId || !user || user.role !== 'candidate') return;
    if (appliedIds.has(applyId)) return;
    const found = jobs.find((j) => j._id === applyId);
    if (found) {
      setSelectedJob(found);
      return;
    }
    candidateApi
      .get(`/jobs/${applyId}`)
      .then((res) => {
        const job = res.data?.data as JobSummary | undefined;
        if (job && job._id && job.status === 'published') {
          setSelectedJob(job);
        } else {
          setFeedback('This job is no longer accepting applications.');
        }
      })
      .catch(() => {
        setFeedback('This job is no longer available.');
      });
  }, [searchParams, jobs, appliedIds]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadJobs();
    }, 250);
    return () => clearTimeout(timer);
  }, [q, targetJobId, salaryMin, category, jobType, classification, location]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    if (location) next.set('location', location);
    if (category) next.set('category', category);
    if (jobType) next.set('jobType', jobType);
    if (classification) next.set('classification', classification);
    setSearchParams(next);
    loadJobs();
  }

  async function handleApply(jobId: string, consent = true, note?: string) {
    setFeedback(null);
    if (!user) {
      setFeedback('Please sign in as a candidate to apply (always 100% free).');
      return;
    }
    try {
      const { data } = await candidateApi.post('/applications', {
        jobId,
        applicationConsent: consent,
        coverNote: note || undefined,
      });
      if (data.success) {
        setAppliedIds((prev) => new Set(prev).add(jobId));
        setSelectedJob(null);
        setCoverNote('');
        setFeedback('Application submitted successfully for free! Track it in your dashboard.');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not submit application.';
      setFeedback(msg);
    }
  }

  async function handleShare(jobId: string, title: string) {
    const url = `${window.location.origin}/jobs?q=${encodeURIComponent(title)}&jobId=${jobId}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: `Check out this job on ESSPROUT: ${title}`, url });
        setFeedback(`Share sheet opened for "${title}".`);
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedJobId(jobId);
      setFeedback(`Shareable link copied for "${title}".`);
    } else {
      setFeedback(`Share link: ${url}`);
    }
  }

  async function toggleSave(jobId: string) {
    if (!user) {
      setFeedback('Please sign in to save jobs.');
      return;
    }
    const isSaved = savedIds.has(jobId);
    try {
      if (isSaved) {
        await candidateApi.delete(`/candidates/me/saved-jobs/${jobId}`);
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.delete(jobId);
          return next;
        });
      } else {
        await candidateApi.post(`/candidates/me/saved-jobs/${jobId}`);
        setSavedIds((prev) => new Set(prev).add(jobId));
      }
    } catch {
      setFeedback('Could not update saved jobs.');
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F7F8F6] text-[#151515]">
      <SiteHeader activePath="/jobs" />

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-5 sm:mb-6">
          <h1 className="font-serif text-2xl font-bold sm:text-3xl">Explore Verified Jobs</h1>
          <p className="mt-1 text-sm text-[#5C6460]">
            Candidate registration, search, and applications are always free.
          </p>
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5 lg:sticky lg:top-20 lg:w-72">
            <div className="flex items-center justify-between gap-2 lg:border-b lg:border-[#E2E6E3] lg:pb-3">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                className="flex min-h-[40px] flex-1 items-center justify-between text-left text-base font-bold text-[#151515] lg:pointer-events-none lg:min-h-0"
                aria-expanded={mobileFiltersOpen}
              >
                <span>All Filters</span>
                <span className="text-xs font-semibold text-[#079B55] lg:hidden">
                  {mobileFiltersOpen ? 'Hide' : 'Show'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setTargetJobId('');
                  setLocation('');
                  setCategory('');
                  setJobType('');
                  setClassification('');
                  setSalaryMin('');
                  setSearchParams({});
                }}
                className={`${mobileFiltersOpen ? 'inline-flex' : 'hidden'} shrink-0 text-xs font-semibold text-[#079B55] hover:underline lg:inline-flex`}
              >
                Clear All
              </button>
            </div>

            <form onSubmit={handleSearch} className={`${mobileFiltersOpen ? 'mt-4 block' : 'hidden'} space-y-5 lg:mt-4 lg:block`}>
              <div>
                <label className="block text-xs font-bold text-[#151515]">Search</label>
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#E2E6E3] px-3 py-2">
                  <Search className="h-4 w-4 shrink-0 text-[#5C6460]" />
                  <input
                    type="text"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Title or skill"
                    className="w-full text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-[#E2E6E3] pt-4">
                <label className="block text-xs font-bold text-[#151515]">Work mode</label>
                <div className="mt-2.5 space-y-2 text-xs text-[#151515]">
                  {['Work from office', 'Hybrid', 'Remote'].map((mode) => (
                    <label key={mode} className="flex cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={jobType.toLowerCase() === mode.toLowerCase()}
                        onChange={(e) => setJobType(e.target.checked ? mode : '')}
                        className="h-4 w-4 rounded border-[#CBD5E1] accent-[#079B55]"
                      />
                      <span>{mode}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#E2E6E3] pt-4">
                <label className="block text-xs font-bold text-[#151515]">Location</label>
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#E2E6E3] px-3 py-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#5C6460]" />
                  <select
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full bg-transparent text-sm focus:outline-none"
                  >
                    <option value="">All Locations</option>
                    {locations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-[#E2E6E3] pt-4">
                <label className="block text-xs font-bold text-[#151515]">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:outline-none"
                >
                  <option value="">All Categories</option>
                  {JOB_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="border-t border-[#E2E6E3] pt-4">
                <label className="block text-xs font-bold text-[#151515]">Job Type</label>
                <select
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:outline-none"
                >
                  <option value="">All Job Types</option>
                  {JOB_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="border-t border-[#E2E6E3] pt-4">
                <label className="block text-xs font-bold text-[#151515]">Listing Type</label>
                <select
                  value={classification}
                  onChange={(e) => setClassification(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:outline-none"
                >
                  <option value="">All Jobs</option>
                  <option value="hot">Hot Jobs</option>
                  <option value="normal">Normal Jobs</option>
                </select>
              </div>

              <div className="border-t border-[#E2E6E3] pt-4">
                <label className="block text-xs font-bold text-[#151515]">Min Salary (LPA)</label>
                <select
                  value={salaryMin}
                  onChange={(e) => setSalaryMin(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:outline-none"
                >
                  <option value="">Any Salary</option>
                  <option value="300000">3+ LPA</option>
                  <option value="500000">5+ LPA</option>
                  <option value="800000">8+ LPA</option>
                  <option value="1200000">12+ LPA</option>
                  <option value="1800000">18+ LPA</option>
                  <option value="2500000">25+ LPA</option>
                </select>
              </div>
            </form>
          </aside>

          <div className="min-w-0 flex-1">
            {feedback && (
              <div className="mb-4 rounded-xl border border-[#079B55]/30 bg-[#E6F5ED] px-4 py-3 text-sm text-[#056B3C]">
                {feedback}
              </div>
            )}

            <div>
          {loading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="h-40 animate-pulse rounded-2xl border border-[#E2E6E3] bg-white p-6"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
              {error}
            </div>
          ) : jobs.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E6E3] bg-white p-12 text-center">
              <Briefcase className="mx-auto h-10 w-10 text-[#5C6460]/50" />
              <h2 className="mt-3 text-base font-semibold">No matching published jobs found</h2>
              <p className="mt-1 text-xs text-[#5C6460]">
                Try clearing filters or searching a different Indian city.
              </p>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 items-stretch gap-3 ${
                jobs.length === 1
                  ? 'md:grid-cols-1 max-w-2xl'
                  : jobs.length === 2
                  ? 'md:grid-cols-2'
                  : 'md:grid-cols-2 xl:grid-cols-3'
              }`}
            >
              {jobs.map((job) => {
                const companyName =
                  typeof job.companyId === 'object' && job.companyId?.name
                    ? job.companyId.name
                    : job.companyName || 'Verified Employer';
                const rawBranch = (job as unknown as { branchId?: { name?: string; location?: string } }).branchId;
                const branchLabel = rawBranch && typeof rawBranch === 'object' && rawBranch.name ? rawBranch.name : null;
                const isApplied = appliedIds.has(job._id);
                const isSaved = savedIds.has(job._id);

                const isHot = job.classification === 'hot';
                const logoUrl =
                  typeof job.companyId === 'object' && job.companyId !== null
                    ? (job.companyId as { logoUrl?: string }).logoUrl
                    : undefined;

                return (
                  <div
                    key={job._id}
                    onClick={() => setDetailJob(job)}
                    className={`flex h-full w-full min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border p-4 text-xs transition ${
                      isHot
                        ? 'border-[#FF8A2B] bg-gradient-to-br from-[#FFF4E8] via-[#FFF9F2] to-[#FFEAD4] shadow-[0_6px_24px_-10px_rgba(255,106,0,0.35)]'
                        : 'border-[#E2E6E3] bg-white hover:border-[#079B55]/40 hover:shadow-sm'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white sm:h-11 sm:w-11 ${
                              isHot ? 'border-[#F3C9A3]' : 'border-[#E2E6E3]'
                            }`}
                          >
                            {logoUrl ? (
                              <img
                                src={logoUrl}
                                alt={companyName}
                                className="h-full w-full object-contain p-1"
                              />
                            ) : (
                              <Building2
                                className={`h-5 w-5 ${isHot ? 'text-[#FF6A00]' : 'text-[#079B55]'}`}
                              />
                            )}
                          </div>
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            <span
                              className={`truncate text-sm font-medium ${
                                isHot ? 'text-[#7A5C43]' : 'text-[#5C6460]'
                              }`}
                            >
                              {companyName}
                              {branchLabel ? ` • ${branchLabel}` : ''}
                            </span>
                            <svg
                              viewBox="0 0 20 20"
                              className="h-4 w-4 shrink-0 fill-[#2563EB]"
                              aria-label="Verified employer"
                            >
                              <path d="M10 1.5l2.1 1.7 2.7-.2.9 2.6 2.3 1.5-.6 2.6 1 2.5-2.1 1.7-.2 2.7-2.6.9-1.5 2.3-2.6-.6L7 18.5l-1.7-2.1-2.7.2-.9-2.6-2.3-1.5.6-2.6-1-2.5 2.1-1.7.2-2.7 2.6-.9L5.4 1.2 8 1.8 10 1.5zm3.7 6.8a.75.75 0 00-1.1-1.06L9.1 10.9 7.4 9.2a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.08-.02l4.03-4.19z" />
                            </svg>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                          {isHot && (
                            <span
                              title="Hot Job"
                              aria-label="Hot Job"
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[#FF6A00] to-[#FF8A00] text-white shadow-sm"
                            >
                              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-white" aria-hidden="true">
                                <path d="M12.5 2.2c.4 2.4-.6 4.2-1.8 5.6-.7.8-1.4 1.5-1.7 2.5-.6-.6-.9-1.5-.8-2.5C6.2 9.2 5 11.4 5 13.8 5 17.8 8.1 21 12 21s7-3.2 7-7.2c0-4.3-2.9-7.9-6.5-11.6z" />
                              </svg>
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSave(job._id);
                            }}
                            title={isSaved ? 'Remove bookmark' : 'Save job'}
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                              isSaved
                                ? 'bg-[#E6F5ED] text-[#079B55]'
                                : isHot
                                ? 'bg-white/70 text-[#7A5C43] hover:bg-white'
                                : 'bg-[#F4F5F4] text-[#5C6460] hover:bg-[#E9ECEA]'
                            }`}
                          >
                            <Bookmark className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <h2 className="mt-3 break-words text-base font-bold text-[#151515] sm:text-lg">
                        {job.title}
                      </h2>

                      <div className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs ${isHot ? 'text-[#5E4A3A]' : 'text-[#5C6460]'}`}>
                        <span className="inline-flex min-w-0 items-center gap-1 break-words">
                          <MapPin className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          <span className="truncate">{job.location}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                          <Clock className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          {job.jobType}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                          <Briefcase className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          Exp: {job.experienceMin ?? 0}–{job.experienceMax ?? 5} yrs
                        </span>
                      </div>

                      {(job.salaryMin || job.salaryMax) && (
                        <p className={`mt-2.5 text-sm font-bold ${isHot ? 'text-[#079B55]' : 'text-[#079B55]'}`}>
                          {job.salaryMin ? formatINR(job.salaryMin) : ''}
                          {job.salaryMin && job.salaryMax ? ' – ' : ''}
                          {job.salaryMax ? formatINR(job.salaryMax) : ''} / year
                        </p>
                      )}

                      {job.skills && job.skills.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {job.skills.slice(0, 5).map((s) => (
                            <span
                              key={s}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                                isHot
                                  ? 'bg-[#FCE8D5] text-[#4A3728]'
                                  : 'bg-[#EAF7F0] text-[#1F5E3B]'
                              }`}
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div
                      className={`mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5 ${
                        isHot ? 'border-[#F5D3B3]' : 'border-[#E2E6E3]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] ${isHot ? 'text-[#6E5644]' : 'text-[#5C6460]'}`}>
                          <Calendar className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          Posted {formatDate(job.createdAt)}
                        </span>
                        {(() => {
                          const endDateRaw = (job as any).applicationDeadline || (job as any).hotJobExpiresAt;
                          if (!endDateRaw) return null;
                          const endMs = new Date(endDateRaw).getTime();
                          const postMs = new Date(job.createdAt).getTime();
                          if (Number.isNaN(endMs) || (!Number.isNaN(postMs) && endMs <= postMs)) {
                            return null;
                          }
                          return (
                            <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] ${isHot ? 'text-[#6E5644]' : 'text-[#5C6460]'}`}>
                              <Clock className="h-3.5 w-3.5 shrink-0 opacity-75" />
                              Ends {formatDate(endDateRaw)}
                            </span>
                          );
                        })()}
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void handleShare(job._id, job.title);
                          }}
                          className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                            copiedJobId === job._id
                              ? 'bg-[#E6F5ED] text-[#056B3C]'
                              : isHot
                              ? 'text-[#6E5644] hover:bg-[#FCE8D5] hover:text-[#FF6A00]'
                              : 'text-[#5C6460] hover:bg-[#E6F5ED] hover:text-[#079B55]'
                          }`}
                        >
                          {copiedJobId === job._id ? (
                            <>
                              <CheckCircle2 className="h-3 w-3 shrink-0" /> Copied!
                            </>
                          ) : (
                            <>
                              <Share2 className="h-3 w-3 shrink-0" /> Share
                            </>
                          )}
                        </button>
                      </div>
                      {isApplied ? (
                        <button
                          type="button"
                          disabled
                          aria-disabled="true"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex shrink-0 cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-xl border border-[#079B55]/25 bg-[#E6F5ED] px-4 py-1.5 text-xs font-semibold text-[#056B3C]/80 opacity-80"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Applied
                        </button>
                      ) : activeAppJobId && activeAppJobId !== job._id ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFeedback(
                              'You already have an active job application. Withdraw it from your dashboard before applying to another job.'
                            );
                          }}
                          className="shrink-0 whitespace-nowrap rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-1.5 text-xs font-semibold text-[#5C6460]"
                        >
                          Active App Limit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!user) {
                              navigate(`/login?redirect=${encodeURIComponent(`/jobs?apply=${job._id}`)}`);
                              return;
                            }
                            setSelectedJob(job);
                          }}
                          className={`shrink-0 whitespace-nowrap rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
                            isHot
                              ? 'border border-[#FF6A00] bg-gradient-to-r from-[#FF6A00] to-[#FF8A00] text-white hover:from-[#E55E00] hover:to-[#E57B00]'
                              : 'border border-[#079B55] bg-white text-[#079B55] hover:bg-[#079B55] hover:text-white'
                          }`}
                        >
                          Apply Now →
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {selectedJob && (
          <JobApplicationModal
            job={selectedJob}
            onClose={() => {
              try {
                sessionStorage.removeItem('essprout_active_apply_job');
                sessionStorage.removeItem(`essprout_app_draft_${selectedJob._id}`);
              } catch {
                // ignore
              }
              setSelectedJob(null);
            }}
            onSubmitted={(jobId, applicationCode) => {
              setAppliedIds((prev) => new Set(prev).add(jobId));
              setActiveAppJobId(jobId);
              setFeedback(`Application submitted! Reference ID: ${applicationCode}`);
            }}
          />
        )}
        {detailJob && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setDetailJob(null)}
          >
            <div
              className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#E2E6E3] pb-3">
                <div>
                  <h2 className="font-serif text-xl font-bold text-[#151515]">{detailJob.title}</h2>
                  <p className="mt-0.5 text-xs text-[#5C6460]">
                    {typeof detailJob.companyId === 'object' ? detailJob.companyId?.name || 'Employer' : 'Employer'} • {detailJob.location} • {detailJob.jobType}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailJob(null)}
                  className="rounded-lg border border-[#E2E6E3] px-2.5 py-1 text-xs text-[#5C6460] hover:text-[#151515]"
                >
                  Close
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs text-[#151515]">
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F7F8F6] p-3">
                  <div>
                    <span className="text-[#5C6460]">Experience:</span>{' '}
                    <span className="font-semibold">
                      {detailJob.experienceMin ?? 0}–{detailJob.experienceMax ?? 0} yrs
                    </span>
                  </div>
                  <div>
                    <span className="text-[#5C6460]">Category:</span>{' '}
                    <span className="font-semibold">{detailJob.category || '—'}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[#5C6460]">Salary:</span>{' '}
                    <span className="font-semibold text-[#056B3C]">
                      {detailJob.salaryMin || detailJob.salaryMax
                        ? `₹${(detailJob.salaryMin ?? 0).toLocaleString('en-IN')} – ₹${(detailJob.salaryMax ?? 0).toLocaleString('en-IN')} / year`
                        : 'Not disclosed'}
                    </span>
                  </div>
                </div>
                {detailJob.description && (
                  <div>
                    <p className="font-semibold">Job Description</p>
                    <p className="mt-1 whitespace-pre-line text-[#5C6460]">{detailJob.description}</p>
                  </div>
                )}
                {detailJob.skills && detailJob.skills.length > 0 && (
                  <div>
                    <p className="font-semibold">Required Skills</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {detailJob.skills.map((s) => (
                        <span key={s} className="rounded-full bg-[#E6F5ED] px-2.5 py-0.5 text-[11px] font-medium text-[#056B3C]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E6E3] pt-4">
                {appliedIds.has(detailJob._id) ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-[#079B55]/25 bg-[#E6F5ED] px-4 py-2 text-xs font-semibold text-[#056B3C]/80 opacity-80"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Applied
                  </button>
                ) : activeAppJobId && activeAppJobId !== detailJob._id ? (
                  <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[11px] text-amber-800">
                      You already have an active application. You can only apply for one job at a time.
                    </p>
                    <Link
                      to="/dashboard?tab=applications"
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-4 py-2 text-center text-xs font-semibold text-[#151515] hover:border-[#079B55]"
                    >
                      View Active Application
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        navigate(`/login?redirect=${encodeURIComponent(`/jobs?apply=${detailJob._id}`)}`);
                        return;
                      }
                      const j = detailJob;
                      setDetailJob(null);
                      setSelectedJob(j);
                    }}
                    className="rounded-lg bg-[#079B55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#056B3C]"
                  >
                    Apply Now →
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
          </div>
        </div>
      </main>
    </div>
  );
}
