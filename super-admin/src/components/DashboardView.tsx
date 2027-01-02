import React, { useEffect, useState } from 'react';
import {
  Users,
  Building2,
  CheckCircle2,
  Briefcase,
  Globe,
  FileText,
  Target,
  Clock,
  Send,
  Award,
  TrendingUp,
  IndianRupee,
  UserCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateTimeIST, formatINR } from '@essprout/utils';
import { adminApi } from '../lib/api';

interface OverviewData {
  totalCompanies: number;
  activeCompanies: number;
  pendingCompanies: number;
  totalCandidates: number;
  totalHRs: number;
  totalJobs: number;
  publishedJobs: number;
  pendingJobApprovals: number;
  hotJobs: number;
  totalApplications: number;
  activeVacancies: number;
  pendingRecruitmentRequests: number;
  pendingApprovals: number;
  managedSubmissions: number;
  pipelineByStage: Record<string, number>;
  placementsCount: number;
  hrTeamPerformance: {
    counsellingSessions: number;
    screeningReviews: number;
    tasksCompleted: number;
    scopedEmployeesCount: number;
  };
  activeSubscriptions: number;
  monthlyRevenueINR: number;
  yearlyRevenueINR: number;
  totalRevenueINR: number;
  invoicedINR: number;
  collectedINR: number;
  pendingPaymentsINR: number;
  pendingPaymentOrders: number;
  recentEmployerRequests?: Array<{
    _id: string;
    name: string;
    email?: string;
    verificationStatus?: string;
    createdAt?: string;
    ownerId?: { fullName?: string; email?: string };
  }>;
  recentCandidateRegistrations?: Array<{
    _id: string;
    fullName: string;
    email: string;
    phone?: string;
    isVerified?: boolean;
    createdAt?: string;
  }>;
}

