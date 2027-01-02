import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, RefreshCw, Search, Share2, X } from 'lucide-react';
import { formatDateTimeIST, formatINR } from '@essprout/utils';
import { adminApi } from '../lib/api';

type UserTypeFilter = 'all' | 'candidate' | 'company_owner' | 'employer_hr';
type StatusFilter = 'all' | 'paid' | 'created' | 'failed' | 'refunded';

interface TransactionRecord {
  _id: string;
  invoiceNumber?: string;
  purpose: string;
  transactionType?: 'job_posting' | 'hot_job_upgrade' | 'subscription' | 'other' | string;
  jobId?: string;
  originalPaymentId?: string;
  originalJobAmountINR?: number;
  hotJobFullPriceINR?: number;
  upgradeAmountINR?: number;
  serviceType?: string;
  amountINR: number;
  currency?: string;
  status: 'created' | 'paid' | 'failed' | 'refunded' | string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  userType?: string;
  userTypeLabel?: string;
  planCode?: string | null;
  planName?: string | null;
  billingCycle?: string | null;
  validityDays?: number | null;
  subscriptionEndsAt?: string | null;
  buyerName?: string | null;
  buyerEmail?: string | null;
  buyerPhone?: string | null;
  companyName?: string | null;
  userId?: { fullName?: string; email?: string; phone?: string; role?: string } | string;
  companyId?: { name?: string } | string;
  purchasedAt?: string;
  paidAt?: string;
  failedAt?: string;
  failureCode?: string;
  failureReason?: string;
  cancelledByUser?: boolean;
  gatewayStatus?: string;
  lastSyncedAt?: string;
  createdAt?: string;
}

interface GatewayStatus {
  razorpayConfigured: boolean;
  webhookSecretConfigured: boolean;
  webhookPath: string;
  supportedEvents: string[];
}

const CANDIDATE_PURPOSES = new Set(['candidate_premium', 'career_service']);

function getUserType(tx: TransactionRecord): string {
  if (tx.userType) return tx.userType;
  if (tx.userId && typeof tx.userId === 'object' && tx.userId.role) return tx.userId.role;
  return CANDIDATE_PURPOSES.has(String(tx.purpose || '')) ? 'candidate' : 'company_owner';
}

