import React, { useEffect, useState } from 'react';
import { Copy, Check, X } from 'lucide-react';
import { formatINR } from '@essprout/utils';
import { adminApi } from '../lib/api';

type CategoryKey = 'all' | 'job_posting' | 'candidate_access' | 'hot_vacancy' | 'combo' | 'candidate';

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All Plans',
  job_posting: 'Job Posting Plans',
  candidate_access: 'Candidate Access Plans',
  hot_vacancy: 'Hot Job Plans',
  combo: 'Combo Plans',
  candidate: 'Candidate Plans',
};

const EMPTY_FORM = {
  name: '',
  code: '',
  category: 'job_posting' as 'job_posting' | 'candidate_access' | 'hot_vacancy' | 'combo' | 'candidate',
  shortDescription: '',
  displayOrder: 0,
  isFeatured: false,
  isPopular: false,
  basePriceINR: 999,
  gstApplicable: true,
  gstPercent: 18,
  validityDays: 30,
  renewalAvailable: true,
  jobCredits: 0,
  candidateViews: 0,
  hotJobCredits: 0,
  candidateSearchPermission: false,
  resumeDownloadPermission: false,
  candidateContactAccess: false,
  advancedSearchFilters: false,
  priorityVisibility: false,
  leadExtractionEnabled: false,
  leadCredits: 0,
  featuresText: '',
  status: 'draft' as 'draft' | 'published' | 'inactive' | 'archived',
  availableForPurchase: true,
  displayOnPricingPage: true,
};