export function DashboardView() {
  const [stats, setStats] = useState<OverviewData | null>(null);
  const [branches, setBranches] = useState<Array<{ _id: string; name: string }>>([]);
  const [clients, setClients] = useState<Array<{ _id: string; companyName: string }>>([]);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    branchId: '',
    team: '',
    clientId: '',
    location: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = () => {
    setLoading(true);
    setError('');
    const params: Record<string, string> = {};
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params[k] = v;
    });
    adminApi
      .get('/admin/overview', { params })
      .then((res) => setStats(res.data?.data ?? null))
      .catch((err) => {
        setError(err?.response?.data?.message || 'Failed to load Admin overview.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOverview();
    Promise.allSettled([
      adminApi.get('/hrms/branches'),
      adminApi.get('/recruitment/clients'),
    ]).then(([bRes, cRes]) => {
      if (bRes.status === 'fulfilled') setBranches(bRes.value.data?.data ?? []);
      if (cRes.status === 'fulfilled') setClients(cRes.value.data?.data ?? []);
    });
  }, []);

  const kpis = [
    { label: 'Total Candidates', value: stats?.totalCandidates ?? 0, icon: Users, accent: 'bg-[#1E354D]/10 text-[#1E354D]' },
    { label: 'Total Employers', value: stats?.totalCompanies ?? 0, icon: Building2, accent: 'bg-[#1E354D]/10 text-[#1E354D]' },
    { label: 'Active Employers', value: stats?.activeCompanies ?? 0, icon: CheckCircle2, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Total Jobs', value: stats?.totalJobs ?? 0, icon: Briefcase, accent: 'bg-[#1E354D]/10 text-[#1E354D]' },
    { label: 'Published Jobs', value: stats?.publishedJobs ?? 0, icon: Globe, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Applications', value: stats?.totalApplications ?? 0, icon: FileText, accent: 'bg-sky-50 text-sky-700' },
    { label: 'Active Vacancies', value: stats?.activeVacancies ?? 0, icon: Target, accent: 'bg-emerald-50 text-emerald-700' },
    { label: 'Pending Approvals', value: stats?.pendingApprovals ?? 0, icon: Clock, accent: 'bg-amber-50 text-amber-700' },
    { label: 'Submissions', value: stats?.managedSubmissions ?? 0, icon: Send, accent: 'bg-indigo-50 text-indigo-700' },
    { label: 'Placements', value: stats?.placementsCount ?? 0, icon: Award, accent: 'bg-[#FFF4DC] text-[#152638]' },
  ];

  const totalPipeline = Object.values(stats?.pipelineByStage ?? {}).reduce((sum, n) => sum + Number(n || 0), 0);

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl font-bold text-[#151515] sm:text-3xl">Admin Overview</h1>
          <p className="mt-1 text-xs text-[#5C6460] sm:text-sm">
            Real-time platform metrics, recruitment pipeline, HR performance, and revenue analytics.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="shrink-0 whitespace-nowrap rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E354D] transition hover:border-[#1E354D]"
        >
          Refresh Metrics
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-[74px] animate-pulse rounded-xl border border-[#E2E6E3] bg-white p-2.5 sm:h-24 sm:rounded-2xl sm:p-4" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {kpis.map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.label}
                  className="flex min-w-0 flex-col justify-between rounded-xl border border-[#E2E6E3] bg-white p-2.5 transition hover:border-[#1E354D]/35 hover:shadow-sm sm:rounded-2xl sm:p-4"
                >
                  <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                    <p className="text-[10px] font-medium leading-tight text-[#5C6460] sm:text-xs sm:leading-snug">
                      {m.label}
                    </p>
                    <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md sm:h-7 sm:w-7 sm:rounded-lg ${m.accent}`}>
                      <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    </span>
                  </div>
                  <p className="mt-1.5 font-sans text-lg font-bold leading-none tabular-nums text-[#151515] sm:mt-3 sm:text-2xl">
                    {m.value}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
            {/* Recruitment Pipeline */}
            <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1E354D]/10 text-[#1E354D]">
                  <TrendingUp className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif text-base font-bold text-[#151515] sm:text-lg">Recruitment Pipeline</h2>
                  <p className="text-[11px] text-[#5C6460] tabular-nums">{totalPipeline} total submissions</p>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                {Object.keys(stats?.pipelineByStage ?? {}).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E2E6E3] bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                    No pipeline submissions yet.
                  </div>
                ) : (
                  Object.entries(stats?.pipelineByStage ?? {}).map(([stage, count]) => {
                    const pct = totalPipeline > 0 ? Math.min(100, Math.round((Number(count) / totalPipeline) * 100)) : 0;
                    return (
                      <div key={stage} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate capitalize text-[#5C6460]">{stage.replace(/_/g, ' ')}</span>
                          <span className="shrink-0 font-semibold tabular-nums text-[#151515]">{count}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E6E3]">
                          <div className="h-full rounded-full bg-[#1E354D]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* HR Team Performance */}
            <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <UserCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif text-base font-bold text-[#151515] sm:text-lg">HR Team Performance</h2>
                  <p className="text-[11px] text-[#5C6460]">Activity across scoped team</p>
                </div>
              </div>
              <div className="mt-4 divide-y divide-[#E2E6E3] text-xs">
                <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <span className="text-[#5C6460]">Active Scoped Employees</span>
                  <span className="font-semibold tabular-nums text-[#151515]">{stats?.hrTeamPerformance.scopedEmployeesCount ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[#5C6460]">Counselling Sessions</span>
                  <span className="font-semibold tabular-nums text-[#151515]">{stats?.hrTeamPerformance.counsellingSessions ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[#5C6460]">Screening Reviews</span>
                  <span className="font-semibold tabular-nums text-[#151515]">{stats?.hrTeamPerformance.screeningReviews ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                  <span className="text-[#5C6460]">Tasks Completed</span>
                  <span className="font-semibold tabular-nums text-[#151515]">{stats?.hrTeamPerformance.tasksCompleted ?? 0}</span>
                </div>
              </div>
            </div>

            {/* Revenue & Invoices */}
            <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFF4DC] text-[#152638]">
                  <IndianRupee className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif text-base font-bold text-[#151515] sm:text-lg">Revenue &amp; Invoices</h2>
                  <p className="text-[11px] text-[#5C6460] tabular-nums">{stats?.activeSubscriptions ?? 0} active subscriptions</p>
                </div>
              </div>
              <div className="mt-3 rounded-xl bg-[#1E354D] px-3.5 py-2.5 text-white">
                <p className="text-[11px] text-[#F6E8DA]/80">Monthly Revenue</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">
                  {formatINR(stats?.monthlyRevenueINR ?? 0)}
                </p>
              </div>
              <div className="mt-3 divide-y divide-[#E2E6E3] text-xs">
                <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                  <span className="text-[#5C6460]">Total Paid Revenue</span>
                  <span className="font-semibold tabular-nums text-[#151515]">{formatINR(stats?.totalRevenueINR ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-[#5C6460]">Total Invoiced (Employer)</span>
                  <span className="font-semibold tabular-nums text-[#151515]">{formatINR(stats?.invoicedINR ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                  <span className="text-[#5C6460]">Pending ({stats?.pendingPaymentOrders ?? 0} orders)</span>
                  <span className="shrink-0 font-semibold tabular-nums text-amber-700">
                    {formatINR(stats?.pendingPaymentsINR ?? 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
            {/* New Employer Registration Requests */}
            <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-serif text-base font-bold text-[#151515] sm:text-lg">
                      New Employer Registration Requests
                    </h2>
                    <p className="text-[11px] text-[#5C6460]">
                      Latest company registrations &amp; approval status
                    </p>
                  </div>
                </div>
                <Link
                  to="/company-onboarding"
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#1E354D] hover:underline"
                >
                  View All →
                </Link>
              </div>
              <div className="mt-4 divide-y divide-[#E2E6E3] text-xs">
                {(stats?.recentEmployerRequests ?? []).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E2E6E3] bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                    No recent employer registration requests.
                  </div>
                ) : (
                  (stats?.recentEmployerRequests ?? []).map((emp) => {
                    const st = String(emp.verificationStatus || 'pending').toLowerCase();
                    const badgeCls =
                      st === 'approved'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : st === 'rejected' || st === 'suspended'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800';
                    return (
                      <div key={emp._id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#151515]">{emp.name}</p>
                          <p className="truncate text-[11px] text-[#5C6460]">
                            {emp.ownerId?.fullName ? `${emp.ownerId.fullName} • ` : ''}
                            {emp.email || emp.ownerId?.email || '—'}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${badgeCls}`}>
                            {st.replace(/_/g, ' ')}
                          </span>
                          {emp.createdAt && (
                            <span className="text-[10px] text-[#5C6460]">{formatDateTimeIST(emp.createdAt)}</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* New Candidate Registrations */}
            <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                    <Users className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-serif text-base font-bold text-[#151515] sm:text-lg">
                      New Candidate Registrations
                    </h2>
                    <p className="text-[11px] text-[#5C6460]">
                      Most recently signed up candidates
                    </p>
                  </div>
                </div>
                <Link
                  to="/candidates"
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#1E354D] hover:underline"
                >
                  View All →
                </Link>
              </div>
              <div className="mt-4 divide-y divide-[#E2E6E3] text-xs">
                {(stats?.recentCandidateRegistrations ?? []).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E2E6E3] bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                    No recent candidate registrations.
                  </div>
                ) : (
                  (stats?.recentCandidateRegistrations ?? []).map((cand) => (
                    <div key={cand._id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#151515]">{cand.fullName}</p>
                        <p className="truncate text-[11px] text-[#5C6460]">
                          {cand.email}
                          {cand.phone ? ` • ${cand.phone}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            cand.isVerified
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {cand.isVerified ? 'Verified' : 'Unverified'}
                        </span>
                        {cand.createdAt && (
                          <span className="text-[10px] text-[#5C6460]">{formatDateTimeIST(cand.createdAt)}</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