function getUserTypeLabel(tx: TransactionRecord): string {
  if (tx.userTypeLabel) return tx.userTypeLabel;
  const role = getUserType(tx);
  if (role === 'candidate') return 'Candidate';
  if (role === 'company_owner') return 'Company Owner';
  if (role === 'employer_hr') return 'Employer HR';
  return role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getUserTypeBadgeClass(userType: string): string {
  if (userType === 'candidate') return 'bg-blue-50 text-blue-700 border border-blue-200/70';
  if (userType === 'employer_hr') return 'bg-purple-50 text-purple-700 border border-purple-200/70';
  return 'bg-[#FFF4DC] text-[#152638] border border-[#1E354D]/20';
}

function getStatusBadgeClass(status: string): string {
  if (status === 'paid') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (status === 'created') return 'bg-amber-50 text-amber-700 border border-amber-200';
  if (status === 'failed') return 'bg-red-50 text-red-700 border border-red-200';
  if (status === 'refunded') return 'bg-slate-100 text-slate-700 border border-slate-300';
  return 'bg-slate-50 text-slate-700 border border-slate-200';
}

function getStatusLabel(status: string): string {
  if (status === 'created') return 'Pending';
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown';
}

function getBuyerName(tx: TransactionRecord): string {
  if (tx.buyerName) return tx.buyerName;
  if (tx.userId && typeof tx.userId === 'object' && tx.userId.fullName) return tx.userId.fullName;
  return '—';
}

function getBuyerEmail(tx: TransactionRecord): string {
  if (tx.buyerEmail) return tx.buyerEmail;
  if (tx.userId && typeof tx.userId === 'object' && tx.userId.email) return tx.userId.email;
  return '';
}

function getBuyerPhone(tx: TransactionRecord): string {
  if (tx.buyerPhone) return tx.buyerPhone;
  if (tx.userId && typeof tx.userId === 'object' && tx.userId.phone) return tx.userId.phone;
  return '';
}

function getCompanyName(tx: TransactionRecord): string {
  if (tx.companyName) return tx.companyName;
  if (tx.companyId && typeof tx.companyId === 'object' && tx.companyId.name) return tx.companyId.name;
  return '';
}

function formatBillingCycle(cycle?: string | null): string {
  if (!cycle) return '';
  if (cycle === 'one_time') return 'One-time';
  return cycle.charAt(0).toUpperCase() + cycle.slice(1);
}

function getTransactionRefLabel(tx: TransactionRecord): string {
  if (tx.transactionType === 'hot_job_upgrade' || tx.purpose === 'hot_job') {
    return 'Hot Job Upgrade Reference';
  }
  if (tx.transactionType === 'job_posting') {
    return 'Job Posting Reference';
  }
  if (tx.purpose === 'career_service') {
    return 'Career Service Reference';
  }
  if (tx.purpose === 'candidate_premium') {
    return 'Candidate Premium Reference';
  }
  if (tx.purpose === 'company_subscription' || tx.transactionType === 'subscription') {
    return 'Subscription Reference';
  }
  return 'Transaction Reference';
}

function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function TransactionsView() {
  const [payments, setPayments] = useState<TransactionRecord[]>([]);
  const [userTypeFilter, setUserTypeFilter] = useState<UserTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatus | null>(null);
  const [syncingPending, setSyncingPending] = useState(false);
  const [syncingSingle, setSyncingSingle] = useState(false);
  const [manualStatus, setManualStatus] = useState<'paid' | 'failed' | 'created' | 'refunded'>('paid');
  const [manualReason, setManualReason] = useState('');
  const [manualPaymentId, setManualPaymentId] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    setShareState('idle');
    if (selectedTx) {
      setManualStatus(
        (['paid', 'failed', 'created', 'refunded'].includes(selectedTx.status)
          ? selectedTx.status
          : 'paid') as 'paid' | 'failed' | 'created' | 'refunded'
      );
      setManualReason('');
      setManualPaymentId(selectedTx.razorpayPaymentId || '');
    }
  }, [selectedTx?._id]);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const loadTransactions = useCallback(() => {
    setLoading(true);
    setError('');
    adminApi
      .get('/admin/payments')
      .then((res) => {
        const list: TransactionRecord[] = res.data?.data ?? [];
        setPayments(list);
        setSelectedTx((prev) => (prev ? list.find((item) => item._id === prev._id) ?? prev : null));
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load transactions.'))
      .finally(() => setLoading(false));
  }, []);

  const loadGatewayStatus = useCallback(() => {
    adminApi
      .get('/admin/payments/gateway-status')
      .then((res) => setGatewayStatus(res.data?.data ?? null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadTransactions();
    loadGatewayStatus();
  }, [loadTransactions, loadGatewayStatus]);

  const handleSyncPending = async () => {
    setSyncingPending(true);
    try {
      const { data } = await adminApi.post('/admin/payments/sync-pending');
      showNotice('success', data?.message || 'Pending payments synced with Razorpay.');
      loadTransactions();
    } catch (err: any) {
      showNotice('error', err?.response?.data?.message || 'Failed to sync pending payments.');
    } finally {
      setSyncingPending(false);
    }
  };

  const handleSyncSingle = async (txId: string) => {
    setSyncingSingle(true);
    try {
      const { data } = await adminApi.post(`/admin/payments/${txId}/sync`);
      showNotice('success', data?.message || 'Payment status synced with Razorpay.');
      loadTransactions();
    } catch (err: any) {
      showNotice('error', err?.response?.data?.message || 'Could not sync payment status.');
    } finally {
      setSyncingSingle(false);
    }
  };

  const handleManualStatusUpdate = async (txId: string) => {
    if (manualReason.trim().length < 3) {
      showNotice('error', 'Please enter a short reason (at least 3 characters).');
      return;
    }
    setUpdatingStatus(true);
    try {
      const { data } = await adminApi.patch(`/admin/payments/${txId}/status`, {
        status: manualStatus,
        reason: manualReason.trim(),
        razorpayPaymentId: manualPaymentId.trim() || undefined,
      });
      showNotice('success', data?.message || 'Payment status updated.');
      setManualReason('');
      loadTransactions();
    } catch (err: any) {
      showNotice('error', err?.response?.data?.message || 'Failed to update payment status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const counts = useMemo(() => {
    const candidate = payments.filter((p) => getUserType(p) === 'candidate');
    const companyOwner = payments.filter((p) => getUserType(p) === 'company_owner');
    const employerHr = payments.filter((p) => getUserType(p) === 'employer_hr');
    const employerAll = payments.filter((p) => getUserType(p) !== 'candidate');
    const paid = payments.filter((p) => p.status === 'paid');
    const pending = payments.filter((p) => p.status === 'created');
    const failed = payments.filter((p) => p.status === 'failed');
    const refunded = payments.filter((p) => p.status === 'refunded');
    const totalCollected = paid.reduce((sum, p) => sum + Number(p.amountINR ?? 0), 0);
    const totalRefunded = refunded.reduce((sum, p) => sum + Number(p.amountINR ?? 0), 0);

    return {
      total: payments.length,
      candidateCount: candidate.length,
      companyOwnerCount: companyOwner.length,
      employerHrCount: employerHr.length,
      employerAllCount: employerAll.length,
      paidCount: paid.length,
      pendingCount: pending.length,
      failedCount: failed.length,
      refundedCount: refunded.length,
      totalCollected,
      totalRefunded,
      netCollected: Math.max(0, totalCollected - totalRefunded),
      candidateCollected: candidate
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + Number(p.amountINR ?? 0), 0),
      employerCollected: employerAll
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + Number(p.amountINR ?? 0), 0),
    };
  }, [payments]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (userTypeFilter !== 'all' && getUserType(p) !== userTypeFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return [
        p.invoiceNumber,
        getBuyerName(p),
        getBuyerEmail(p),
        getCompanyName(p),
        getUserTypeLabel(p),
        p.planName,
        p.planCode,
        p.purpose,
        p.serviceType,
        p.razorpayOrderId,
        p.razorpayPaymentId,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [payments, userTypeFilter, statusFilter, search]);

  const handleExportCsv = () => {
    const headers = [
      'Invoice',
      'Name',
      'Email',
      'Phone',
      'Company',
      'Member Type',
      'Plan / Service',
      'Plan Code',
      'Billing Cycle',
      'Purpose',
      'Amount (INR)',
      'Status',
      'Razorpay Payment ID',
      'Razorpay Order ID',
      'Date & Time (IST)',
    ];
    const rows = visible.map((p) => [
      p.invoiceNumber || '',
      getBuyerName(p),
      getBuyerEmail(p),
      getBuyerPhone(p),
      getCompanyName(p),
      getUserTypeLabel(p),
      p.planName || String(p.purpose || '').replace(/_/g, ' '),
      p.planCode || '',
      formatBillingCycle(p.billingCycle),
      String(p.purpose || '').replace(/_/g, ' '),
      p.amountINR ?? 0,
      getStatusLabel(p.status),
      p.razorpayPaymentId || '',
      p.razorpayOrderId || '',
      p.purchasedAt || p.createdAt ? formatDateTimeIST(p.purchasedAt || p.createdAt!) : '',
    ]);
    const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join(
      '\n'
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `essprout-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const buildReceiptText = (tx: TransactionRecord) => {
    const paidTimestamp = tx.paidAt || (tx.status === 'paid' ? tx.purchasedAt : undefined) || tx.createdAt;
    const planLabel = tx.planName || String(tx.purpose || '').replace(/_/g, ' ');
    return [
      'ESSPROUT Payment Receipt',
      `Invoice: ${tx.invoiceNumber || '—'}`,
      `Name: ${getBuyerName(tx)}`,
      getBuyerEmail(tx) ? `Email: ${getBuyerEmail(tx)}` : null,
      getCompanyName(tx) ? `Company: ${getCompanyName(tx)}` : null,
      `Member Type: ${getUserTypeLabel(tx)}`,
      `Plan / Service: ${planLabel}`,
      `Amount Paid: ${formatINR(tx.amountINR ?? 0)}`,
      `Status: ${getStatusLabel(tx.status)}`,
      tx.razorpayPaymentId ? `Payment ID: ${tx.razorpayPaymentId}` : null,
      tx.razorpayOrderId ? `Order ID: ${tx.razorpayOrderId}` : null,
      paidTimestamp ? `Paid At (IST): ${formatDateTimeIST(paidTimestamp)}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleDownloadReceipt = (tx: TransactionRecord) => {
    const paidTimestamp = tx.paidAt || (tx.status === 'paid' ? tx.purchasedAt : undefined) || tx.createdAt;
    const planLabel = tx.planName || String(tx.purpose || '').replace(/_/g, ' ');
    const safeInvoice = (tx.invoiceNumber || tx._id || 'receipt').replace(/[^a-zA-Z0-9_-]/g, '_');
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Receipt ${escapeHtml(tx.invoiceNumber || safeInvoice)}</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #151515; background: #F7F8F6; margin: 0; padding: 32px 16px; }
    .card { max-width: 640px; margin: 0 auto; background: #fff; border: 1px solid #E2E6E3; border-radius: 16px; padding: 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #E2E6E3; padding-bottom: 16px; gap: 16px; }
    .brand { font-size: 20px; font-weight: 700; color: #1E354D; margin: 0; }
    .sub { font-size: 12px; color: #5C6460; margin: 4px 0 0; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #ECFDF5; color: #047857; border: 1px solid #A7F3D0; font-size: 11px; font-weight: 600; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; margin-top: 20px; font-size: 13px; }
    .label { color: #5C6460; font-size: 11px; margin-bottom: 2px; }
    .val { font-weight: 600; word-break: break-word; }
    .amount-box { margin-top: 24px; padding: 16px; border-radius: 12px; background: #F7F8F6; display: flex; justify-content: space-between; align-items: center; }
    .amount { font-size: 22px; font-weight: 700; color: #1E354D; }
    .footer { margin-top: 24px; font-size: 11px; color: #5C6460; text-align: center; }
    @media print { body { background: #fff; padding: 0; } .card { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <h1 class="brand">ESSPROUT Payment Receipt</h1>
        <p class="sub">Invoice: ${escapeHtml(tx.invoiceNumber || '—')}</p>
      </div>
      <span class="badge">${escapeHtml(getStatusLabel(tx.status))}</span>
    </div>
    <div class="grid">
      <div><div class="label">Name</div><div class="val">${escapeHtml(getBuyerName(tx))}</div></div>
      <div><div class="label">Member Type</div><div class="val">${escapeHtml(getUserTypeLabel(tx))}</div></div>
      <div><div class="label">Email</div><div class="val">${escapeHtml(getBuyerEmail(tx) || '—')}</div></div>
      <div><div class="label">Phone</div><div class="val">${escapeHtml(getBuyerPhone(tx) || '—')}</div></div>
      ${getCompanyName(tx) ? `<div><div class="label">Company</div><div class="val">${escapeHtml(getCompanyName(tx))}</div></div>` : ''}
      <div><div class="label">Plan / Service</div><div class="val">${escapeHtml(planLabel)}</div></div>
      <div><div class="label">Purpose</div><div class="val">${escapeHtml(String(tx.purpose || '').replace(/_/g, ' '))}</div></div>
      <div><div class="label">Billing Cycle</div><div class="val">${escapeHtml(formatBillingCycle(tx.billingCycle) || '—')}</div></div>
      <div><div class="label">${escapeHtml(getTransactionRefLabel(tx))}</div><div class="val">${escapeHtml(tx.razorpayOrderId || '—')}</div></div>
      <div><div class="label">Razorpay Payment ID</div><div class="val">${escapeHtml(tx.razorpayPaymentId || '—')}</div></div>
      <div><div class="label">Transaction Created (IST)</div><div class="val">${escapeHtml(tx.createdAt ? formatDateTimeIST(tx.createdAt) : '—')}</div></div>
      <div><div class="label">Paid / Completed (IST)</div><div class="val">${escapeHtml(paidTimestamp ? formatDateTimeIST(paidTimestamp) : '—')}</div></div>
    </div>
    <div class="amount-box">
      <span style="font-size:13px;font-weight:600;color:#5C6460;">Total Paid</span>
      <span class="amount">${escapeHtml(formatINR(tx.amountINR ?? 0))}</span>
    </div>
    <p class="footer">This is a computer-generated receipt from ESSPROUT.</p>
  </div>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `essprout-receipt-${safeInvoice}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleShareReceipt = async (tx: TransactionRecord) => {
    const text = buildReceiptText(tx);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `ESSPROUT Receipt ${tx.invoiceNumber || ''}`.trim(),
          text,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setShareState('copied');
        window.setTimeout(() => setShareState('idle'), 2500);
        return;
      }
      setShareState('error');
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          setShareState('copied');
          window.setTimeout(() => setShareState('idle'), 2500);
          return;
        }
      } catch {
        // fall through
      }
      setShareState('error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#151515]">Transactions</h1>
          <p className="mt-1 text-sm text-[#5C6460]">
            Track every plan purchase and service payment with member type, plan details, payment
            status, and IST date &amp; time.
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            onClick={handleSyncPending}
            disabled={syncingPending || loading}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1E354D]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#1E354D] hover:bg-[#F7F8F6] disabled:opacity-50 sm:col-span-1"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingPending ? 'animate-spin' : ''}`} />
            {syncingPending ? 'Syncing...' : 'Sync Pending'}
          </button>
          <button
            type="button"
            onClick={loadTransactions}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visible.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E354D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#152638] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border p-3 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {gatewayStatus && (!gatewayStatus.razorpayConfigured || !gatewayStatus.webhookSecretConfigured) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">Payment gateway setup note</p>
          <p className="mt-0.5 text-amber-800">
            {!gatewayStatus.razorpayConfigured
              ? 'Razorpay API keys are not yet set in the server environment, so live sync is unavailable. '
              : ''}
            {!gatewayStatus.webhookSecretConfigured
              ? `Set PAYMENT_WEBHOOK_SECRET and point Razorpay webhooks to ${gatewayStatus.webhookPath} (events: ${gatewayStatus.supportedEvents.join(', ')}) for automatic real-time updates.`
              : ''}
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
          <p className="text-[11px] text-[#5C6460] sm:text-xs">Total Transactions</p>
          <p className="mt-1 font-sans text-lg font-semibold lining-nums tabular-nums sm:text-xl">{counts.total}</p>
          <p className="mt-1 text-[10px] leading-snug text-[#5C6460] sm:text-[11px]">
            {counts.paidCount} paid • {counts.pendingCount} pending
            {counts.failedCount > 0 ? ` • ${counts.failedCount} failed` : ''}
          </p>
        </div>
        <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
          <p className="text-[11px] text-[#5C6460] sm:text-xs">Total Collected</p>
          <p className="mt-1 font-sans text-lg font-semibold lining-nums tabular-nums text-[#1E354D] sm:text-xl">
            {formatINR(counts.totalCollected)}
          </p>
          <p className="mt-1 text-[10px] leading-snug text-[#5C6460] sm:text-[11px]">All plan &amp; service payments</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
          <p className="text-[11px] text-[#5C6460] sm:text-xs">Refunded ({counts.refundedCount})</p>
          <p className="mt-1 font-sans text-lg font-semibold lining-nums tabular-nums text-red-700 sm:text-xl">
            {formatINR(counts.totalRefunded)}
          </p>
          <p className="mt-1 text-[10px] leading-snug text-[#5C6460] sm:text-[11px]">Processed refunds</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
          <p className="text-[11px] text-[#5C6460] sm:text-xs">Net Collected</p>
          <p className="mt-1 font-sans text-lg font-semibold lining-nums tabular-nums text-emerald-700 sm:text-xl">
            {formatINR(counts.netCollected)}
          </p>
          <p className="mt-1 text-[10px] leading-snug text-[#5C6460] sm:text-[11px]">Collected minus refunded</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
          <p className="text-[11px] text-[#5C6460] sm:text-xs">Candidate ({counts.candidateCount})</p>
          <p className="mt-1 font-sans text-lg font-semibold lining-nums tabular-nums sm:text-xl">
            {formatINR(counts.candidateCollected)}
          </p>
          <p className="mt-1 text-[10px] leading-snug text-[#5C6460] sm:text-[11px]">Premium &amp; career services</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-[#E2E6E3] bg-white p-3.5 sm:p-4">
          <p className="text-[11px] text-[#5C6460] sm:text-xs">
            Employer ({counts.employerAllCount})
          </p>
          <p className="mt-1 font-sans text-lg font-semibold lining-nums tabular-nums sm:text-xl">
            {formatINR(counts.employerCollected)}
          </p>
          <p className="mt-1 text-[10px] leading-snug text-[#5C6460] sm:text-[11px]">
            Owners ({counts.companyOwnerCount}) &amp; HR ({counts.employerHrCount})
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 border-b border-[#E2E6E3] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            {(
              [
                ['all', `All (${counts.total})`],
                ['candidate', `Candidate (${counts.candidateCount})`],
                ['company_owner', `Company Owner (${counts.companyOwnerCount})`],
                ['employer_hr', `Employer HR (${counts.employerHrCount})`],
              ] as Array<[UserTypeFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setUserTypeFilter(key)}
                className={`flex h-9 items-center justify-center whitespace-nowrap rounded-full px-3 text-[11px] font-semibold transition sm:h-auto sm:px-3.5 sm:py-1.5 sm:text-xs ${
                  userTypeFilter === key
                    ? 'bg-[#1E354D] text-white'
                    : 'border border-[#E2E6E3] bg-white text-[#5C6460] hover:text-[#151515]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-row sm:items-center">
            <div className="relative min-w-0 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C6460]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, plan, invoice, ID..."
                className="h-9 w-full rounded-xl border border-[#E2E6E3] bg-white pl-8 pr-3 text-xs focus:border-[#1E354D] focus:outline-none sm:h-8"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-9 w-full rounded-xl border border-[#E2E6E3] bg-white px-3 text-xs font-medium text-[#151515] focus:border-[#1E354D] focus:outline-none sm:h-8 sm:w-auto"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="created">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="mt-6 text-center text-xs text-[#5C6460]">Loading transactions...</p>
        ) : visible.length === 0 ? (
          <p className="mt-6 text-center text-xs text-[#5C6460]">
            No matching transactions found.
          </p>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="mt-4 space-y-3 md:hidden">
              {visible.map((p) => {
                const userType = getUserType(p);
                const company = getCompanyName(p);
                const timestamp = p.purchasedAt || p.paidAt || p.createdAt;
                return (
                  <button
                    key={p._id}
                    type="button"
                    onClick={() => setSelectedTx(p)}
                    className="w-full space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-left text-xs transition hover:border-[#1E354D]/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#151515]">{getBuyerName(p)}</p>
                        <p className="break-all text-[11px] text-[#5C6460]">
                          {getBuyerEmail(p) || '—'}
                        </p>
                        {company && (
                          <p className="truncate text-[11px] font-medium text-[#152638]">{company}</p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${getUserTypeBadgeClass(
                          userType
                        )}`}
                      >
                        {getUserTypeLabel(p)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E2E6E3] pt-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[#151515]">
                          {p.planName || String(p.purpose || '').replace(/_/g, ' ')}
                        </p>
                        <p className="truncate font-mono text-[10px] text-[#5C6460]">
                          {p.invoiceNumber || '—'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold tabular-nums text-[#151515]">
                          {formatINR(p.amountINR ?? 0)}
                        </p>
                        <span
                          className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                            p.status
                          )}`}
                        >
                          {getStatusLabel(p.status)}
                        </span>
                      </div>
                    </div>
                    <p className="text-[10px] text-[#5C6460]">
                      {timestamp ? formatDateTimeIST(timestamp) : '—'}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-[#E2E6E3] text-[#5C6460]">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Invoice</th>
                  <th className="py-2.5 pr-3 font-semibold">User</th>
                  <th className="py-2.5 pr-3 font-semibold">Member Type</th>
                  <th className="py-2.5 pr-3 font-semibold">Plan Purchased</th>
                  <th className="py-2.5 pr-3 font-semibold">Amount</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 pr-3 font-semibold">Payment / Reference ID</th>
                  <th className="py-2.5 font-semibold">Date &amp; Time (IST)</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const userType = getUserType(p);
                  const company = getCompanyName(p);
                  const cycle = formatBillingCycle(p.billingCycle);
                  const timestamp = p.purchasedAt || p.paidAt || p.createdAt;
                  return (
                    <tr
                      key={p._id}
                      onClick={() => setSelectedTx(p)}
                      className="cursor-pointer border-b border-[#E2E6E3]/70 transition hover:bg-[#F7F8F6]"
                    >
                      <td className="py-3 pr-3 font-mono text-[11px] font-medium text-[#151515]">
                        {p.invoiceNumber || '—'}
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#151515]">{getBuyerName(p)}</p>
                        <p className="text-[11px] text-[#5C6460]">
                          {getBuyerEmail(p) || '—'}
                        </p>
                        {company && (
                          <p className="text-[11px] font-medium text-[#152638]">{company}</p>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${getUserTypeBadgeClass(
                            userType
                          )}`}
                        >
                          {getUserTypeLabel(p)}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#151515]">
                          {p.planName || String(p.purpose || '').replace(/_/g, ' ')}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#5C6460]">
                          <span className="capitalize">
                            {String(p.purpose || '').replace(/_/g, ' ')}
                          </span>
                          {cycle && (
                            <span className="rounded bg-[#F1F3F2] px-1.5 py-0.5 text-[10px] font-medium text-[#151515]">
                              {cycle}
                            </span>
                          )}
                          {p.validityDays && (
                            <span className="text-[10px] text-[#5C6460]">
                              • {p.validityDays}d
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-semibold text-[#151515]">
                        {formatINR(p.amountINR ?? 0)}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                            p.status
                          )}`}
                        >
                          {getStatusLabel(p.status)}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-[11px] text-[#5C6460]">
                        {p.razorpayPaymentId && (
                          <div className="text-[#151515]">{p.razorpayPaymentId}</div>
                        )}
                        <div className="text-[10px] text-[#5C6460]">
                          {p.razorpayOrderId || '—'}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-3 text-[#5C6460]">
                        {timestamp ? formatDateTimeIST(timestamp) : '—'}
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

      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E6E3] pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1E354D]">
                  Transaction Details
                </p>
                <h2 className="mt-0.5 font-serif text-xl font-bold text-[#151515]">
                  {selectedTx.invoiceNumber || 'Invoice'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="rounded-lg p-1 text-[#5C6460] hover:bg-[#F7F8F6] hover:text-[#151515]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-[#5C6460]">Name</dt>
                <dd className="mt-0.5 font-semibold text-[#151515]">{getBuyerName(selectedTx)}</dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Member Type</dt>
                <dd className="mt-0.5">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${getUserTypeBadgeClass(
                      getUserType(selectedTx)
                    )}`}
                  >
                    {getUserTypeLabel(selectedTx)}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Email</dt>
                <dd className="mt-0.5 font-medium text-[#151515]">
                  {getBuyerEmail(selectedTx) || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Phone</dt>
                <dd className="mt-0.5 font-medium text-[#151515]">
                  {getBuyerPhone(selectedTx) || '—'}
                </dd>
              </div>
              {getCompanyName(selectedTx) && (
                <div className="col-span-2">
                  <dt className="text-[#5C6460]">Company</dt>
                  <dd className="mt-0.5 font-semibold text-[#152638]">
                    {getCompanyName(selectedTx)}
                  </dd>
                </div>
              )}
              <div className="col-span-2 border-t border-[#E2E6E3] pt-3">
                <dt className="text-[#5C6460]">Plan / Service Purchased</dt>
                <dd className="mt-0.5 font-semibold text-[#151515]">
                  {selectedTx.planName || String(selectedTx.purpose || '').replace(/_/g, ' ')}
                  {selectedTx.planCode ? (
                    <span className="ml-2 font-mono text-[11px] font-normal text-[#5C6460]">
                      ({selectedTx.planCode})
                    </span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Purpose</dt>
                <dd className="mt-0.5 capitalize font-medium text-[#151515]">
                  {String(selectedTx.purpose || '').replace(/_/g, ' ')}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Billing Cycle / Validity</dt>
                <dd className="mt-0.5 font-medium text-[#151515]">
                  {[
                    formatBillingCycle(selectedTx.billingCycle),
                    selectedTx.validityDays ? `${selectedTx.validityDays} Days` : '',
                  ]
                    .filter(Boolean)
                    .join(' • ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Amount</dt>
                <dd className="mt-0.5 text-sm font-bold text-[#1E354D]">
                  {formatINR(selectedTx.amountINR ?? 0)}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Status</dt>
                <dd className="mt-0.5">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                      selectedTx.status
                    )}`}
                  >
                    {getStatusLabel(selectedTx.status)}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">{getTransactionRefLabel(selectedTx)}</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-[#151515]">
                  {selectedTx.razorpayOrderId || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Razorpay Payment ID</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-[#151515]">
                  {selectedTx.razorpayPaymentId || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Transaction Created (IST)</dt>
                <dd className="mt-0.5 font-medium text-[#151515]">
                  {selectedTx.createdAt ? formatDateTimeIST(selectedTx.createdAt) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5C6460]">Paid / Completed (IST)</dt>
                <dd className="mt-0.5 font-medium text-[#151515]">
                  {selectedTx.paidAt
                    ? formatDateTimeIST(selectedTx.paidAt)
                    : selectedTx.status === 'paid' && selectedTx.purchasedAt
                    ? formatDateTimeIST(selectedTx.purchasedAt)
                    : '—'}
                </dd>
              </div>
              {selectedTx.subscriptionEndsAt && (
                <div className="col-span-2">
                  <dt className="text-[#5C6460]">Subscription Expires (IST)</dt>
                  <dd className="mt-0.5 font-medium text-[#151515]">
                    {formatDateTimeIST(selectedTx.subscriptionEndsAt)}
                  </dd>
                </div>
              )}
              {(selectedTx.status === 'failed' || selectedTx.failureReason) && (
                <div className="col-span-2 rounded-xl border border-red-200 bg-red-50 p-3">
                  <dt className="font-semibold text-red-800">
                    {selectedTx.cancelledByUser ? 'Cancelled at Checkout' : 'Failure Details'}
                  </dt>
                  <dd className="mt-0.5 text-red-700">
                    {selectedTx.failureReason || 'Payment failed at gateway.'}
                    {selectedTx.failureCode ? (
                      <span className="ml-2 font-mono text-[10px] text-red-600">
                        ({selectedTx.failureCode})
                      </span>
                    ) : null}
                  </dd>
                  {selectedTx.failedAt && (
                    <p className="mt-1 text-[10px] text-red-600">
                      Failed at: {formatDateTimeIST(selectedTx.failedAt)}
                    </p>
                  )}
                </div>
              )}
              {(selectedTx.gatewayStatus || selectedTx.lastSyncedAt) && (
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6E3] pt-2 text-[11px] text-[#5C6460]">
                  <span>
                    Gateway Status:{' '}
                    <span className="font-mono font-medium text-[#151515]">
                      {selectedTx.gatewayStatus || '—'}
                    </span>
                  </span>
                  {selectedTx.lastSyncedAt && (
                    <span>Last synced: {formatDateTimeIST(selectedTx.lastSyncedAt)}</span>
                  )}
                </div>
              )}
            </dl>

            <div className="mt-4 space-y-2.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-[#151515]">
                  Verify &amp; Reconcile Status
                </p>
                {selectedTx.razorpayOrderId?.startsWith('order_') && (
                  <button
                    type="button"
                    onClick={() => handleSyncSingle(selectedTx._id)}
                    disabled={syncingSingle}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1E354D]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E354D] hover:bg-white/80 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingSingle ? 'animate-spin' : ''}`} />
                    {syncingSingle ? 'Syncing...' : 'Sync with Razorpay'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={manualStatus}
                  onChange={(e) =>
                    setManualStatus(e.target.value as 'paid' | 'failed' | 'created' | 'refunded')
                  }
                  className="h-8 rounded-lg border border-[#E2E6E3] bg-white px-2 text-xs text-[#151515]"
                >
                  <option value="paid">Paid</option>
                  <option value="failed">Failed</option>
                  <option value="created">Pending</option>
                  <option value="refunded">Refunded</option>
                </select>
                <input
                  type="text"
                  value={manualPaymentId}
                  onChange={(e) => setManualPaymentId(e.target.value)}
                  placeholder="Payment ID (optional)"
                  className="h-8 rounded-lg border border-[#E2E6E3] bg-white px-2.5 text-xs text-[#151515] sm:col-span-2"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="Reason for manual status update..."
                  className="h-8 flex-1 rounded-lg border border-[#E2E6E3] bg-white px-2.5 text-xs text-[#151515]"
                />
                <button
                  type="button"
                  onClick={() => handleManualStatusUpdate(selectedTx._id)}
                  disabled={updatingStatus || manualReason.trim().length < 3}
                  className="h-8 shrink-0 rounded-lg bg-[#1E354D] px-3 text-xs font-semibold text-white hover:bg-[#152638] disabled:opacity-50"
                >
                  {updatingStatus ? 'Saving...' : 'Update'}
                </button>
              </div>
            </div>

            {selectedTx.status === 'paid' && (
              <div className="mt-5 flex flex-col gap-2 border-t border-[#E2E6E3] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[11px] text-[#5C6460]">
                  {shareState === 'copied'
                    ? 'Receipt details copied to clipboard.'
                    : shareState === 'error'
                    ? 'Could not share receipt details on this browser.'
                    : 'Share or save a copy of this paid receipt.'}
                </span>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <button
                    type="button"
                    onClick={() => handleShareReceipt(selectedTx)}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#E2E6E3] bg-white px-3 text-xs font-semibold text-[#151515] hover:bg-[#F7F8F6]"
                  >
                    {shareState === 'copied' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5" />
                    )}
                    {shareState === 'copied' ? 'Copied' : 'Share'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadReceipt(selectedTx)}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#1E354D] px-3 text-xs font-semibold text-white hover:bg-[#152638]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Receipt
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
