import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { employerApi } from '../lib/api';

export function HrManagerDashboardView() {
  const [overview, setOverview] = useState<any>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [jobSummary, setJobSummary] = useState<any>(null);
  const [appsCount, setAppsCount] = useState<number | null>(null);
  const [interviewsCount, setInterviewsCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.allSettled([
      employerApi.get('/recruitment/management/overview'),
      employerApi.get('/companies/branches'),
      employerApi.get('/jobs/company/summary'),
      employerApi.get('/applications/company'),
      employerApi.get('/interviews/company'),
    ])
      .then(([ovRes, brRes, jsRes, appRes, intRes]) => {
        if (ovRes.status === 'fulfilled') setOverview(ovRes.value.data?.data ?? null);
        if (brRes.status === 'fulfilled') setBranches(brRes.value.data?.data ?? []);
        if (jsRes.status === 'fulfilled') setJobSummary(jsRes.value.data?.data ?? null);
        if (appRes.status === 'fulfilled') setAppsCount((appRes.value.data?.data ?? []).length);
        if (intRes.status === 'fulfilled') setInterviewsCount((intRes.value.data?.data ?? []).length);
        if (ovRes.status === 'rejected' && brRes.status === 'rejected') {
          setError('Failed to load HR Manager overview.');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-[#5C6460]">Loading HR Manager dashboard...</p>;

  const totalVacancies = jobSummary?.total ?? 0;
  const pendingApprovals = jobSummary?.pendingApproval ?? 0;
  const approvedAndPublished = (jobSummary?.approved ?? 0) + (jobSummary?.published ?? 0);
  const closedVacancies = jobSummary?.closed ?? 0;
  const applicationsTotal = appsCount ?? 0;
  const interviewsTotal = interviewsCount ?? 0;
  const placementsTotal = overview?.placementsCount ?? 0;
  const pendingFeedback = overview?.pendingEmployerFeedback ?? 0;
  const overdueTotal = (overview?.overdueTasksCount ?? 0) + (overview?.overdueFollowUps ?? 0);

  const vacancyPublishedPct = totalVacancies ? Math.round((approvedAndPublished / totalVacancies) * 100) : 0;
  const interviewPct = applicationsTotal ? Math.min(100, Math.round((interviewsTotal / applicationsTotal) * 100)) : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#151515]">HR Manager Workspace</h1>
          <p className="mt-1 text-sm text-[#5C6460]">
            {branches.length > 0
              ? `Assigned Branches: ${branches.map((b) => `${b.name} (${b.code})`).join(', ')}`
              : `${overview?.department || 'Recruitment'} • Team: ${overview?.team || 'All Teams'}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {branches.length > 0 && (
            <Link
              to="/employer/job-approvals"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
            >
              <span>Vacancy Approvals</span>
              {pendingApprovals > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-[#151515] tabular-nums">
                  {pendingApprovals}
                </span>
              )}
            </Link>
          )}
          <Link
            to="/internal/reports"
            className="rounded-xl border border-[#E2E6E3] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2C4364]"
          >
            View Reports
          </Link>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {/* Top 4-tile Branch Snapshot */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: 'Assigned Branches', value: branches.length, accent: 'border-t-[#2C4364]' },
          { label: 'Active Vacancies', value: approvedAndPublished, accent: 'border-t-[#079B55]' },
          { label: 'Applications', value: applicationsTotal, accent: 'border-t-[#2563EB]' },
          { label: 'Interviews', value: interviewsTotal, accent: 'border-t-[#D97706]' },
        ].map((tile) => (
          <div
            key={tile.label}
            className={`rounded-2xl border border-t-4 border-[#E2E6E3] ${tile.accent} bg-white p-4 sm:p-5`}
          >
            <p className="text-[11px] font-medium text-[#5C6460] sm:text-xs">{tile.label}</p>
            <p className="mt-1.5 font-sans text-2xl font-bold text-[#151515] tabular-nums">{tile.value}</p>
          </div>
        ))}
      </div>

      {/* Grouped Structured Panels */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Panel 1: Vacancy Pipeline */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-base font-bold text-[#151515]">Vacancy Pipeline</h2>
              <span className="text-xs font-semibold text-[#079B55] tabular-nums">{vacancyPublishedPct}% live</span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <div className="h-full rounded-full bg-[#079B55] transition-all" style={{ width: `${vacancyPublishedPct}%` }} />
            </div>
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Total Branch Vacancies</dt>
                <dd className="font-bold text-[#151515] tabular-nums">{totalVacancies}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Pending Approval</dt>
                <dd className="font-bold text-amber-700 tabular-nums">{pendingApprovals}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Approved &amp; Published</dt>
                <dd className="font-bold text-[#056B3C] tabular-nums">{approvedAndPublished}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#5C6460]">Closed</dt>
                <dd className="font-bold text-[#5C6460] tabular-nums">{closedVacancies}</dd>
              </div>
            </dl>
          </div>
          {branches.length > 0 && (
            <Link to="/employer/job-postings" className="mt-4 text-xs font-semibold text-[#2C4364] hover:underline">
              Open Branch Vacancies →
            </Link>
          )}
        </section>

        {/* Panel 2: Candidate Progress */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-base font-bold text-[#151515]">Hiring Progress</h2>
              <span className="text-xs font-semibold text-[#2563EB] tabular-nums">{interviewPct}% interviewed</span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <div className="h-full rounded-full bg-[#2563EB] transition-all" style={{ width: `${interviewPct}%` }} />
            </div>
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Branch Applications</dt>
                <dd className="font-bold text-[#151515] tabular-nums">{applicationsTotal}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Branch Interviews</dt>
                <dd className="font-bold text-[#2563EB] tabular-nums">{interviewsTotal}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Pending Employer Feedback</dt>
                <dd className="font-bold text-amber-700 tabular-nums">{pendingFeedback}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#5C6460]">Placements Closed</dt>
                <dd className="font-bold text-[#056B3C] tabular-nums">{placementsTotal}</dd>
              </div>
            </dl>
          </div>
          <Link to="/internal/interviews" className="mt-4 text-xs font-semibold text-[#2C4364] hover:underline">
            Review Interviews &amp; Outcomes →
          </Link>
        </section>

        {/* Panel 3: Team & Operations */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <div>
            <h2 className="font-serif text-base font-bold text-[#151515]">Team &amp; Operations</h2>
            <p className="mt-1 text-[11px] text-[#5C6460]">Assigned staffing, clients, and follow-up load.</p>
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Team Members</dt>
                <dd className="font-bold text-[#151515] tabular-nums">{overview?.teamMembersCount ?? 0}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Managed Requests</dt>
                <dd className="font-bold text-[#151515] tabular-nums">{overview?.managedRequestsCount ?? 0}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-2">
                <dt className="text-[#5C6460]">Assigned Clients</dt>
                <dd className="font-bold text-[#151515] tabular-nums">{overview?.assignedClientsCount ?? 0}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#5C6460]">Overdue Tasks / Follow-ups</dt>
                <dd className={`font-bold tabular-nums ${overdueTotal > 0 ? 'text-red-600' : 'text-[#056B3C]'}`}>
                  {overdueTotal}
                </dd>
              </div>
            </dl>
          </div>
          <Link to="/employer/hr-management" className="mt-4 text-xs font-semibold text-[#2C4364] hover:underline">
            Manage Team &amp; HR Users →
          </Link>
        </section>
      </div>
    </div>
  );
}

export function HrManagerRecruitmentView() {
  const [clients, setClients] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [vacancies, setVacancies] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [tab, setTab] = useState<'vacancies' | 'pipeline' | 'clients'>('vacancies');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    Promise.allSettled([
      employerApi.get('/recruitment/clients'),
      employerApi.get('/recruitment/requests'),
      employerApi.get('/recruitment/requirements'),
      employerApi.get('/recruitment/submissions'),
      employerApi.get('/hrms/employees'),
    ]).then(([c, r, v, s, e]) => {
      if (c.status === 'fulfilled') setClients(c.value.data?.data ?? []);
      if (r.status === 'fulfilled') setRequests(r.value.data?.data ?? []);
      if (v.status === 'fulfilled') setVacancies(v.value.data?.data ?? []);
      if (s.status === 'fulfilled') setSubmissions(s.value.data?.data ?? []);
      if (e.status === 'fulfilled') setEmployees(e.value.data?.data ?? []);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const convertToVacancy = async (reqId: string) => {
    if (clients.length === 0) {
      setError('Create or assign a Managed Client first.');
      return;
    }
    try {
      await employerApi.post(`/recruitment/requests/${reqId}/convert`, {
        clientId: clients[0]._id,
      });
      setFeedback('Converted request to active vacancy.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to convert request.');
    }
  };

  const reassignVacancy = async (vacancyId: string, recruiterUserId: string) => {
    if (!recruiterUserId) return;
    try {
      await employerApi.patch(`/recruitment/requirements/${vacancyId}/assign`, {
        assignedRecruiterId: recruiterUserId,
        reason: 'Reassigned by HR Manager',
      });
      setFeedback('Vacancy reassigned.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not reassign vacancy.');
    }
  };

  const updateVacancyStatus = async (vacancyId: string, status: 'open' | 'on_hold' | 'filled' | 'cancelled') => {
    try {
      await employerApi.patch(`/recruitment/requirements/${vacancyId}/status`, { status });
      setFeedback(`Vacancy marked ${status}.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update vacancy status.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="font-serif text-2xl font-bold">Client, Vacancy &amp; Pipeline Management</h1>
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'vacancies', label: `Vacancies (${vacancies.length}) & Requests (${requests.length})` },
          { key: 'pipeline', label: `Pipeline (${submissions.length})` },
          { key: 'clients', label: `Assigned Clients (${clients.length})` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as typeof tab)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === t.key ? 'bg-[#2C4364] text-white' : 'border border-[#E2E6E3] bg-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] p-3 text-xs text-[#1F3048]">{feedback}</div>}

      {tab === 'vacancies' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-2">
            <h2 className="font-serif text-lg font-bold">Managed Recruitment Requests</h2>
            {requests.map((r) => (
              <div key={r._id} className="flex items-center justify-between border-b border-[#E2E6E3] pb-2 text-xs last:border-0">
                <span>{r.jobTitle} ({r.companyId?.name}) — {r.status}</span>
                <button onClick={() => convertToVacancy(r._id)} className="rounded-lg bg-[#2C4364] px-3 py-1 text-white">
                  Create Vacancy
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-3">
            <h2 className="font-serif text-lg font-bold">Active Vacancies &amp; Assignment</h2>
            {vacancies.map((v) => (
              <div key={v._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6E3] pb-2 text-xs last:border-0">
                <div>
                  <p className="font-semibold text-sm">{v.title}</p>
                  <p className="text-[#5C6460]">
                    {v.clientId?.companyName} • {v.location} • Assigned: {v.assignedRecruiterId?.fullName || 'Unassigned'} • Status: <strong>{v.status}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    defaultValue=""
                    onChange={(e) => reassignVacancy(v._id, e.target.value)}
                    className="rounded-lg border border-[#E2E6E3] px-2 py-1"
                  >
                    <option value="">Assign Recruiter...</option>
                    {employees.map((emp) => (
                      <option key={emp._id} value={emp.userId?._id}>
                        {emp.userId?.fullName} ({emp.designation})
                      </option>
                    ))}
                  </select>
                  <button onClick={() => updateVacancyStatus(v._id, 'on_hold')} className="rounded-lg border px-2 py-1">Hold</button>
                  <button onClick={() => updateVacancyStatus(v._id, 'filled')} className="rounded-lg border border-[#2C4364] px-2 py-1 text-[#2C4364]">Mark Filled</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'pipeline' && (
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-2 text-xs">
          {submissions.map((s) => (
            <div key={s._id} className="flex justify-between border-b border-[#E2E6E3] pb-2 last:border-0">
              <div>
                <p className="font-semibold text-sm">{s.candidateId?.fullName || 'Candidate'}</p>
                <p className="text-[#5C6460]">
                  {s.requirementId?.title} • History entries: {s.stageHistory?.length ?? 0}
                </p>
              </div>
              <span className="rounded-full bg-[#EAEFF5] px-3 py-1 font-semibold capitalize text-[#1F3048]">
                {s.stage}
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'clients' && (
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-2 text-xs">
          {clients.map((c) => (
            <div key={c._id} className="flex justify-between border-b border-[#E2E6E3] pb-2 last:border-0">
              <span>{c.companyName} — {c.contactName} ({c.contactEmail})</span>
              <span className="capitalize font-semibold">{c.agreementStatus} ({c.feePercentage ?? 8.33}%)</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function HrManagerTeamTasksView() {
  const [employees, setEmployees] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    Promise.all([employerApi.get('/hrms/employees'), employerApi.get('/hrms/tasks')])
      .then(([e, t]) => {
        setEmployees(e.data?.data ?? []);
        setTasks(t.data?.data ?? []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await employerApi.post('/hrms/tasks', { title, assignedTo, priority: 'medium' });
      setFeedback('Task assigned.');
      setTitle('');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to assign task.');
    }
  };

  const reassignTask = async (taskId: string, newUserId: string) => {
    if (!newUserId) return;
    try {
      await employerApi.patch(`/hrms/tasks/${taskId}/assign`, { assignedTo: newUserId });
      setFeedback('Task reassigned.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to reassign task.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="font-serif text-2xl font-bold">Team &amp; Task Allocation</h1>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] p-3 text-xs text-[#1F3048]">{feedback}</div>}

      <form onSubmit={createTask} className="grid gap-3 rounded-2xl border border-[#E2E6E3] bg-white p-5 sm:grid-cols-3">
        <input required placeholder="Task Title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        <select required value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm">
          <option value="">Select Team Member...</option>
          {employees.map((e) => (
            <option key={e._id} value={e.userId?._id}>
              {e.userId?.fullName} ({e.designation})
            </option>
          ))}
        </select>
        <button type="submit" className="rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white">Assign Task</button>
      </form>

      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-2 text-xs">
        {tasks.map((t) => (
          <div key={t._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6E3] pb-2 last:border-0">
            <span>
              <strong>{t.title}</strong> — Assigned to: {t.assignedTo?.fullName || '—'} • Status: {t.status}
            </span>
            <select defaultValue="" onChange={(e) => reassignTask(t._id, e.target.value)} className="rounded-lg border border-[#E2E6E3] px-2 py-1">
              <option value="">Reassign...</option>
              {employees.map((e) => (
                <option key={e._id} value={e.userId?._id}>{e.userId?.fullName}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HrManagerReportsView() {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appliedStart, setAppliedStart] = useState('');
  const [appliedEnd, setAppliedEnd] = useState('');

  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignScope, setAssignScope] = useState<'team' | 'member'>('team');
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [taskModalError, setTaskModalError] = useState('');
  const [updatingTaskId, setUpdatingTaskId] = useState('');

  const loadReport = (from = appliedStart, to = appliedEnd) => {
    setLoading(true);
    setError('');
    const params: Record<string, string> = {};
    if (from) params.startDate = from;
    if (to) params.endDate = to;
    employerApi
      .get('/recruitment/management/team-report', { params })
      .then((res) => setReport(res.data?.data ?? null))
      .catch((err: any) => setError(err?.response?.data?.message || 'Failed to load team report.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadReport('', '');
  }, []);

  const vp = report?.vacancyProgress || {};
  const fc = report?.followUpCompletion || {};
  const sc = report?.sourcingAndConversion || {};
  const bs = report?.branchSummary || null;
  const teams: any[] = report?.teams ?? [];
  const tasks: any[] = report?.tasks ?? [];

  const allMembersMap = new Map<string, any>();
  for (const t of teams) {
    for (const m of t.members ?? []) {
      if (m?.userId && !allMembersMap.has(m.userId)) {
        allMembersMap.set(m.userId, { ...m, teamName: t.name });
      }
    }
  }
  const allMembers = Array.from(allMembersMap.values());

  const totalVac = Math.max(vp.totalVacancies ?? 0, (vp.openVacancies ?? 0) + (vp.filledVacancies ?? 0));
  const vacFillPct = totalVac ? Math.round(((vp.filledVacancies ?? 0) / totalVac) * 100) : 0;
  const taskPct = fc.totalTasks ? Math.round(((fc.completedTasks ?? 0) / fc.totalTasks) * 100) : 0;
  const subPct = sc.submissionRatePercent ?? 0;
  const intPct = sc.interviewConversionPercent ?? 0;

  const applyDatePreset = (preset: 'all' | '7d' | '30d' | 'month') => {
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      setAppliedStart('');
      setAppliedEnd('');
      loadReport('', '');
      return;
    }
    const today = new Date();
    const toStr = today.toISOString().slice(0, 10);
    let fromDate = new Date(today);
    if (preset === '7d') fromDate.setDate(today.getDate() - 6);
    else if (preset === '30d') fromDate.setDate(today.getDate() - 29);
    else if (preset === 'month') fromDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const fromStr = fromDate.toISOString().slice(0, 10);
    setStartDate(fromStr);
    setEndDate(toStr);
    setAppliedStart(fromStr);
    setAppliedEnd(toStr);
    loadReport(fromStr, toStr);
  };

  const handleApplyDates = () => {
    if (startDate && endDate && endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    setAppliedStart(startDate);
    setAppliedEnd(endDate);
    loadReport(startDate, endDate);
  };

  const openAssignModal = (teamId = '', memberId = '') => {
    setTaskModalError('');
    setTaskTitle('');
    setTaskDescription('');
    setTaskPriority('medium');
    setTaskDueDate('');
    if (memberId) {
      setAssignScope('member');
      setSelectedMemberId(memberId);
      setSelectedTeamId(teamId || teams[0]?.id || '');
    } else {
      setAssignScope('team');
      setSelectedTeamId(teamId || teams[0]?.id || '');
      setSelectedMemberId(allMembers[0]?.userId || '');
    }
    setAssignModalOpen(true);
  };

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setTaskModalError('');
    if (taskTitle.trim().length < 3) {
      setTaskModalError('Task title must be at least 3 characters.');
      return;
    }

    let assignedToIds: string[] = [];
    if (assignScope === 'team') {
      const targetTeam = teams.find((t) => t.id === selectedTeamId);
      assignedToIds = (targetTeam?.members ?? []).map((m: any) => m.userId).filter(Boolean);
      if (assignedToIds.length === 0) {
        setTaskModalError('Selected team has no assigned members.');
        return;
      }
    } else {
      if (!selectedMemberId) {
        setTaskModalError('Please select a team member.');
        return;
      }
      assignedToIds = [selectedMemberId];
    }

    setAssigning(true);
    try {
      const res = await employerApi.post('/hrms/tasks', {
        title: taskTitle.trim(),
        description: taskDescription.trim() || undefined,
        priority: taskPriority,
        dueDate: taskDueDate || undefined,
        assignedToIds,
      });
      setAssignModalOpen(false);
      setFeedback(res.data?.message || 'Task assigned successfully.');
      loadReport(appliedStart, appliedEnd);
    } catch (err: any) {
      setTaskModalError(err?.response?.data?.message || 'Failed to assign task.');
    } finally {
      setAssigning(false);
    }
  };

  const handleTaskStatusChange = async (taskId: string, status: 'todo' | 'in_progress' | 'completed') => {
    setUpdatingTaskId(taskId);
    setError('');
    try {
      await employerApi.patch(`/hrms/tasks/${taskId}/status`, { status });
      setFeedback('Task status updated.');
      loadReport(appliedStart, appliedEnd);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update task status.');
    } finally {
      setUpdatingTaskId('');
    }
  };

  const csvCell = (value: unknown) => {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };

  const handleDownloadCsv = () => {
    const lines: string[] = [];
    const rangeLabel = appliedStart || appliedEnd ? `${appliedStart || 'Start'} to ${appliedEnd || 'Today'}` : 'All Time';
    lines.push(['Team Performance & Conversion Report', rangeLabel].map(csvCell).join(','));
    lines.push('');
    lines.push(['Metric', 'Value'].map(csvCell).join(','));
    lines.push(['Open / Published Vacancies', vp.openVacancies ?? 0].map(csvCell).join(','));
    lines.push(['Pending Approval Vacancies', vp.pendingApproval ?? 0].map(csvCell).join(','));
    lines.push(['Filled / Closed Vacancies', vp.filledVacancies ?? 0].map(csvCell).join(','));
    lines.push(['Total Tasks & Interviews', fc.totalTasks ?? 0].map(csvCell).join(','));
    lines.push(['Completed Tasks & Interviews', fc.completedTasks ?? 0].map(csvCell).join(','));
    lines.push(['Progression Rate (%)', subPct].map(csvCell).join(','));
    lines.push(['Interview Conversion (%)', intPct].map(csvCell).join(','));
    lines.push(['Closed Placements', sc.placementsClosed ?? 0].map(csvCell).join(','));

    if (bs) {
      lines.push('');
      lines.push('Branch Hiring Funnel Breakdown');
      lines.push(['Total Jobs', 'Applications', 'Shortlisted', 'Interviews', 'Selected', 'Rejected'].map(csvCell).join(','));
      lines.push(
        [bs.totalVacancies, bs.totalApplications, bs.shortlisted, bs.interviewsTotal, bs.selected, bs.rejected]
          .map(csvCell)
          .join(',')
      );
    }

    lines.push('');
    lines.push('Teams & Assigned Members');
    lines.push(['Team Name', 'Type', 'Code / Dept', 'Leader', 'Member Name', 'Email', 'Role / Designation', 'Tasks Done', 'Tasks Total', 'Submissions'].map(csvCell).join(','));
    for (const t of teams) {
      if ((t.members ?? []).length === 0) {
        lines.push([t.name, t.type, t.code || t.department || '', t.leaderName || '', 'No members', '', '', 0, 0, 0].map(csvCell).join(','));
      } else {
        for (const m of t.members) {
          lines.push(
            [
              t.name,
              t.type === 'branch' ? 'Branch Team' : 'Internal Team',
              t.code || t.department || '',
              t.leaderName || '',
              m.fullName,
              m.email,
              m.designation || m.role,
              m.tasksCompleted,
              m.tasksTotal,
              m.submissionsCount,
            ]
              .map(csvCell)
              .join(',')
          );
        }
      }
    }

    lines.push('');
    lines.push('Team Tasks');
    lines.push(['Task Title', 'Assigned To', 'Email', 'Priority', 'Status', 'Due Date', 'Created At'].map(csvCell).join(','));
    for (const task of tasks) {
      lines.push(
        [
          task.title,
          task.assignedTo?.fullName || '',
          task.assignedTo?.email || '',
          task.priority,
          task.status,
          task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : '',
          task.createdAt ? new Date(task.createdAt).toISOString().slice(0, 10) : '',
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const suffix = appliedStart || appliedEnd ? `_${appliedStart || 'start'}_${appliedEnd || 'today'}` : '';
    a.download = `team-report${suffix}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback('Team report downloaded as CSV.');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#151515]">Team Performance &amp; Conversion Reports</h1>
          <p className="mt-1 text-xs text-[#5C6460]">
            Live team rosters, assigned tasks, branch hiring progress, date filters, and exportable reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAssignModal()}
            disabled={teams.length === 0 && allMembers.length === 0}
            className="rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048] disabled:opacity-50"
          >
            + Assign Task to Team
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={!report}
            className="rounded-xl border border-[#2C4364] bg-white px-4 py-2 text-xs font-semibold text-[#2C4364] hover:bg-[#EAEFF5] disabled:opacity-50"
          >
            Download Report (CSV)
          </button>
          <button
            type="button"
            onClick={() => loadReport(appliedStart, appliedEnd)}
            className="rounded-xl border border-[#E2E6E3] bg-white px-4 py-2 text-xs font-semibold text-[#151515] hover:border-[#2C4364]"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Date Filter Bar */}
      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5C6460]">From Date</label>
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-xl border border-[#E2E6E3] px-3 py-1.5 text-xs focus:border-[#2C4364] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5C6460]">To Date</label>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-xl border border-[#E2E6E3] px-3 py-1.5 text-xs focus:border-[#2C4364] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleApplyDates}
              className="rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
            >
              Apply Filter
            </button>
            {(appliedStart || appliedEnd || startDate || endDate) && (
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs font-semibold text-[#5C6460] hover:text-[#151515]"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', 'All Time'],
              ['7d', 'Last 7 Days'],
              ['30d', 'Last 30 Days'],
              ['month', 'This Month'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyDatePreset(key)}
                className="rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-2.5 py-1.5 text-[11px] font-semibold text-[#151515] hover:border-[#2C4364]"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {(appliedStart || appliedEnd) && (
          <p className="mt-2 text-[11px] text-[#5C6460]">
            Showing data from <strong>{appliedStart || 'beginning'}</strong> to <strong>{appliedEnd || 'today'}</strong>.
          </p>
        )}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">{feedback}</div>}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 text-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-sm text-[#151515]">Vacancy Progress</p>
            <span className="font-semibold text-[#079B55] tabular-nums">{vacFillPct}% filled</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div className="h-full rounded-full bg-[#079B55]" style={{ width: `${vacFillPct}%` }} />
          </div>
          <div className="space-y-1 pt-1 text-[#5C6460]">
            <p className="flex justify-between"><span>Open / Published</span><strong className="text-[#151515] tabular-nums">{vp.openVacancies ?? 0}</strong></p>
            <p className="flex justify-between"><span>Pending Approval</span><strong className="text-amber-700 tabular-nums">{vp.pendingApproval ?? 0}</strong></p>
            <p className="flex justify-between"><span>Filled / Closed</span><strong className="text-[#056B3C] tabular-nums">{vp.filledVacancies ?? 0}</strong></p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 text-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-sm text-[#151515]">Follow-up &amp; Interviews</p>
            <span className="font-semibold text-[#2563EB] tabular-nums">{taskPct}% done</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${taskPct}%` }} />
          </div>
          <div className="space-y-1 pt-1 text-[#5C6460]">
            <p className="flex justify-between"><span>Total Tasks &amp; Interviews</span><strong className="text-[#151515] tabular-nums">{fc.totalTasks ?? 0}</strong></p>
            <p className="flex justify-between"><span>Completed</span><strong className="text-[#056B3C] tabular-nums">{fc.completedTasks ?? 0}</strong></p>
            <p className="flex justify-between"><span>Remaining</span><strong className="text-[#5C6460] tabular-nums">{Math.max(0, (fc.totalTasks ?? 0) - (fc.completedTasks ?? 0))}</strong></p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 text-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-sm text-[#151515]">Conversion &amp; Placements</p>
            <span className="font-semibold text-[#2C4364] tabular-nums">{subPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div className="h-full rounded-full bg-[#2C4364]" style={{ width: `${subPct}%` }} />
          </div>
          <div className="space-y-1 pt-1 text-[#5C6460]">
            <p className="flex justify-between"><span>Progression Rate</span><strong className="text-[#151515] tabular-nums">{subPct}%</strong></p>
            <p className="flex justify-between"><span>Interview Conversion</span><strong className="text-[#2563EB] tabular-nums">{intPct}%</strong></p>
            <p className="flex justify-between"><span>Closed Placements</span><strong className="text-[#056B3C] tabular-nums">{sc.placementsClosed ?? 0}</strong></p>
          </div>
        </div>
      </div>

      {bs && (bs.totalVacancies > 0 || bs.totalApplications > 0 || bs.interviewsTotal > 0) && (
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <h2 className="font-serif text-base font-bold text-[#151515]">Branch Hiring Funnel Breakdown</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Total Jobs', value: bs.totalVacancies },
              { label: 'Applications', value: bs.totalApplications },
              { label: 'Shortlisted', value: bs.shortlisted },
              { label: 'Interviews', value: bs.interviewsTotal },
              { label: 'Selected', value: bs.selected },
              { label: 'Rejected', value: bs.rejected },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-[#F7F8F6] p-3 text-center">
                <p className="text-lg font-bold text-[#151515] tabular-nums">{item.value}</p>
                <p className="text-[11px] font-medium text-[#5C6460]">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Teams & Assigned Members */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg font-bold text-[#151515]">
            Teams &amp; Assigned Members ({teams.length})
          </h2>
          <span className="text-xs text-[#5C6460]">{allMembers.length} total unique members</span>
        </div>

        {teams.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6 text-center text-xs text-[#5C6460]">
            No teams or branch members found in your scope yet.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {teams.map((team) => {
              const members: any[] = team.members ?? [];
              const completion = team.tasksTotal
                ? Math.round((team.tasksCompleted / team.tasksTotal) * 100)
                : 0;
              return (
                <div key={team.id} className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-base font-bold text-[#151515]">{team.name}</h3>
                        <span className="rounded-md bg-[#EAEFF5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1F3048]">
                          {team.type === 'branch' ? 'Branch Team' : 'Internal Team'}
                        </span>
                        {team.code && (
                          <span className="rounded-md bg-[#F7F8F6] px-2 py-0.5 text-[10px] font-medium text-[#5C6460]">
                            {team.code}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#5C6460]">
                        {team.leaderName ? `Lead: ${team.leaderName}` : 'No lead assigned'}
                        {team.department ? ` • ${team.department}` : ''}
                        {` • ${members.length} ${members.length === 1 ? 'member' : 'members'}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={members.length === 0}
                      onClick={() => openAssignModal(team.id)}
                      className="rounded-xl border border-[#2C4364] px-3 py-1.5 text-[11px] font-semibold text-[#2C4364] hover:bg-[#EAEFF5] disabled:opacity-40"
                    >
                      Assign Task
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[#5C6460]">
                      <span>Task Completion: <strong className="text-[#151515]">{team.tasksCompleted}/{team.tasksTotal}</strong></span>
                      <span className="font-semibold text-[#151515] tabular-nums">{completion}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                      <div className="h-full rounded-full bg-[#2C4364]" style={{ width: `${completion}%` }} />
                    </div>
                  </div>

                  {members.length === 0 ? (
                    <p className="rounded-xl bg-[#F7F8F6] p-3 text-xs text-[#5C6460]">No members assigned to this team yet.</p>
                  ) : (
                    <div className="divide-y divide-[#E2E6E3] rounded-xl border border-[#E2E6E3]">
                      {members.map((m) => (
                        <div key={m.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#151515]">{m.fullName}</p>
                            <p className="truncate text-[11px] text-[#5C6460]">
                              {m.designation || m.role} • {m.email}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 text-[11px]">
                            <span className="text-[#5C6460] tabular-nums">
                              Tasks: <strong className="text-[#151515]">{m.tasksCompleted}/{m.tasksTotal}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => openAssignModal(team.id, m.userId)}
                              className="font-semibold text-[#2C4364] hover:underline"
                            >
                              + Task
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Team Tasks List */}
      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-bold text-[#151515]">Team Tasks ({tasks.length})</h2>
          {(teams.length > 0 || allMembers.length > 0) && (
            <button
              type="button"
              onClick={() => openAssignModal()}
              className="text-xs font-semibold text-[#2C4364] hover:underline"
            >
              + Assign New Task
            </button>
          )}
        </div>

        {tasks.length === 0 ? (
          <p className="rounded-xl bg-[#F7F8F6] p-4 text-center text-xs text-[#5C6460]">
            No tasks found for the selected date range. Use “Assign Task to Team” to create tasks.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#E2E6E3] text-[11px] font-semibold uppercase text-[#5C6460]">
                <tr>
                  <th className="py-2 pr-3">Task</th>
                  <th className="py-2 pr-3">Assigned To</th>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">Due Date</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6E3]">
                {tasks.map((task) => (
                  <tr key={task._id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#151515]">{task.title}</p>
                      {task.description && (
                        <p className="text-[11px] text-[#5C6460]">{task.description}</p>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-[#151515]">
                      <p className="font-medium">{task.assignedTo?.fullName || '—'}</p>
                      <p className="text-[11px] text-[#5C6460]">{task.assignedTo?.email || ''}</p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          task.priority === 'high'
                            ? 'bg-red-50 text-red-700'
                            : task.priority === 'low'
                              ? 'bg-[#F7F8F6] text-[#5C6460]'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {task.priority || 'medium'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-[#5C6460] tabular-nums">
                      {task.dueDate ? new Date(task.dueDate).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td className="py-2.5">
                      <select
                        disabled={updatingTaskId === task._id}
                        value={task.status || 'todo'}
                        onChange={(e) =>
                          handleTaskStatusChange(
                            task._id,
                            e.target.value as 'todo' | 'in_progress' | 'completed'
                          )
                        }
                        className="rounded-lg border border-[#E2E6E3] bg-white px-2 py-1 text-[11px] font-semibold text-[#151515] focus:border-[#2C4364] focus:outline-none disabled:opacity-50"
                      >
                        <option value="todo">To Do</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Assign Task Modal */}
      {assignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-3">
              <h2 className="font-serif text-lg font-bold text-[#151515]">Assign Task</h2>
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-[#5C6460] hover:bg-[#F7F8F6]"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleAssignTask} className="mt-4 space-y-3 text-xs">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAssignScope('team')}
                  className={`flex-1 rounded-xl border px-3 py-2 font-semibold ${
                    assignScope === 'team'
                      ? 'border-[#2C4364] bg-[#EAEFF5] text-[#1F3048]'
                      : 'border-[#E2E6E3] text-[#5C6460]'
                  }`}
                >
                  Entire Team
                </button>
                <button
                  type="button"
                  onClick={() => setAssignScope('member')}
                  className={`flex-1 rounded-xl border px-3 py-2 font-semibold ${
                    assignScope === 'member'
                      ? 'border-[#2C4364] bg-[#EAEFF5] text-[#1F3048]'
                      : 'border-[#E2E6E3] text-[#5C6460]'
                  }`}
                >
                  Specific Member
                </button>
              </div>

              {assignScope === 'team' ? (
                <div>
                  <label className="mb-1 block font-semibold text-[#151515]">Select Team *</label>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => setSelectedTeamId(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                  >
                    <option value="">Select team...</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({(t.members ?? []).length} members)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-semibold text-[#151515]">Select Member *</label>
                  <select
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                  >
                    <option value="">Select member...</option>
                    {allMembers.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.fullName} — {m.teamName} ({m.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Task Title *</label>
                <input
                  required
                  placeholder="e.g. Follow up with shortlisted candidates"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Description (optional)</label>
                <textarea
                  rows={2}
                  placeholder="Add instructions or goals..."
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#151515]">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#151515]">Due Date (optional)</label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                  />
                </div>
              </div>

              {taskModalError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {taskModalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModalOpen(false)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-semibold text-[#5C6460]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assigning}
                  className="rounded-xl bg-[#2C4364] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1F3048] disabled:opacity-50"
                >
                  {assigning ? 'Assigning...' : 'Assign Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