export function DynamicPricingView({ section = 'all' }: { section?: 'all' | 'plans' | 'subscriptions' }) {
  const [overview, setOverview] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [categoryTab, setCategoryTab] = useState<CategoryKey>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [selectedSub, setSelectedSub] = useState<any>(null);
  const [subError, setSubError] = useState('');
  const [subFeedback, setSubFeedback] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [creditForm, setCreditForm] = useState({
    creditType: 'job' as 'job' | 'candidate_view' | 'hot_job',
    adjustmentType: 'add' as 'add' | 'remove',
    quantity: 1,
    reason: '',
    remarks: '',
  });
  const [extendForm, setExtendForm] = useState({
    newEndsAt: '',
    reason: '',
    remarks: '',
  });

  const loadAll = () => {
    const params = new URLSearchParams();
    if (categoryTab !== 'all') params.set('category', categoryTab);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());

    Promise.allSettled([
      adminApi.get('/admin/pricing/overview'),
      adminApi.get(`/admin/pricing/plans?${params.toString()}`),
      adminApi.get('/admin/pricing/subscriptions'),
    ]).then(([ov, pl, sb]) => {
      if (ov.status === 'fulfilled') setOverview(ov.value.data?.data ?? null);
      if (pl.status === 'fulfilled') setPlans(pl.value.data?.data ?? []);
      if (sb.status === 'fulfilled') setSubscriptions(sb.value.data?.data ?? []);
    });
  };

  useEffect(() => {
    loadAll();
  }, [categoryTab, statusFilter]);

  const gstAmount = form.gstApplicable
    ? Math.round((Number(form.basePriceINR || 0) * Number(form.gstPercent || 0)) / 100)
    : 0;
  const totalAmount = Number(form.basePriceINR || 0) + gstAmount;

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      category: categoryTab === 'all' ? 'job_posting' : categoryTab,
    });
    setModalOpen(true);
  };

  const openEdit = (p: any) => {
    setEditingId(p._id);
    setForm({
      name: p.name || '',
      code: p.code || '',
      category: p.category || 'job_posting',
      shortDescription: p.shortDescription || '',
      displayOrder: Number(p.displayOrder ?? 0),
      isFeatured: Boolean(p.isFeatured),
      isPopular: Boolean(p.isPopular),
      basePriceINR: Number(p.basePriceINR ?? p.priceMonthlyINR ?? 0),
      gstApplicable: Boolean(p.gstApplicable),
      gstPercent: Number(p.gstPercent ?? 18),
      validityDays: Number(p.validityDays ?? 30),
      renewalAvailable: p.renewalAvailable !== false,
      jobCredits: Number(p.credits?.jobCredits ?? 0),
      candidateViews: Number(p.credits?.candidateViews ?? 0),
      hotJobCredits: Number(p.credits?.hotJobCredits ?? 0),
      candidateSearchPermission: Boolean(p.credits?.candidateSearchPermission),
      resumeDownloadPermission: Boolean(p.credits?.resumeDownloadPermission),
      candidateContactAccess: Boolean(p.credits?.candidateContactAccess),
      advancedSearchFilters: Boolean(p.credits?.advancedSearchFilters),
      priorityVisibility: Boolean(p.credits?.priorityVisibility),
      leadExtractionEnabled: Boolean(p.credits?.leadExtractionEnabled),
      leadCredits: Number(p.credits?.leadCredits ?? 0),
      featuresText: Array.isArray(p.features) ? p.features.join('\n') : '',
      status: p.status || (p.isActive ? 'published' : 'inactive'),
      availableForPurchase: p.availableForPurchase !== false,
      displayOnPricingPage: p.displayOnPricingPage !== false,
    });
    setModalOpen(true);
  };

  const savePlan = async (targetStatus: 'draft' | 'published') => {
    setError('');
    setFeedback('');
    const payload = {
      name: form.name.trim(),
      code: form.code.trim() || undefined,
      audience: form.category === 'candidate' ? 'candidate' : 'employer',
      category: form.category,
      shortDescription: form.shortDescription.trim(),
      displayOrder: Number(form.displayOrder || 0),
      isFeatured: form.isFeatured,
      isPopular: form.isPopular,
      basePriceINR: Number(form.basePriceINR || 0),
      gstApplicable: form.gstApplicable,
      gstPercent: Number(form.gstPercent || 0),
      validityDays: Number.isFinite(Number(form.validityDays)) ? Number(form.validityDays) : 30,
      renewalAvailable: form.renewalAvailable,
      credits: {
        jobCredits: Number(form.jobCredits || 0),
        candidateViews: Number(form.candidateViews || 0),
        hotJobCredits: Number(form.hotJobCredits || 0),
        candidateSearchPermission: form.candidateSearchPermission,
        resumeDownloadPermission: form.resumeDownloadPermission,
        candidateContactAccess: form.candidateContactAccess,
        advancedSearchFilters: form.advancedSearchFilters,
        priorityVisibility: form.priorityVisibility,
        leadExtractionEnabled: form.leadExtractionEnabled,
        leadCredits: Number(form.leadCredits || 0),
      },
      features: form.featuresText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      status: targetStatus,
      availableForPurchase: targetStatus === 'published' ? form.availableForPurchase : false,
      displayOnPricingPage: targetStatus === 'published' ? form.displayOnPricingPage : false,
    };

    try {
      if (editingId) {
        await adminApi.patch(`/admin/pricing/plans/${editingId}`, payload);
        setFeedback(`Plan "${payload.name}" updated (${targetStatus}).`);
      } else {
        await adminApi.post('/admin/pricing/plans', payload);
        setFeedback(`Plan "${payload.name}" created (${targetStatus}).`);
      }
      setModalOpen(false);
      loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not save plan.');
    }
  };

  const toggleStatus = async (p: any) => {
    const next = p.status === 'published' ? 'inactive' : 'published';
    await adminApi.patch(`/admin/pricing/plans/${p._id}`, { status: next });
    setFeedback(`Plan "${p.name}" marked ${next}.`);
    loadAll();
  };

  const duplicatePlan = (p: any) => {
    setEditingId(null);
    setForm({
      name: `${p.name || 'Plan'} (Copy)`,
      code: '',
      category: p.category || 'job_posting',
      shortDescription: p.shortDescription || '',
      displayOrder: Number(p.displayOrder ?? 0),
      isFeatured: Boolean(p.isFeatured),
      isPopular: Boolean(p.isPopular),
      basePriceINR: Number(p.basePriceINR ?? p.priceMonthlyINR ?? 0),
      gstApplicable: Boolean(p.gstApplicable),
      gstPercent: Number(p.gstPercent ?? 18),
      validityDays: Number(p.validityDays ?? 30),
      renewalAvailable: p.renewalAvailable !== false,
      jobCredits: Number(p.credits?.jobCredits ?? 0),
      candidateViews: Number(p.credits?.candidateViews ?? 0),
      hotJobCredits: Number(p.credits?.hotJobCredits ?? 0),
      candidateSearchPermission: Boolean(p.credits?.candidateSearchPermission),
      resumeDownloadPermission: Boolean(p.credits?.resumeDownloadPermission),
      candidateContactAccess: Boolean(p.credits?.candidateContactAccess),
      advancedSearchFilters: Boolean(p.credits?.advancedSearchFilters),
      priorityVisibility: Boolean(p.credits?.priorityVisibility),
      leadExtractionEnabled: false,
      leadCredits: Number(p.credits?.leadCredits ?? 0),
      featuresText: Array.isArray(p.features) ? p.features.join('\n') : '',
      status: 'draft',
      availableForPurchase: true,
      displayOnPricingPage: true,
    });
    setModalOpen(true);
  };

  const openSubDetail = async (subId: string) => {
    setSubError('');
    setSubFeedback('');
    try {
      const { data } = await adminApi.get(`/admin/pricing/subscriptions/${subId}`);
      setSelectedSub(data?.data ?? null);
      setExtendForm({
        newEndsAt: data?.data?.endsAt ? new Date(data.data.endsAt).toISOString().slice(0, 10) : '',
        reason: '',
        remarks: '',
      });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load subscription details.');
    }
  };

  const copyText = (value: string, key: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(key);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const submitCreditAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSub) return;
    setSubError('');
    setSubFeedback('');
    try {
      await adminApi.post(`/admin/pricing/subscriptions/${selectedSub._id}/adjust-credits`, {
        ...creditForm,
        quantity: Number(creditForm.quantity),
      });
      setSubFeedback('Credits adjusted successfully.');
      setCreditForm({ creditType: 'job', adjustmentType: 'add', quantity: 1, reason: '', remarks: '' });
      await openSubDetail(selectedSub._id);
      loadAll();
    } catch (err: any) {
      setSubError(err?.response?.data?.message || 'Could not adjust credits.');
    }
  };

  const submitExtendValidity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSub) return;
    setSubError('');
    setSubFeedback('');
    try {
      await adminApi.post(`/admin/pricing/subscriptions/${selectedSub._id}/extend-validity`, extendForm);
      setSubFeedback('Subscription validity extended.');
      await openSubDetail(selectedSub._id);
      loadAll();
    } catch (err: any) {
      setSubError(err?.response?.data?.message || 'Could not extend validity.');
    }
  };

  const isSubscriptionsOnly = section === 'subscriptions';

  const getPlanStatus = (p: any) => String(p.status || (p.isActive ? 'published' : 'inactive')).toLowerCase();
  const activeOrOtherPlans = plans.filter((p) => getPlanStatus(p) !== 'draft');
  const draftPlans = plans.filter((p) => getPlanStatus(p) === 'draft');

  const filteredSubscriptions = subscriptions.filter((s) => {
    const snap = s.planSnapshot || {};
    const cat = String(snap.category || s.category || '').toLowerCase();
    const st = String(s.status || '').toLowerCase();
    if (categoryTab !== 'all' && cat !== categoryTab) return false;
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [
      s.companyId?.name,
      s.companyId?.email,
      s.userId?.fullName,
      s.userId?.email,
      snap.name,
      s.planCode,
      cat,
    ]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const handleDeletePlan = async (p: any) => {
    if (
      !window.confirm(
        `Delete plan "${p.name}"? This will remove it from Admin and prevent new purchases.`
      )
    ) {
      return;
    }
    setError('');
    try {
      await adminApi.delete(`/admin/plans/${p._id}`);
      setFeedback(`Plan "${p.name}" deleted.`);
      loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to delete plan.');
    }
  };

  const renderPlanTable = (rows: any[], title: string, emptyText: string) => (
    <div className="space-y-2">
      <h3 className="font-serif text-base font-bold text-[#151515]">
        {title} ({rows.length})
      </h3>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#E2E6E3] bg-[#F7F8F6] px-4 py-5 text-center text-xs text-[#5C6460]">
          {emptyText}
        </p>
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {rows.map((p) => {
              const st = getPlanStatus(p);
              return (
                <div key={p._id} className="space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[#151515]">{p.name}</p>
                      <p className="text-[11px] text-[#5C6460]">{CATEGORY_LABELS[p.category] || p.category}</p>
                    </div>
                    <span
                      className={`inline-block shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        st === 'published'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : st === 'draft'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-gray-200 bg-gray-100 text-gray-600'
                      }`}
                    >
                      {st}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5C6460]">
                    <span>Total: <strong className="text-[#152638]">{formatINR(p.totalPriceINR ?? p.priceMonthlyINR ?? 0)}</strong></span>
                    <span>Validity: <strong className="text-[#151515]">{Number(p.validityDays) === 0 ? 'Unlimited' : `${p.validityDays ?? 30}d`}</strong></span>
                    <span>Credits: <strong className="text-[#151515]">{p.credits?.jobCredits ?? 0}/{p.credits?.candidateViews ?? 0}/{p.credits?.hotJobCredits ?? 0}</strong></span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 border-t border-[#E2E6E3] pt-2">
                    <button type="button" onClick={() => openEdit(p)} className="rounded border border-[#1E354D] px-2.5 py-1 text-[#1E354D]">Edit</button>
                    <button type="button" onClick={() => toggleStatus(p)} className="rounded border border-[#E2E6E3] bg-white px-2.5 py-1">
                      {st === 'published' ? 'Deactivate' : 'Publish'}
                    </button>
                    <button type="button" onClick={() => handleDeletePlan(p)} className="rounded border border-red-200 bg-white px-2.5 py-1 text-red-600">Delete</button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                <tr>
                  <th className="whitespace-nowrap px-2 py-2.5 pr-3 font-semibold">Plan Name</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 font-semibold">Category</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-right font-semibold">Base Price</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-right font-semibold">GST</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-right font-semibold">Total Price</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-center font-semibold">Validity</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-center font-semibold">Credits (J / C / H)</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-right font-semibold">Purchases</th>
                  <th className="whitespace-nowrap py-2.5 pr-3 text-center font-semibold">Status</th>
                  <th className="whitespace-nowrap px-2 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const st = getPlanStatus(p);
                  return (
                    <tr key={p._id} className="border-b border-[#E2E6E3]/70 align-middle">
                      <td className="whitespace-nowrap px-2 py-3 pr-3 font-semibold text-[#151515]">{p.name}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-[#5C6460]">{CATEGORY_LABELS[p.category] || p.category}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">{formatINR(p.basePriceINR ?? p.priceMonthlyINR ?? 0)}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">
                        {p.gstApplicable
                          ? `${p.gstPercent ?? 0}% (${formatINR(p.gstAmountINR ?? 0)})`
                          : '—'}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right font-semibold tabular-nums text-[#152638]">
                        {formatINR(p.totalPriceINR ?? p.priceMonthlyINR ?? 0)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-center tabular-nums">{Number(p.validityDays) === 0 ? 'Unlimited' : `${p.validityDays ?? 30}d`}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-center tabular-nums">
                        {p.credits?.jobCredits ?? 0} / {p.credits?.candidateViews ?? 0} / {p.credits?.hotJobCredits ?? 0}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">{p.purchaseCount ?? 0}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-center">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                            st === 'published'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : st === 'draft'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-gray-200 bg-gray-100 text-gray-600'
                          }`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => openEdit(p)} className="rounded border border-[#1E354D] px-2 py-0.5 text-[#1E354D]">
                            Edit
                          </button>
                          <button type="button" onClick={() => toggleStatus(p)} className="rounded border border-[#E2E6E3] px-2 py-0.5">
                            {st === 'published' ? 'Deactivate' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePlan(p)}
                            className="rounded border border-red-200 px-2 py-0.5 text-red-600 hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-5 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:space-y-6 sm:p-5">
      {!isSubscriptionsOnly && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-xl font-bold text-[#151515] sm:text-2xl">
                Dynamic Pricing &amp; Subscription Management
              </h2>
              <p className="mt-1 text-xs text-[#5C6460]">
                Manage employer plans, GST, validity, credits, and subscriptions. Published plans sync live to the Employer Pricing Page.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreate}
              className="w-full shrink-0 rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#152638] sm:w-auto"
            >
              + Add New Plan
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <div className="min-w-0 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3 sm:p-3.5">
              <p className="text-[11px] leading-snug text-[#5C6460]">Total / Active / Inactive</p>
              <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">
                {overview?.totalPlans ?? 0} / <span className="text-[#152638]">{overview?.activePlans ?? 0}</span> / {overview?.inactivePlans ?? 0}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3 sm:p-3.5">
              <p className="text-[11px] leading-snug text-[#5C6460]">Total Plans Purchased</p>
              <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">{overview?.totalPurchases ?? 0}</p>
            </div>
            <div className="min-w-0 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3 sm:p-3.5">
              <p className="text-[11px] leading-snug text-[#5C6460]">Active / Expired Subs</p>
              <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">
                <span className="text-[#152638]">{overview?.activeSubscriptions ?? 0}</span> / {overview?.expiredSubscriptions ?? 0}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3 sm:p-3.5">
              <p className="text-[11px] leading-snug text-[#5C6460]">Subscription Revenue</p>
              <p className="mt-1 font-sans text-lg font-semibold tabular-nums text-[#152638] sm:text-xl">
                {formatINR(overview?.totalRevenueINR ?? 0)}
              </p>
            </div>
          </div>
        </>
      )}

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] p-3 text-xs text-[#152638]">{feedback}</div>}

      <div className="flex flex-col gap-3 border-b border-[#E2E6E3] pb-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {(['all', 'job_posting', 'candidate_access', 'hot_vacancy', 'combo', 'candidate'] as CategoryKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryTab(key)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold transition sm:px-3.5 sm:text-xs ${
                categoryTab === key
                  ? 'bg-[#1E354D] text-white'
                  : 'border border-[#E2E6E3] bg-white text-[#5C6460] hover:text-[#151515]'
              }`}
            >
              {CATEGORY_LABELS[key]}
            </button>
          ))}
        </div>
        <div className="flex w-full items-center gap-2 lg:w-auto lg:shrink-0">
          <input
            placeholder={isSubscriptionsOnly ? 'Search company, user, or plan...' : 'Search plans...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadAll()}
            className="min-w-0 flex-1 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#1E354D] focus:outline-none lg:w-52 lg:flex-none lg:py-1.5"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="shrink-0 rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-2 text-xs focus:border-[#1E354D] focus:outline-none lg:py-1.5"
          >
            <option value="all">All Status</option>
            {isSubscriptionsOnly ? (
              <>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </>
            ) : (
              <>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </>
            )}
          </select>
        </div>
      </div>

      {section !== 'subscriptions' && (
        <div className="space-y-6">
          {statusFilter === 'draft' ? (
            renderPlanTable(draftPlans, 'Draft Plans', 'No draft plans found.')
          ) : (
            <>
              {renderPlanTable(activeOrOtherPlans, 'Plans', 'No published or inactive plans match this filter.')}
              {statusFilter === 'all' &&
                draftPlans.length > 0 &&
                renderPlanTable(draftPlans, 'Draft Plans', 'No draft plans saved.')}
            </>
          )}
        </div>
      )}

      {section !== 'plans' && (
        <div className={isSubscriptionsOnly ? 'space-y-3' : 'space-y-3 pt-4'}>
          <h3 className="font-serif text-lg font-bold text-[#151515]">
            Employer Subscriptions ({filteredSubscriptions.length})
          </h3>
          {filteredSubscriptions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E2E6E3] bg-[#F7F8F6] px-4 py-6 text-center text-xs text-[#5C6460]">
              No subscriptions match your current filters.
            </p>
          ) : (
            <>
              <div className="space-y-2.5 md:hidden">
                {filteredSubscriptions.map((s) => {
                  const snap = s.planSnapshot || {};
                  const credits = s.credits || {};
                  const baseAmt = snap.basePriceINR ?? snap.totalPriceINR ?? 0;
                  const gstAmt = snap.gstAmountINR ?? 0;
                  const totalAmt = snap.totalPriceINR ?? baseAmt + gstAmt;
                  return (
                    <div key={s._id} className="space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[#151515]">{s.companyId?.name || s.userId?.fullName || '—'}</p>
                          <p className="text-[11px] text-[#5C6460]">{snap.name || s.planCode}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                            s.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : s.status === 'expired'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {s.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5C6460]">
                        <span>Total: <strong className="text-[#151515]">{formatINR(totalAmt)}</strong></span>
                        <span>Expires: <strong className="text-[#151515]">{s.endsAt ? new Date(s.endsAt).toLocaleDateString('en-IN') : '—'}</strong></span>
                        <span>Credits: <strong className="text-[#151515]">{credits.jobTotal ?? 0}/{credits.candidateViewTotal ?? 0}/{credits.hotJobTotal ?? 0}</strong></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSubDetail(s._id)}
                        className="w-full rounded-lg border border-[#1E354D] bg-white px-3 py-1.5 font-semibold text-[#1E354D]"
                      >
                        View / Manage
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[980px] text-left text-xs">
                  <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                    <tr>
                      <th className="px-2 py-2.5 pr-3 font-semibold">Company / User</th>
                      <th className="py-2.5 pr-3 font-semibold">Plan Name</th>
                      <th className="py-2.5 pr-3 font-semibold">Category</th>
                      <th className="py-2.5 pr-3 font-semibold">Amount Paid</th>
                      <th className="py-2.5 pr-3 font-semibold">GST</th>
                      <th className="py-2.5 pr-3 font-semibold">Total Amount</th>
                      <th className="py-2.5 pr-3 font-semibold">Purchase Date</th>
                      <th className="py-2.5 pr-3 font-semibold">Expiry Date</th>
                      <th className="py-2.5 pr-3 font-semibold">Credits (J/C/H)</th>
                      <th className="py-2.5 pr-3 font-semibold">Status</th>
                      <th className="px-2 py-2.5 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSubscriptions.map((s) => {
                      const snap = s.planSnapshot || {};
                      const credits = s.credits || {};
                      const baseAmt = snap.basePriceINR ?? snap.totalPriceINR ?? 0;
                      const gstAmt = snap.gstAmountINR ?? 0;
                      const totalAmt = snap.totalPriceINR ?? baseAmt + gstAmt;
                      return (
                        <tr key={s._id} className="border-b border-[#E2E6E3]/70">
                          <td className="px-2 py-2.5 pr-3 font-medium">{s.companyId?.name || s.userId?.fullName || '—'}</td>
                          <td className="py-2.5 pr-3">{snap.name || s.planCode}</td>
                          <td className="py-2.5 pr-3 capitalize">{(snap.category || s.category || '—').replace(/_/g, ' ')}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{formatINR(baseAmt)}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{formatINR(gstAmt)}</td>
                          <td className="py-2.5 pr-3 font-semibold tabular-nums">{formatINR(totalAmt)}</td>
                          <td className="py-2.5 pr-3">{s.startsAt || s.createdAt ? new Date(s.startsAt || s.createdAt).toLocaleDateString('en-IN') : '—'}</td>
                          <td className="py-2.5 pr-3">{s.endsAt ? new Date(s.endsAt).toLocaleDateString('en-IN') : '—'}</td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {(credits.jobTotal ?? 0)} / {(credits.candidateViewTotal ?? 0)} / {(credits.hotJobTotal ?? 0)}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                                s.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : s.status === 'expired'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {s.status}
                            </span>
                          </td>
                          <td className="px-2 py-2.5">
                            <button type="button" onClick={() => openSubDetail(s._id)} className="whitespace-nowrap rounded border border-[#1E354D] px-2.5 py-0.5 text-[#1E354D] hover:bg-[#F7F8F6]">
                              View / Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-serif text-xl font-bold">{editingId ? 'Edit Plan' : 'Add New Plan'}</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="plan-name" className="block text-xs font-medium text-[#5C6460]">
                  Plan Name
                </label>
                <input
                  id="plan-name"
                  placeholder="Plan Name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-category" className="block text-xs font-medium text-[#5C6460]">
                  Plan Category
                </label>
                <select
                  id="plan-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as any })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                >
                  <option value="job_posting">Job Posting Plans</option>
                  <option value="candidate_access">Candidate Access Plans</option>
                  <option value="hot_vacancy">Hot Job Plans</option>
                  <option value="combo">Combo Plans</option>
                  <option value="candidate">Candidate Plans</option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="plan-short-desc" className="block text-xs font-medium text-[#5C6460]">
                  Short Description
                </label>
                <input
                  id="plan-short-desc"
                  placeholder="Short Description"
                  value={form.shortDescription}
                  onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-base-price" className="block text-xs font-medium text-[#5C6460]">
                  Base Price (₹)
                </label>
                <input
                  id="plan-base-price"
                  type="number"
                  min={0}
                  placeholder="Base Price (₹)"
                  value={form.basePriceINR}
                  onChange={(e) => setForm({ ...form, basePriceINR: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-validity" className="block text-xs font-medium text-[#5C6460]">
                  Validity
                </label>
                <select
                  id="plan-validity"
                  value={form.validityDays}
                  onChange={(e) => setForm({ ...form, validityDays: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                >
                  {[0, 15, 30, 60, 90, 180, 365].map((d) => (
                    <option key={d} value={d}>{d === 0 ? 'Unlimited (No Expiry)' : `${d} Days`}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.gstApplicable}
                  onChange={(e) => setForm({ ...form, gstApplicable: e.target.checked })}
                />
                GST Applicable ({form.gstPercent}%)
              </label>
              <div className="space-y-1">
                <label htmlFor="plan-gst-percent" className="block text-xs font-medium text-[#5C6460]">
                  GST (%)
                </label>
                <input
                  id="plan-gst-percent"
                  type="number"
                  min={0}
                  max={100}
                  placeholder="GST %"
                  value={form.gstPercent}
                  onChange={(e) => setForm({ ...form, gstPercent: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] p-3 text-xs sm:col-span-2">
                Live Preview: Base {formatINR(form.basePriceINR)} + GST {formatINR(gstAmount)} ={' '}
                <strong className="text-[#152638]">{formatINR(totalAmount)}</strong>
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-job-credits" className="block text-xs font-medium text-[#5C6460]">
                  Job Credits
                </label>
                <input
                  id="plan-job-credits"
                  type="number"
                  min={0}
                  placeholder="Job Credits"
                  value={form.jobCredits}
                  onChange={(e) => setForm({ ...form, jobCredits: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-candidate-views" className="block text-xs font-medium text-[#5C6460]">
                  Candidate View Credits
                </label>
                <input
                  id="plan-candidate-views"
                  type="number"
                  min={0}
                  placeholder="Candidate View Credits"
                  value={form.candidateViews}
                  onChange={(e) => setForm({ ...form, candidateViews: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-hot-job-credits" className="block text-xs font-medium text-[#5C6460]">
                  Hot Job Credits
                </label>
                <input
                  id="plan-hot-job-credits"
                  type="number"
                  min={0}
                  placeholder="Hot Job Credits"
                  value={form.hotJobCredits}
                  onChange={(e) => setForm({ ...form, hotJobCredits: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-display-order" className="block text-xs font-medium text-[#5C6460]">
                  Display Order
                </label>
                <input
                  id="plan-display-order"
                  type="number"
                  min={0}
                  placeholder="Display Order"
                  value={form.displayOrder}
                  onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="plan-lead-credits" className="block text-xs font-medium text-[#5C6460]">
                  Lead Credits Allowed
                </label>
                <input
                  id="plan-lead-credits"
                  type="number"
                  min={0}
                  placeholder="Lead Credits Allowed"
                  value={form.leadCredits}
                  onChange={(e) => setForm({ ...form, leadCredits: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="plan-features" className="block text-xs font-medium text-[#5C6460]">
                  Plan Features (one per line)
                </label>
                <textarea
                  id="plan-features"
                  rows={4}
                  placeholder="Plan features (one per line)"
                  value={form.featuresText}
                  onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setModalOpen(false)} className="rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs">
                Cancel
              </button>
              <button onClick={() => savePlan('draft')} className="rounded-xl border border-[#1E354D] px-4 py-2 text-xs font-semibold text-[#1E354D]">
                Save as Draft
              </button>
              <button onClick={() => savePlan('published')} className="rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white">
                Publish Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedSub && (() => {
        const creditBars = [
          {
            label: 'Job Credits',
            used: Number(selectedSub.credits?.jobUsed ?? 0),
            total: Number(selectedSub.credits?.jobTotal ?? 0),
          },
          {
            label: 'Candidate Views',
            used: Number(selectedSub.credits?.candidateViewUsed ?? 0),
            total: Number(selectedSub.credits?.candidateViewTotal ?? 0),
          },
          {
            label: 'Hot Job Credits',
            used: Number(selectedSub.credits?.hotJobUsed ?? 0),
            total: Number(selectedSub.credits?.hotJobTotal ?? 0),
          },
        ];
        const paymentRef = selectedSub.razorpayPaymentId || selectedSub.paymentId || '';
        const orderRef = selectedSub.razorpayOrderId || '';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4"
            onClick={() => setSelectedSub(null)}
          >
            <div
              className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E6E3] px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-xl font-bold text-[#151515]">Subscription Details</h3>
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        selectedSub.status === 'active'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : selectedSub.status === 'expired' || selectedSub.status === 'cancelled'
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : 'border-gray-200 bg-gray-100 text-gray-600'
                      }`}
                    >
                      {selectedSub.status || 'active'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[#5C6460]">
                    {selectedSub.companyId?.name || selectedSub.userId?.fullName || '—'} • {selectedSub.planSnapshot?.name || selectedSub.planCode || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSub(null)}
                  aria-label="Close subscription details"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#5C6460] hover:bg-[#F7F8F6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
                {subError && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{subError}</div>}
                {subFeedback && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">{subFeedback}</div>}

                <div className="grid gap-3 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p><span className="font-semibold text-[#151515]">Company / User:</span> <span className="text-[#5C6460]">{selectedSub.companyId?.name || selectedSub.userId?.fullName || '—'}</span></p>
                    <p className="break-all"><span className="font-semibold text-[#151515]">Email:</span> <span className="text-[#5C6460]">{selectedSub.companyId?.email || selectedSub.userId?.email || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Phone:</span> <span className="text-[#5C6460]">{selectedSub.companyId?.contactPhone || selectedSub.userId?.phone || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Plan:</span> <span className="font-semibold text-[#151515]">{selectedSub.planSnapshot?.name || selectedSub.planName || selectedSub.planCode || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Category:</span> <span className="text-[#5C6460]">{CATEGORY_LABELS[selectedSub.planSnapshot?.category] || String(selectedSub.planSnapshot?.category || selectedSub.planCode || '—').replace(/_/g, ' ')}</span></p>
                    <p><span className="font-semibold text-[#151515]">Invoice No:</span> <span className="font-mono text-[#5C6460]">{selectedSub.invoiceNumber || '—'}</span></p>
                  </div>
                  <div className="space-y-1.5">
                    <p><span className="font-semibold text-[#151515]">Base Price:</span> <span className="text-[#5C6460]">{formatINR(selectedSub.planSnapshot?.basePriceINR ?? selectedSub.basePriceINR ?? selectedSub.planSnapshot?.totalPriceINR ?? selectedSub.amountINR ?? 0)}</span></p>
                    <p><span className="font-semibold text-[#151515]">GST:</span> <span className="text-[#5C6460]">{selectedSub.planSnapshot?.gstApplicable ? `${selectedSub.planSnapshot?.gstPercent ?? 18}% (${formatINR(selectedSub.planSnapshot?.gstAmountINR ?? 0)})` : 'N/A'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Total Paid:</span> <span className="font-semibold text-[#152638]">{formatINR(selectedSub.planSnapshot?.totalPriceINR ?? selectedSub.amountINR ?? 0)}</span></p>
                    <p><span className="font-semibold text-[#151515]">Payment Status:</span> <span className={`font-semibold capitalize ${(selectedSub.paymentStatus || '').toLowerCase() === 'paid' ? 'text-emerald-700' : 'text-amber-700'}`}>{selectedSub.paymentStatus || (selectedSub.razorpayPaymentId ? 'paid' : 'pending')}</span></p>
                    <p><span className="font-semibold text-[#151515]">Billing Cycle:</span> <span className="capitalize text-[#5C6460]">{selectedSub.billingCycle || 'monthly'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Start Date:</span> <span className="text-[#5C6460]">{selectedSub.startsAt ? new Date(selectedSub.startsAt).toLocaleDateString('en-IN') : '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Expiry Date:</span> <span className="text-[#5C6460]">{selectedSub.endsAt ? new Date(selectedSub.endsAt).toLocaleDateString('en-IN') : '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Validity:</span> <span className="text-[#5C6460]">{selectedSub.planSnapshot?.validityDays ?? selectedSub.validityDays ?? 30} days</span></p>
                  </div>
                </div>

                {Array.isArray(selectedSub.planSnapshot?.features) && selectedSub.planSnapshot.features.length > 0 && (
                  <div className="rounded-xl border border-[#E2E6E3] bg-white p-3.5">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Included Plan Features</p>
                    <ul className="grid gap-1 text-[11px] text-[#5C6460] sm:grid-cols-2">
                      {selectedSub.planSnapshot.features.map((feat: string) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(paymentRef || orderRef) && (
                  <div className="space-y-2 rounded-xl border border-[#E2E6E3] bg-white p-3.5">
                    {paymentRef && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] text-[#5C6460]">Payment ID</span>
                          <p className="truncate font-mono font-medium text-[#151515]">{String(paymentRef)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(String(paymentRef), 'pay')}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E6E3] px-2.5 py-1 text-[11px] font-medium hover:border-[#1E354D]"
                        >
                          {copiedId === 'pay' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          {copiedId === 'pay' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                    {orderRef && (
                      <div className="flex items-center justify-between gap-2 border-t border-[#E2E6E3] pt-2">
                        <div className="min-w-0">
                          <span className="text-[11px] text-[#5C6460]">Order ID</span>
                          <p className="truncate font-mono font-medium text-[#151515]">{String(orderRef)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(String(orderRef), 'ord')}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E6E3] px-2.5 py-1 text-[11px] font-medium hover:border-[#1E354D]"
                        >
                          {copiedId === 'ord' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          {copiedId === 'ord' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {creditBars.map((bar) => {
                    const pct = bar.total > 0 ? Math.min(100, Math.round((bar.used / bar.total) * 100)) : 0;
                    return (
                      <div key={bar.label} className="rounded-xl border border-[#E2E6E3] bg-white p-3">
                        <p className="text-[11px] text-[#5C6460]">{bar.label}</p>
                        <p className="mt-0.5 text-sm font-bold tabular-nums text-[#151515]">
                          {bar.used} / {bar.total}
                        </p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E6E3]">
                          <div className="h-full rounded-full bg-[#1E354D]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={submitCreditAdjust} className="space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-4">
                  <h4 className="font-bold text-[#151515]">Adjust Credits</h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select value={creditForm.creditType} onChange={(e) => setCreditForm({ ...creditForm, creditType: e.target.value as any })} className="rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-2 text-xs">
                      <option value="job">Job Credits</option>
                      <option value="candidate_view">Candidate Views</option>
                      <option value="hot_job">Hot Job Credits</option>
                    </select>
                    <select value={creditForm.adjustmentType} onChange={(e) => setCreditForm({ ...creditForm, adjustmentType: e.target.value as any })} className="rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-2 text-xs">
                      <option value="add">Add</option>
                      <option value="remove">Remove</option>
                    </select>
                    <input type="number" min={1} value={creditForm.quantity} onChange={(e) => setCreditForm({ ...creditForm, quantity: Number(e.target.value) })} className="rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-2 text-xs" />
                  </div>
                  <input required placeholder="Reason for credit adjustment" value={creditForm.reason} onChange={(e) => setCreditForm({ ...creditForm, reason: e.target.value })} className="w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs" />
                  <button type="submit" className="rounded-lg bg-[#1E354D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#152638]">Apply Adjustment</button>
                </form>

                <form onSubmit={submitExtendValidity} className="space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-4">
                  <h4 className="font-bold text-[#151515]">Extend Validity</h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input required type="date" value={extendForm.newEndsAt} onChange={(e) => setExtendForm({ ...extendForm, newEndsAt: e.target.value })} className="w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs" />
                    <input required placeholder="Reason for extending expiry" value={extendForm.reason} onChange={(e) => setExtendForm({ ...extendForm, reason: e.target.value })} className="w-full rounded-lg border border-[#E2E6E3] bg-white px-3 py-2 text-xs" />
                  </div>
                  <button type="submit" className="rounded-lg bg-[#1E354D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#152638]">Update Expiry</button>
                </form>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
