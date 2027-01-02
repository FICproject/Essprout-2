import React, { useEffect, useState } from 'react';
import { formatDateTimeIST, formatINR } from '@essprout/utils';
import { API_URL, adminApi } from '../lib/api';
import { DynamicPricingView } from './DynamicPricingView';

export function HrmsView() {
  const [branches, setBranches] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([
      adminApi.get('/hrms/branches'),
      adminApi.get('/hrms/employees'),
      adminApi.get('/hrms/leaves'),
      adminApi.get('/hrms/tasks'),
    ])
      .then(([b, e, l, t]) => {
        setBranches(b.data?.data ?? []);
        setEmployees(e.data?.data ?? []);
        setLeaves(l.data?.data ?? []);
        setTasks(t.data?.data ?? []);
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load HRMS data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const decideLeave = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await adminApi.patch(`/hrms/leaves/${id}/decision`, { status, reason: `${status} by Admin` });
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update leave.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold">HRMS Oversight</h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          Internal branches, employees, leave approvals, and operational tasks.
        </p>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {loading ? (
        <p className="text-sm text-[#5C6460]">Loading HRMS...</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
            <h2 className="font-serif text-lg font-bold">Branches ({branches.length}) &amp; Employees ({employees.length})</h2>
            <div className="mt-3 space-y-2 text-xs">
              {employees.slice(0, 10).map((e) => (
                <div key={e._id} className="flex justify-between border-b border-[#E2E6E3] pb-1.5">
                  <span>{e.userId?.fullName || e.employeeCode} — {e.designation}</span>
                  <span className="text-[#5C6460]">{e.branchId?.name || e.department}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
            <h2 className="font-serif text-lg font-bold">Leave Requests ({leaves.length}) &amp; Tasks ({tasks.length})</h2>
            <div className="mt-3 space-y-2 text-xs">
              {leaves.slice(0, 8).map((l) => (
                <div key={l._id} className="flex items-center justify-between border-b border-[#E2E6E3] pb-1.5">
                  <span>{l.userId?.fullName || 'Employee'} ({l.leaveType}, {l.daysCount}d) — {l.status}</span>
                  {l.status === 'pending' && (
                    <div className="space-x-1">
                      <button onClick={() => decideLeave(l._id, 'approved')} className="rounded border border-[#1E354D] px-2 py-0.5 text-[#1E354D]">
                        Approve
                      </button>
                      <button onClick={() => decideLeave(l._id, 'rejected')} className="rounded border border-red-300 px-2 py-0.5 text-red-700">
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function FinanceView({ section = 'plans' }: { section?: 'plans' | 'subscriptions' | 'career_services' } = {}) {
  const [summary, setSummary] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [refunds, setRefunds] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [svcForm, setSvcForm] = useState({ code: '', title: '', description: '', priceINR: 999 });
  const [editingSvcId, setEditingSvcId] = useState<string | null>(null);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState({
    code: '',
    name: '',
    audience: 'employer' as 'employer' | 'candidate',
    priceMonthlyINR: 999,
    priceYearlyINR: 9999,
    featuresText: '',
  });
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    Promise.allSettled([
      adminApi.get('/payments/finance/reconciliation'),
      adminApi.get('/admin/plans'),
      adminApi.get('/admin/payments'),
      adminApi.get('/payments/invoices'),
      adminApi.get('/payments/refunds'),
      adminApi.get('/payments/career-services/catalog?includeInactive=true'),
      adminApi.get('/payments/career-services/orders'),
    ]).then(([rec, p, pay, inv, ref, srv, ord]) => {
      if (rec.status === 'fulfilled') setSummary(rec.value.data?.data ?? null);
      if (p.status === 'fulfilled') setPlans(p.value.data?.data ?? []);
      if (pay.status === 'fulfilled') setPayments(pay.value.data?.data ?? []);
      if (inv.status === 'fulfilled') setInvoices(inv.value.data?.data ?? []);
      if (ref.status === 'fulfilled') setRefunds(ref.value.data?.data ?? []);
      if (srv.status === 'fulfilled') setServices(srv.value.data?.data ?? []);
      if (ord.status === 'fulfilled') setOrders(ord.value.data?.data ?? []);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const togglePlan = async (plan: any) => {
    await adminApi.patch(`/admin/plans/${plan._id}`, { isActive: !plan.isActive });
    load();
  };

  const deletePlan = async (plan: any) => {
    if (!window.confirm(`Delete plan "${plan.name}"?`)) return;
    setError('');
    try {
      await adminApi.delete(`/admin/plans/${plan._id}`);
      setFeedback(`Plan "${plan.name}" deleted.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not delete plan.');
    }
  };

  const startEditPlan = (plan: any) => {
    setEditingPlanId(plan._id);
    setPlanForm({
      code: plan.code || '',
      name: plan.name || '',
      audience: plan.audience || 'employer',
      priceMonthlyINR: Number(plan.priceMonthlyINR ?? 0),
      priceYearlyINR: Number(plan.priceYearlyINR ?? 0),
      featuresText: Array.isArray(plan.features) ? plan.features.join('\n') : '',
    });
  };

  const resetPlanForm = () => {
    setEditingPlanId(null);
    setPlanForm({
      code: '',
      name: '',
      audience: 'employer',
      priceMonthlyINR: 999,
      priceYearlyINR: 9999,
      featuresText: '',
    });
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const features = planForm.featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const payload = {
      code: planForm.code.trim(),
      name: planForm.name.trim(),
      audience: planForm.audience,
      priceMonthlyINR: Number(planForm.priceMonthlyINR),
      priceYearlyINR: Number(planForm.priceYearlyINR),
      features,
    };
    try {
      if (editingPlanId) {
        await adminApi.patch(`/admin/plans/${editingPlanId}`, payload);
        setFeedback(`Plan "${payload.name}" updated.`);
      } else {
        await adminApi.post('/admin/plans', payload);
        setFeedback(`Plan "${payload.name}" created.`);
      }
      resetPlanForm();
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not save subscription plan.');
    }
  };

  const saveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const payload = {
        ...svcForm,
        code: svcForm.code.trim(),
        title: svcForm.title.trim(),
        description: svcForm.description.trim(),
        priceINR: Number(svcForm.priceINR),
      };
      if (editingSvcId) {
        await adminApi.patch(`/payments/career-services/catalog/${editingSvcId}`, payload);
        setFeedback(`Service "${payload.title}" updated.`);
      } else {
        await adminApi.post('/payments/career-services/catalog', payload);
        setFeedback(`Service "${payload.title}" created.`);
      }
      setEditingSvcId(null);
      setSvcForm({ code: '', title: '', description: '', priceINR: 999 });
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not save career service.');
    }
  };

  const startEditService = (svc: any) => {
    setEditingSvcId(svc._id);
    setSvcForm({
      code: svc.code || svc.serviceType || '',
      title: svc.title || svc.name || '',
      description: svc.description || '',
      priceINR: Number(svc.priceINR ?? 999),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteService = async (svc: any) => {
    if (!svc._id) return;
    if (!window.confirm(`Delete career service "${svc.title || svc.name || svc.code}"?`)) return;
    setError('');
    setFeedback('');
    try {
      await adminApi.delete(`/payments/career-services/catalog/${svc._id}`);
      setFeedback(`Service "${svc.title || svc.name || svc.code}" deleted.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not delete career service.');
    }
  };

  const [activeTab, setActiveTab] = useState<'plans' | 'subscriptions' | 'career_services'>('plans');
  const toggleService = async (svc: any) => {
    if (!svc._id) return;
    await adminApi.patch(`/payments/career-services/catalog/${svc._id}`, { isActive: !svc.isActive });
    load();
  };

  const reconcileInvoice = async (inv: any) => {
    await adminApi.patch(`/payments/invoices/${inv._id}/status`, {
      status: 'Paid',
      paidINR: inv.totalINR,
      reconciliationStatus: 'reconciled',
      reason: 'Reconciled by Finance',
    });
    setFeedback(`Invoice ${inv.invoiceNumber} marked Paid & Reconciled.`);
    load();
  };

  const decideRefund = async (refundId: string, status: 'approved' | 'rejected') => {
    await adminApi.patch(`/payments/refunds/${refundId}/decision`, {
      status,
      decisionReason: `${status} by Finance`,
    });
    setFeedback(`Refund ${status}.`);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold">
          {section === 'subscriptions'
            ? 'Employer Subscriptions'
            : section === 'career_services'
            ? 'Career Services'
            : 'Finance & Plans'}
        </h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          {section === 'subscriptions'
            ? 'View and manage companies and users who have purchased subscription plans.'
            : section === 'career_services'
            ? 'Add, edit, and manage candidate career services and view service orders.'
            : 'Manage employer pricing plans, GST, validity, and commercial invoicing.'}
        </p>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] p-3 text-xs text-[#152638]">{feedback}</div>}

      {section !== 'subscriptions' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
          <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
            <p className="truncate text-[11px] text-[#5C6460] sm:text-xs">Employer Invoiced</p>
            <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">{formatINR(summary?.employerInvoicedINR ?? 0)}</p>
          </div>
          <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
            <p className="truncate text-[11px] text-[#5C6460] sm:text-xs">Collected</p>
            <p className="mt-1 font-sans text-lg font-semibold tabular-nums text-[#152638] sm:text-xl">{formatINR(summary?.employerCollectedINR ?? 0)}</p>
          </div>
          <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
            <p className="truncate text-[11px] text-[#5C6460] sm:text-xs">Outstanding</p>
            <p className="mt-1 font-sans text-lg font-semibold tabular-nums text-amber-700 sm:text-xl">{formatINR(summary?.employerOutstandingINR ?? 0)}</p>
          </div>
          <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
            <p className="truncate text-[11px] text-[#5C6460] sm:text-xs">Overdue Invoices</p>
            <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">{summary?.overdueInvoicesCount ?? 0}</p>
          </div>
          <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
            <p className="truncate text-[11px] text-[#5C6460] sm:text-xs">Career Service Rev</p>
            <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">{formatINR(summary?.candidateServicesRevenueINR ?? 0)}</p>
          </div>
          <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
            <p className="truncate text-[11px] text-[#5C6460] sm:text-xs">Refunds</p>
            <p className="mt-1 font-sans text-lg font-semibold tabular-nums sm:text-xl">{formatINR(summary?.refundedINR ?? 0)}</p>
          </div>
        </div>
      )}

      {section === 'plans' && <DynamicPricingView section="plans" />}

      {section === 'subscriptions' && <DynamicPricingView section="subscriptions" />}

      {section === 'career_services' && (() => {
        const normalizedOrders = orders.map((o: any, idx: number) => {
          const payment = o.paymentId && typeof o.paymentId === 'object' ? o.paymentId : null;
          const amount = Number(
            payment?.amountINR ?? o.priceINR ?? o.amountINR ?? o.totalAmountINR ?? 0
          );
          const rawPayStatus = String(
            payment?.status ||
              o.paymentStatus ||
              (o.status === 'pending_payment' ? 'pending' : o.status === 'refunded' ? 'refunded' : 'pending')
          ).toLowerCase();
          const payKey =
            rawPayStatus === 'paid'
              ? 'paid'
              : rawPayStatus === 'failed'
              ? 'failed'
              : rawPayStatus === 'refunded'
              ? 'refunded'
              : 'pending';
          const payLabel = payKey.charAt(0).toUpperCase() + payKey.slice(1);
          const orderStatusRaw =
            rawPayStatus === 'paid' && o.status === 'pending_payment'
              ? 'paid'
              : String(o.status || 'pending_payment');
          const orderStatusLabel = orderStatusRaw
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (ch) => ch.toUpperCase());
          return { o, idx, amount, payKey, payLabel, orderStatusRaw, orderStatusLabel };
        });

        const filteredOrders = normalizedOrders.filter(({ o, payKey, orderStatusRaw }) => {
          if (orderStatusFilter !== 'all' && orderStatusRaw !== orderStatusFilter) return false;
          if (paymentStatusFilter !== 'all' && payKey !== paymentStatusFilter) return false;
          const q = orderSearch.trim().toLowerCase();
          if (!q) return true;
          return [
            o.candidateId?.fullName,
            o.candidateId?.email,
            o.userId?.fullName,
            o.candidateName,
            o.serviceTitle,
            o.service?.title,
            o.serviceType,
          ]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q));
        });

        return (
          <div className="space-y-6">
            <form onSubmit={saveService} className="space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-bold text-[#151515]">
                  {editingSvcId ? 'Edit Career Service' : 'Add New Career Service'}
                </h2>
                {editingSvcId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSvcId(null);
                      setSvcForm({ code: '', title: '', description: '', priceINR: 999 });
                    }}
                    className="rounded-lg border border-[#E2E6E3] px-3 py-1 text-xs font-medium text-[#5C6460] hover:bg-[#F7F8F6]"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
                <div className="space-y-1">
                  <label htmlFor="svc-code" className="block text-xs font-medium text-[#5C6460]">Service Code</label>
                  <input id="svc-code" required placeholder="e.g. cv_plus" value={svcForm.code} onChange={(e) => setSvcForm({ ...svcForm, code: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
                </div>
                <div className="space-y-1">
                  <label htmlFor="svc-title" className="block text-xs font-medium text-[#5C6460]">Service Name</label>
                  <input id="svc-title" required placeholder="Service Title" value={svcForm.title} onChange={(e) => setSvcForm({ ...svcForm, title: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="svc-desc" className="block text-xs font-medium text-[#5C6460]">Description</label>
                  <input id="svc-desc" required placeholder="Description" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
                </div>
                <div className="space-y-1">
                  <label htmlFor="svc-price" className="block text-xs font-medium text-[#5C6460]">Price (₹)</label>
                  <input id="svc-price" required type="number" min={1} value={svcForm.priceINR} onChange={(e) => setSvcForm({ ...svcForm, priceINR: Number(e.target.value) })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
                </div>
                <button type="submit" className="w-full rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#152638]">
                  {editingSvcId ? 'Save Changes' : '+ Add Service'}
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <h2 className="font-serif text-lg font-bold">Career Services ({services.length})</h2>
              <div className="mt-3 space-y-2.5 md:hidden">
                {services.map((s: any, idx: number) => {
                  const price = Number(s.priceINR ?? 0);
                  const gst = Math.round(price * 0.18);
                  return (
                    <div key={s._id || idx} className="space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#151515]">{s.title || s.name || s.serviceType}</p>
                          <p className="font-mono text-[11px] text-[#5C6460]">{s.code || s.serviceType || '—'}</p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${s.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                          {s.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5C6460]">{s.description || '—'}</p>
                      <p className="font-semibold text-[#152638]">{formatINR(price)} + {formatINR(gst)} GST = {formatINR(price + gst)}</p>
                      {s._id && (
                        <div className="flex flex-wrap gap-1.5 border-t border-[#E2E6E3] pt-2">
                          <button type="button" onClick={() => startEditService(s)} className="rounded border border-[#1E354D] bg-white px-2.5 py-1 text-[#1E354D]">Edit</button>
                          <button type="button" onClick={() => toggleService(s)} className="rounded border border-[#E2E6E3] bg-white px-2.5 py-1">{s.isActive ? 'Deactivate' : 'Activate'}</button>
                          <button type="button" onClick={() => deleteService(s)} className="rounded border border-red-200 bg-white px-2.5 py-1 text-red-600">Delete</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                    <tr>
                      <th className="px-2 py-2.5 pr-3">Service Code</th>
                      <th className="py-2.5 pr-3">Service Name</th>
                      <th className="py-2.5 pr-3">Description</th>
                      <th className="py-2.5 pr-3">Service Price</th>
                      <th className="py-2.5 pr-3">GST (18%)</th>
                      <th className="py-2.5 pr-3">Total Price</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="px-2 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {services.map((s: any, idx: number) => {
                      const price = Number(s.priceINR ?? 0);
                      const gst = Math.round(price * 0.18);
                      return (
                        <tr key={s._id || idx} className="border-b border-[#E2E6E3]/70">
                          <td className="px-2 py-2.5 pr-3 font-mono text-[11px]">{s.code || s.serviceType || '—'}</td>
                          <td className="py-2.5 pr-3 font-medium">{s.title || s.name || s.serviceType}</td>
                          <td className="py-2.5 pr-3 text-[#5C6460]">{s.description || '—'}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{formatINR(price)}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{formatINR(gst)}</td>
                          <td className="py-2.5 pr-3 font-semibold tabular-nums">{formatINR(price + gst)}</td>
                          <td className="py-2.5 pr-3">
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${s.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                              {s.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-2 py-2.5">
                            {s._id && (
                              <div className="flex flex-wrap gap-1.5">
                                <button type="button" onClick={() => startEditService(s)} className="rounded border border-[#1E354D] px-2 py-0.5 text-[#1E354D] hover:bg-[#F7F8F6]">
                                  Edit
                                </button>
                                <button type="button" onClick={() => toggleService(s)} className="rounded border border-[#E2E6E3] px-2 py-0.5 hover:bg-[#F7F8F6]">
                                  {s.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                                <button type="button" onClick={() => deleteService(s)} className="rounded border border-red-200 px-2 py-0.5 text-red-600 hover:bg-red-50">
                                  Delete
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-lg font-bold">Career Service Orders ({filteredOrders.length})</h2>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search candidate or service..."
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-xs"
                >
                  <option value="all">All Order Statuses</option>
                  <option value="pending_payment">Pending Payment</option>
                  <option value="paid">Paid</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="refunded">Refunded</option>
                </select>
                <select
                  value={paymentStatusFilter}
                  onChange={(e) => setPaymentStatusFilter(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-xs"
                >
                  <option value="all">All Payment Statuses</option>
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>
              {filteredOrders.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#5C6460]">No matching career service orders found.</p>
              ) : (
                <>
                  <div className="space-y-2.5 md:hidden">
                    {filteredOrders.map(({ o, idx, amount, payLabel, orderStatusLabel }) => (
                      <div key={o._id || idx} className="space-y-1.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-[#151515]">{o.candidateId?.fullName || o.userId?.fullName || o.candidateName || '—'}</p>
                            <p className="text-[11px] text-[#5C6460]">{o.serviceTitle || o.service?.title || o.serviceType || '—'}</p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              payLabel === 'Paid'
                                ? 'bg-emerald-50 text-emerald-700'
                                : payLabel === 'Pending'
                                ? 'bg-amber-50 text-amber-700'
                                : payLabel === 'Failed'
                                ? 'bg-red-50 text-red-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {payLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5C6460]">
                          <span>Amount: <strong className="text-[#151515]">{formatINR(amount)}</strong></span>
                          <span>Order: <strong className="text-[#151515]">{orderStatusLabel}</strong></span>
                          <span>{o.createdAt ? new Date(o.createdAt).toLocaleDateString('en-IN') : '—'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[700px] text-left text-xs">
                      <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                        <tr>
                          <th className="px-2 py-2.5 pr-3">Candidate Name</th>
                          <th className="py-2.5 pr-3">Service Purchased</th>
                          <th className="py-2.5 pr-3">Amount Paid</th>
                          <th className="py-2.5 pr-3">Purchase Date</th>
                          <th className="py-2.5 pr-3">Order Status</th>
                          <th className="px-2 py-2.5">Payment Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredOrders.map(({ o, idx, amount, payLabel, orderStatusLabel }) => (
                          <tr key={o._id || idx} className="border-b border-[#E2E6E3]/70">
                            <td className="px-2 py-2.5 pr-3 font-medium">{o.candidateId?.fullName || o.userId?.fullName || o.candidateName || '—'}</td>
                            <td className="py-2.5 pr-3">{o.serviceTitle || o.service?.title || o.serviceType || '—'}</td>
                            <td className="py-2.5 pr-3 font-semibold tabular-nums">{formatINR(amount)}</td>
                            <td className="py-2.5 pr-3">{o.createdAt ? new Date(o.createdAt).toLocaleDateString('en-IN') : '—'}</td>
                            <td className="py-2.5 pr-3">{orderStatusLabel}</td>
                            <td className="px-2 py-2.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                  payLabel === 'Paid'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : payLabel === 'Pending'
                                    ? 'bg-amber-50 text-amber-700'
                                    : payLabel === 'Failed'
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {payLabel}
                              </span>
                            </td>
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
      })()}
    </div>
  );
}

export function NotificationsView() {
  const [audience, setAudience] = useState<'all' | 'candidates' | 'employers' | 'internal_hr'>('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [notifError, setNotifError] = useState('');

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotifError('');
    try {
      const { data } = await adminApi.post('/notifications/broadcast', { audience, title, message });
      setFeedback(data?.message || 'Broadcast sent.');
      setTitle('');
      setMessage('');
    } catch (err: any) {
      setNotifError(err?.response?.data?.message || 'Failed to send broadcast.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold">Notifications</h1>
        <p className="mt-1 text-sm text-[#5C6460]">Send broadcast platform notifications to candidates, employers, or internal HR.</p>
      </div>
      {notifError && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{notifError}</div>}
      {feedback && <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] p-3 text-xs text-[#152638]">{feedback}</div>}
      <form onSubmit={sendBroadcast} className="space-y-3 rounded-2xl border border-[#E2E6E3] bg-white p-5">
        <h2 className="font-serif text-lg font-bold">Send Broadcast Notification</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <select value={audience} onChange={(e) => setAudience(e.target.value as any)} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm">
            <option value="all">All Active Users</option>
            <option value="candidates">Candidates</option>
            <option value="employers">Employers</option>
            <option value="internal_hr">Internal HR</option>
          </select>
          <input required placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm sm:col-span-2" />
        </div>
        <textarea required rows={2} placeholder="Message..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        <button type="submit" className="rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white">Send Broadcast</button>
      </form>
    </div>
  );
}

export function ReportsView() {
  const modules = [
    'marketplace',
    'employer',
    'recruitment_funnel',
    'hr_performance',
    'client_service',
    'hrms',
    'finance',
    'career_services',
  ];
  const REPORT_MODULE_LABELS: Record<string, string> = {
    marketplace: 'Marketplace',
    employer: 'Employer',
    recruitment_funnel: 'Recruitment Funnel',
    hr_performance: 'HR Performance',
    client_service: 'Client Service',
    hrms: 'HRMS',
    finance: 'Finance',
    career_services: 'Career Services',
  };
  const ACRONYMS = new Set(['HR', 'HRMS', 'INR', 'GST', 'CTC', 'KYC', 'ID', 'API', 'SLA', 'TAT', 'ROI', 'CSV', 'PDF']);
  const [selected, setSelected] = useState('marketplace');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [location, setLocation] = useState('');
  const [report, setReport] = useState<{ definition?: string; metrics?: Record<string, any> } | null>(null);

  const load = () => {
    const params: Record<string, string> = {};
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (location) params.location = location;
    adminApi
      .get(`/reports/${selected}`, { params })
      .then((res) => setReport(res.data?.data ?? null))
      .catch(() => setReport(null));
  };

  useEffect(() => {
    load();
  }, [selected]);

  const metrics = report?.metrics ?? {};

  const formatMetricLabel = (key: string) =>
    key
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => {
        const upper = word.toUpperCase();
        if (ACRONYMS.has(upper)) return upper;
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold sm:text-3xl">Reports &amp; Analytics</h1>
        <p className="mt-1 text-sm text-[#5C6460]">Live aggregated metrics across all 8 platform reporting modules.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {modules.map((m) => (
          <button
            key={m}
            onClick={() => setSelected(m)}
            className={`whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold ${
              selected === m ? 'bg-[#1E354D] text-white' : 'border border-[#E2E6E3] bg-white'
            }`}
          >
            {REPORT_MODULE_LABELS[m] || formatMetricLabel(m)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <div className="space-y-1">
          <label htmlFor="report-start" className="block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
            From Date
          </label>
          <input id="report-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
        </div>
        <div className="space-y-1">
          <label htmlFor="report-end" className="block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
            To Date
          </label>
          <input id="report-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
        </div>
        <div className="space-y-1">
          <label htmlFor="report-location" className="block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">
            Location
          </label>
          <input id="report-location" placeholder="City or state..." value={location} onChange={(e) => setLocation(e.target.value)} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
        </div>
        <button type="button" onClick={load} className="w-full whitespace-nowrap rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white">Apply Filters</button>
      </div>
      <div className="w-full min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-lg font-bold sm:text-xl">
              {REPORT_MODULE_LABELS[selected] || formatMetricLabel(selected)} Report
            </h2>
            {report?.definition && <p className="mt-0.5 text-xs text-[#5C6460]">{report.definition}</p>}
          </div>
          <a
            href={`${API_URL}/reports/${selected}/export`}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 whitespace-nowrap rounded-xl border border-[#1E354D] px-3 py-1.5 text-xs font-semibold text-[#1E354D] hover:bg-[#1E354D]/5"
          >
            Export CSV
          </a>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {Object.entries(metrics).map(([k, v]) => (
            <div key={k} className="min-w-0 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/50 p-3 sm:p-4">
              <p className="break-words text-[11px] font-medium leading-snug text-[#5C6460] sm:text-xs">{formatMetricLabel(k)}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-[#151515] sm:text-2xl">{String(v)}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const CONFIG_CATEGORY_LABELS: Record<string, string> = {
  job_category: 'Job Category',
  industry: 'Industry',
  skill: 'Skill',
  leave_type: 'Leave Type',
  platform_setting: 'Platform Setting',
};

export function SettingsView() {
  const [configs, setConfigs] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [form, setForm] = useState({ category: 'job_category', key: '', label: '' });
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [configSearch, setConfigSearch] = useState('');

  const load = () => {
    Promise.allSettled([
      adminApi.get('/master-data/configs'),
      adminApi.get('/locations'),
      adminApi.get('/master-data/roles'),
    ]).then(([c, l, r]) => {
      if (c.status === 'fulfilled') {
        const d = c.value.data?.data;
        setConfigs(Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : []);
      }
      if (l.status === 'fulfilled') {
        const d = l.value.data?.data;
        setLocations(Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : []);
      }
      if (r.status === 'fulfilled') {
        const d = r.value.data?.data;
        setRoles(Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : []);
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

  const addConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await adminApi.post('/master-data/configs', form);
    setForm((prev) => ({ ...prev, key: '', label: '' }));
    load();
  };

  const filteredConfigs = configs.filter((c) => {
    if (filterCategory !== 'all' && c.category !== filterCategory) return false;
    const q = configSearch.trim().toLowerCase();
    if (!q) return true;
    return [c.label, c.key, c.category]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold sm:text-3xl">Settings &amp; Master Data</h1>
        <p className="mt-1 text-sm text-[#5C6460]">Manage job categories, skills, industries, locations, and role permissions.</p>
      </div>
      <form onSubmit={addConfig} className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <select
          aria-label="Config Category"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
        >
          <option value="job_category">Job Category</option>
          <option value="industry">Industry</option>
          <option value="skill">Skill</option>
          <option value="leave_type">Leave Type</option>
          <option value="platform_setting">Platform Setting</option>
        </select>
        <input required placeholder="Key (e.g. cloud_ops)" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        <input required placeholder="Label (e.g. Cloud Ops)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        <button type="submit" className="w-full whitespace-nowrap rounded-xl bg-[#1E354D] px-4 py-2 text-sm font-semibold text-white">+ Add Config</button>
      </form>
      <div className="w-full min-w-0 space-y-3 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-serif text-lg font-bold">
            Master Configs{' '}
            <span className="font-sans text-sm font-normal text-[#5C6460]">
              ({filteredConfigs.length} of {configs.length})
            </span>
          </h2>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={configSearch}
              onChange={(e) => setConfigSearch(e.target.value)}
              placeholder="Search key or label..."
              className="rounded-lg border border-[#E2E6E3] px-3 py-1.5 text-xs focus:border-[#1E354D] focus:outline-none sm:w-48"
            />
            <select
              aria-label="Filter configs by category"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs focus:border-[#1E354D] focus:outline-none"
            >
              <option value="all">All Categories</option>
              <option value="job_category">Job Category</option>
              <option value="industry">Industry</option>
              <option value="skill">Skill</option>
              <option value="leave_type">Leave Type</option>
              <option value="platform_setting">Platform Setting</option>
            </select>
          </div>
        </div>
        <div className="max-h-80 overflow-y-auto pr-4 text-xs [scrollbar-gutter:stable] sm:pr-6">
          {filteredConfigs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E2E6E3] bg-[#F7F8F6] px-4 py-6 text-center text-xs text-[#5C6460]">
              No configs match your current filter.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E6E3]">
              {filteredConfigs.map((c) => (
                <div
                  key={c._id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 pr-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-[#151515]">{c.label}</span>
                    <span className="ml-1.5 text-[#5C6460]">({CONFIG_CATEGORY_LABELS[c.category] || c.category})</span>
                    {c.createdAt && (
                      <span className="ml-2 text-[10px] text-[#5C6460]">
                        {new Date(c.createdAt).toLocaleDateString('en-IN')}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 rounded bg-[#F7F8F6] px-2 py-0.5 font-mono text-[11px] text-[#5C6460]">
                    {c.key}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AuditLogsView() {
  const [logs, setLogs] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const load = (override?: { q?: string; startDate?: string; endDate?: string; page?: number }) => {
    const nextQ = override?.q ?? q;
    const nextStart = override?.startDate ?? startDate;
    const nextEnd = override?.endDate ?? endDate;
    const nextPage = override?.page ?? page;
    const params: Record<string, string | number> = { q: nextQ.trim(), page: nextPage, limit: 25 };
    if (nextStart) params.startDate = nextStart;
    if (nextEnd) params.endDate = nextEnd;
    adminApi
      .get('/admin/audit-logs', { params })
      .then((res) => setLogs(res.data?.data ?? []))
      .catch(() => setLogs([]));
  };

  useEffect(() => {
    load();
  }, [page, startDate, endDate]);

  const handleReset = () => {
    setQ('');
    setStartDate('');
    setEndDate('');
    setPage(1);
    load({ q: '', startDate: '', endDate: '', page: 1 });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold">Audit Logs</h1>
        <p className="mt-1 text-sm text-[#5C6460]">Immutable security &amp; operational activity history.</p>
      </div>
      <div className="space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto] lg:items-end">
          <div className="space-y-1 sm:col-span-2 lg:col-span-1">
            <label htmlFor="audit-search" className="block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">Search</label>
            <input
              id="audit-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPage(1);
                  load({ page: 1 });
                }
              }}
              placeholder="Action, actor email, or target (e.g. User (id))..."
              className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="audit-start" className="block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">From Date</label>
            <input id="audit-start" type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
          </div>
          <div className="space-y-1">
            <label htmlFor="audit-end" className="block text-[11px] font-semibold uppercase tracking-wide text-[#5C6460]">To Date</label>
            <input id="audit-end" type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs" />
          </div>
          <button
            type="button"
            onClick={() => { setPage(1); load({ page: 1 }); }}
            className="rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#152638]"
          >
            Search
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-medium hover:border-[#1E354D]"
          >
            Reset
          </button>
        </div>

        <div className="space-y-2.5 md:hidden">
          {logs.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#5C6460]">No matching audit logs found.</p>
          ) : (
            logs.map((l) => (
              <div key={l._id} className="space-y-1 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs">
                <p className="break-all font-semibold text-[#151515]">{l.action}</p>
                <p className="text-[11px] text-[#5C6460]">Actor: <span className="font-medium text-[#151515]">{l.actorId?.email || 'System'}</span></p>
                <p className="break-all font-mono text-[11px] text-[#5C6460]">{l.targetType} ({l.targetId})</p>
                <p className="text-[10px] text-[#5C6460]">{formatDateTimeIST(l.createdAt)}</p>
              </div>
            ))
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E6E3] bg-[#F7F8F6] uppercase text-[#5C6460]">
                <th className="px-3 py-2.5 font-semibold">Action</th>
                <th className="px-3 py-2.5 font-semibold">Actor</th>
                <th className="px-3 py-2.5 font-semibold">Target</th>
                <th className="px-3 py-2.5 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-[#5C6460]">No matching audit logs found.</td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l._id} className="border-b border-[#E2E6E3] last:border-0">
                    <td className="px-3 py-2.5 font-semibold">{l.action}</td>
                    <td className="px-3 py-2.5">{l.actorId?.email || 'System'}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{l.targetType} ({l.targetId})</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#5C6460]">{formatDateTimeIST(l.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between text-xs text-[#5C6460]">
          <span>Page {page}</span>
          <div className="space-x-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded border border-[#E2E6E3] px-3 py-1 disabled:opacity-50">Prev</button>
            <button disabled={logs.length < 25} onClick={() => setPage((p) => p + 1)} className="rounded border border-[#E2E6E3] px-3 py-1 disabled:opacity-50">Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}
