import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Calendar, Clock, X, ShieldCheck } from 'lucide-react';
import { formatDate, formatDateTimeIST, formatINR } from '@essprout/utils';
import { candidateApi, getStoredUser } from '../lib/api';
import SiteHeader from '../components/SiteHeader';
import { openRazorpayCheckout } from '../lib/razorpay';

interface CatalogItem {
  code?: string;
  type?: string;
  title: string;
  priceINR: number;
  description: string;
  inclusions?: string[];
  deliveryDays?: number;
}

interface ServiceOrderItem {
  _id: string;
  serviceType: string;
  priceINR: number;
  status: string;
  receiptNumber?: string;
  paymentId?: string;
  scheduledAt?: string;
  meetingLink?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface ActiveSubscriptionInfo {
  planCode?: string;
  planName?: string;
  status?: string;
  amountINR?: number;
  billingCycle?: string;
  startsAt?: string;
  endsAt?: string;
  invoiceNumber?: string;
  razorpayPaymentId?: string;
}

interface StatusBanner {
  text: string;
  tone: 'success' | 'error';
}

function normalizeServiceKey(val?: string) {
  return (val || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function formatFallbackTitle(val: string) {
  return val
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function SubscriptionsPage() {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [orders, setOrders] = useState<ServiceOrderItem[]>([]);
  const [isPremiumActive, setIsPremiumActive] = useState(false);
  const [activeSub, setActiveSub] = useState<ActiveSubscriptionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [premiumPlan, setPremiumPlan] = useState<{
    _id?: string;
    code?: string;
    name?: string;
    basePriceINR?: number;
    gstApplicable?: boolean;
    gstPercent?: number;
    gstAmountINR?: number;
    totalPriceINR?: number;
    validityDays?: number;
    features?: string[];
  } | null>(null);
  const user = getStoredUser();

  const premBase = Number(premiumPlan?.basePriceINR ?? 299);
  const premGstApplicable = premiumPlan ? Boolean(premiumPlan.gstApplicable) : true;
  const premGstPct = Number(premiumPlan?.gstPercent ?? 18);
  const premGst = premGstApplicable
    ? Number(premiumPlan?.gstAmountINR ?? Math.round((premBase * premGstPct) / 100))
    : 0;
  const premTotal = Number(premiumPlan?.totalPriceINR ?? premBase + premGst);
  const premDays = Number(premiumPlan?.validityDays ?? 60);
  const premName = premiumPlan?.name || 'Premium Registration';
  const premFeatures =
    Array.isArray(premiumPlan?.features) && premiumPlan.features.length > 0
      ? premiumPlan.features
      : [
          'Professional Resume Writing',
          'Premium Resume Display',
          'Priority Applicant',
          'Recruiter Connection',
          'Mock Interview',
          'Confirmed Job Interview (Freshers/Entry Level - Minimum 2 Interviews in 60 Days; 1+ Years Experienced - Minimum 1 Interview in 60 Days)',
        ];

  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(null), 2500);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  async function refreshAccountBilling() {
    if (!user) return;
    const [meRes, profileRes] = await Promise.all([
      candidateApi.get('/payments/me').catch(() => null),
      candidateApi.get('/candidates/me').catch(() => null),
    ]);
    const meData = meRes?.data?.data;
    setOrders(meData?.serviceOrders ?? []);
    const pData = profileRes?.data?.data;
    const serverSub: ActiveSubscriptionInfo | null = pData?.activeSubscription || null;
    const listSubs: Array<ActiveSubscriptionInfo & { startsAt?: string; endsAt?: string; planSnapshot?: { name?: string; totalPriceINR?: number } }> =
      meData?.subscriptions ?? [];
    const activeFromList = listSubs.find((s) => s.status === 'active');
    const resolvedSub =
      serverSub ||
      (activeFromList
        ? {
            planCode: activeFromList.planCode,
            planName: activeFromList.planSnapshot?.name || 'Candidate Premium',
            status: activeFromList.status,
            amountINR: activeFromList.planSnapshot?.totalPriceINR ?? 299,
            billingCycle: activeFromList.billingCycle || 'monthly',
            startsAt: activeFromList.startsAt,
            endsAt: activeFromList.endsAt,
            invoiceNumber: activeFromList.invoiceNumber,
            razorpayPaymentId: activeFromList.razorpayPaymentId,
          }
        : null);
    setActiveSub(resolvedSub);
    setIsPremiumActive(Boolean(pData?.isPremium || resolvedSub));
  }

  useEffect(() => {
    Promise.all([
      candidateApi.get('/payments/career-services/catalog'),
      candidateApi.get('/payments/plans?audience=candidate').catch(() => null),
      user ? candidateApi.get('/payments/me').catch(() => null) : Promise.resolve(null),
      user ? candidateApi.get('/candidates/me').catch(() => null) : Promise.resolve(null),
    ])
      .then(([catRes, plansRes, meRes, profileRes]) => {
        setCatalog(catRes.data?.data ?? []);
        const candPlans = Array.isArray(plansRes?.data?.data) ? plansRes.data.data : [];
        const matchedPrem =
          candPlans.find((p: { code?: string }) => p.code === 'candidate_premium') ||
          candPlans.find((p: { totalPriceINR?: number; basePriceINR?: number }) =>
            Number(p.totalPriceINR ?? p.basePriceINR ?? 0) > 0
          ) ||
          null;
        if (matchedPrem) setPremiumPlan(matchedPrem);
        const meData = meRes?.data?.data;
        setOrders(meData?.serviceOrders ?? []);
        const pData = profileRes?.data?.data;
        const serverSub: ActiveSubscriptionInfo | null = pData?.activeSubscription || null;
        const listSubs: Array<ActiveSubscriptionInfo & { startsAt?: string; endsAt?: string; planSnapshot?: { name?: string; totalPriceINR?: number } }> =
          meData?.subscriptions ?? [];
        const activeFromList = listSubs.find((s) => s.status === 'active');
        const resolvedSub =
          serverSub ||
          (activeFromList
            ? {
                planCode: activeFromList.planCode,
                planName: activeFromList.planSnapshot?.name || 'Premium Registration',
                status: activeFromList.status,
                amountINR: activeFromList.planSnapshot?.totalPriceINR ?? 353,
                billingCycle: activeFromList.billingCycle || '60 days',
                startsAt: activeFromList.startsAt,
                endsAt: activeFromList.endsAt,
                invoiceNumber: activeFromList.invoiceNumber,
                razorpayPaymentId: activeFromList.razorpayPaymentId,
              }
            : null);
        setActiveSub(resolvedSub);
        setIsPremiumActive(Boolean(pData?.isPremium || resolvedSub));
      })
      .catch(() => setError('Unable to load career services catalog.'))
      .finally(() => setLoading(false));
  }, []);

  function getActiveOrderForService(item: CatalogItem): ServiceOrderItem | undefined {
    const keys = new Set(
      [item.code, item.type, item.title].filter(Boolean).map((k) => normalizeServiceKey(k))
    );
    return orders.find(
      (o) =>
        !['pending_payment', 'refunded'].includes(o.status) &&
        keys.has(normalizeServiceKey(o.serviceType))
    );
  }

  function getServiceDisplayTitle(serviceType: string): string {
    const norm = normalizeServiceKey(serviceType);
    const match = catalog.find((c) =>
      [c.code, c.type, c.title].filter(Boolean).some((k) => normalizeServiceKey(k) === norm)
    );
    return match?.title || formatFallbackTitle(serviceType);
  }

  async function handleOrder(
    purpose: 'candidate_premium' | 'career_service',
    amountINR: number,
    serviceType?: string
  ) {
    setStatusBanner(null);
    if (!user) {
      setStatusBanner({
        text: 'Please sign in first to purchase optional career services.',
        tone: 'error',
      });
      return;
    }
    const currentKey = purpose === 'candidate_premium' ? 'candidate_premium' : serviceType || 'service';
    setBusyKey(currentKey);
    try {
      const { data: cfgRes } = await candidateApi.get('/payments/razorpay/config');
      const keyId = cfgRes?.data?.keyId;
      if (!cfgRes?.data?.configured || !keyId) {
        setStatusBanner({
          text: 'Razorpay is not configured yet in backend/.env.',
          tone: 'error',
        });
        setBusyKey(null);
        return;
      }

      const idempotencyKey = `${user.id}-${purpose}-${serviceType || 'prem'}-${Date.now()}`;
      const serviceItem =
        purpose === 'career_service'
          ? catalog.find((c) => (c.code || c.type || c.title) === serviceType)
          : undefined;
      const rzpOrderRes = await candidateApi.post('/payments/razorpay/order', {
        amountINR,
        purpose,
        planId: purpose === 'candidate_premium' ? premiumPlan?._id : undefined,
        planCode: purpose === 'candidate_premium' ? premiumPlan?.code || 'candidate_premium' : serviceType,
        planName:
          purpose === 'candidate_premium'
            ? premName
            : serviceItem?.title || serviceType,
        billingCycle: purpose === 'candidate_premium' ? 'monthly' : 'one_time',
        validityDays: purpose === 'candidate_premium' ? premDays : undefined,
        serviceType,
        termsAccepted: true,
        idempotencyKey,
        receipt: idempotencyKey.slice(0, 40),
        notes: { purpose, serviceType: serviceType || '' },
      });

      const rzpOrder = rzpOrderRes?.data?.data;
      if (!rzpOrder?.id) {
        setStatusBanner({ text: 'Could not create Razorpay order.', tone: 'error' });
        setBusyKey(null);
        return;
      }

      await openRazorpayCheckout({
        keyId,
        orderId: rzpOrder.id,
        amountPaise: rzpOrder.amount || Math.round(amountINR * 100),
        description:
          purpose === 'candidate_premium'
            ? `ESSPROUT ${premName} (${premDays} Days)`
            : `Career Service: ${serviceItem?.title || serviceType || 'Service'}`,
        prefill: {
          name: user.fullName,
          email: user.email,
        },
        onSuccess: async (resp) => {
          try {
            await candidateApi.post('/payments/verify', {
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            setStatusBanner({
              text: `Payment successful! ID: ${resp.razorpay_payment_id}`,
              tone: 'success',
            });
            if (purpose === 'candidate_premium') {
              setIsPremiumActive(true);
              setActiveSub((prev) => ({
                planName: premName,
                status: 'active',
                amountINR,
                billingCycle: `${premDays} days`,
                startsAt: new Date().toISOString(),
                endsAt: new Date(Date.now() + premDays * 86400000).toISOString(),
                razorpayPaymentId: resp.razorpay_payment_id,
                ...prev,
              }));
            }
            await refreshAccountBilling();
          } catch {
            setStatusBanner({
              text: `Payment received (${resp.razorpay_payment_id}), but verification failed. Please contact support.`,
              tone: 'error',
            });
          } finally {
            setBusyKey(null);
          }
        },
        onFailure: (failure) => {
          void candidateApi
            .post('/payments/mark-failed', {
              razorpayOrderId: failure.orderId || rzpOrder.id,
              razorpayPaymentId: failure.paymentId,
              failureCode: failure.code,
              failureReason: failure.description || failure.reason || 'Payment failed at gateway',
              cancelledByUser: false,
            })
            .catch(() => {});
          setStatusBanner({
            text: failure.description || 'Payment failed. Please try again.',
            tone: 'error',
          });
          setBusyKey(null);
        },
        onDismiss: () => {
          void candidateApi
            .post('/payments/mark-failed', {
              razorpayOrderId: rzpOrder.id,
              failureCode: 'USER_CANCELLED',
              failureReason: 'Payment cancelled by user',
              cancelledByUser: true,
            })
            .catch(() => {});
          setStatusBanner({ text: 'Payment cancelled.', tone: 'error' });
          setBusyKey(null);
        },
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data
          ?.message ||
        (err as { message?: string })?.message ||
        'Could not initiate payment order.';
      setStatusBanner({ text: msg, tone: 'error' });
      setBusyKey(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8F6] text-[#151515]">
      <SiteHeader activePath="/subscriptions" />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <span className="inline-block rounded-full bg-[#E6F5ED] px-3 py-1 text-xs font-semibold text-[#056B3C]">
          Optional Career Boosters
        </span>
        <h1 className="mt-3 font-serif text-2xl font-bold sm:text-4xl">
          Candidate Premium &amp; Career Services
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#5C6460]">
          Job registration, search, and applications on ESSPROUT are always 100% free. These
          optional services help accelerate your preparation and profile visibility.
        </p>

        {statusBanner && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              statusBanner.tone === 'success'
                ? 'border-[#079B55]/30 bg-[#E6F5ED] text-[#056B3C]'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.tone === 'success' && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#079B55]" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {(() => {
          const remainingDays =
            activeSub?.endsAt && !Number.isNaN(new Date(activeSub.endsAt).getTime())
              ? Math.max(0, Math.ceil((new Date(activeSub.endsAt).getTime() - Date.now()) / 86400000))
              : null;
          return (
            <div
              className={`mt-8 rounded-2xl border p-5 sm:p-6 ${
                isPremiumActive
                  ? 'border-[#079B55]/50 bg-[#E6F5ED]/45'
                  : 'border-[#079B55]/30 bg-white'
              }`}
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  {isPremiumActive ? (
                    <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#056B3C]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#079B55]" />
                      Current Plan • Active
                    </span>
                  ) : null}
                  <h2 className="font-serif text-2xl font-bold">
                    {activeSub?.planName || premName}
                  </h2>
                  <p className="mt-1 text-sm text-[#5C6460]">
                    Validity: {premDays} Days • Professional resume writing, mock interview &amp; confirmed interviews.
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-2xl font-bold tabular-nums">
                    {formatINR(activeSub?.amountINR ?? premTotal)}
                  </p>
                  <p className="text-xs text-[#5C6460] tabular-nums">
                    {premGstApplicable && premGst > 0
                      ? `${formatINR(premBase)} + ${formatINR(premGst)} (GST) = ${formatINR(premTotal)} • ${premDays} Days`
                      : `Validity: ${premDays} Days`}
                  </p>
                  {isPremiumActive ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 sm:justify-end">
                      <button
                        type="button"
                        disabled
                        className="inline-flex cursor-default items-center justify-center gap-1.5 rounded-lg border border-[#079B55]/30 bg-[#E6F5ED] px-4 py-2.5 text-sm font-semibold text-[#056B3C]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Current Plan (Active)
                      </button>
                      <Link
                        to="/dashboard?tab=plans"
                        className="inline-flex items-center justify-center rounded-lg border border-[#079B55] bg-white px-4 py-2.5 text-sm font-semibold text-[#056B3C] hover:bg-[#E6F5ED]"
                      >
                        View My Plan
                      </Link>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleOrder('candidate_premium', premTotal)}
                      className="mt-2 rounded-lg bg-[#079B55] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C] disabled:opacity-60"
                    >
                      {busyKey === 'candidate_premium' ? 'Opening checkout...' : `Upgrade to ${premName}`}
                    </button>
                  )}
                </div>
              </div>

              <ul className="mt-4 grid gap-2 border-t border-[#079B55]/20 pt-4 text-xs text-[#151515] sm:grid-cols-2">
                {premFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#079B55]" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              {isPremiumActive && (
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#079B55]/20 pt-4 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-[#5C6460]">Started On</p>
                    <p className="mt-0.5 font-semibold text-[#151515]">
                      {activeSub?.startsAt ? formatDate(activeSub.startsAt) : 'Active'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5C6460]">Valid Until</p>
                    <p className="mt-0.5 font-semibold text-[#151515]">
                      {activeSub?.endsAt ? formatDate(activeSub.endsAt) : `${premDays} days from purchase`}
                      {remainingDays !== null ? (
                        <span className="ml-1 font-normal text-[#056B3C]">({remainingDays}d left)</span>
                      ) : null}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5C6460]">Payment ID</p>
                    <p className="mt-0.5 break-all font-mono text-[11px] font-semibold text-[#151515]">
                      {activeSub?.razorpayPaymentId || activeSub?.invoiceNumber || 'Verified'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <h2 className="mt-10 font-serif text-2xl font-bold">Optional Career Services</h2>
        {loading ? (
          <p className="mt-4 text-sm text-[#5C6460]">Loading career services...</p>
        ) : error ? (
          <p className="mt-4 text-sm text-red-600">{error}</p>
        ) : catalog.length === 0 ? (
          <p className="mt-4 text-sm text-[#5C6460]">No career services available right now.</p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {catalog.map((item) => {
              const serviceKey = item.code || item.type || item.title;
              const activeOrder = getActiveOrderForService(item);
              const isBooked = Boolean(activeOrder);
              return (
                <div
                  key={serviceKey}
                  className="flex flex-col justify-between rounded-2xl border border-[#E2E6E3] bg-white p-6"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold leading-snug">{item.title}</h3>
                      {item.deliveryDays && (
                        <span className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#F7F8F6] px-3 py-1 text-center text-[11px] font-medium leading-none text-[#5C6460]">
                          {item.deliveryDays} days delivery
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-[#5C6460]">{item.description}</p>
                    {item.inclusions && item.inclusions.length > 0 && (
                      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#5C6460]">
                        {item.inclusions.map((inc) => (
                          <li key={inc}>{inc}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[#E2E6E3] pt-4">
                    <span className="text-lg font-bold text-[#056B3C]">
                      {formatINR(item.priceINR)}
                    </span>
                    {isBooked ? (
                      <button
                        type="button"
                        disabled
                        className="inline-flex cursor-default items-center justify-center gap-1.5 rounded-lg border border-[#079B55]/30 bg-[#E6F5ED] px-4 py-2 text-xs font-semibold text-[#056B3C]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Booked
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => handleOrder('career_service', item.priceINR, serviceKey)}
                        className="rounded-lg border border-[#079B55] px-4 py-2 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED] disabled:opacity-60"
                      >
                        {busyKey === serviceKey ? 'Opening...' : 'Book Service'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {!loading && !error && catalog.length > 0 && (
          <p className="mt-4 text-xs text-[#5C6460]">
            By booking a career service, you agree to our Career Services Terms &amp; Refund Policy.
            Job search and applications remain 100% free.
          </p>
        )}

        {orders.length > 0 && (
          <div className="mt-10 rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <h2 className="font-serif text-xl font-bold">My Career Service Orders</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              {orders.map((o) => {
                const statusLabel = o.status.replace(/_/g, ' ');
                const isScheduled = o.status === 'scheduled';
                const statusTone =
                  o.status === 'completed' || o.status === 'scheduled'
                    ? 'bg-[#E6F5ED] text-[#056B3C]'
                    : o.status === 'pending_payment'
                    ? 'bg-amber-50 text-amber-700'
                    : o.status === 'refunded'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-[#F7F8F6] text-[#5C6460]';
                return (
                  <div
                    key={o._id}
                    className="flex flex-col gap-2 rounded-xl border border-[#E2E6E3] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-[#151515]">
                        {getServiceDisplayTitle(o.serviceType)}
                        {o.receiptNumber && (
                          <span className="ml-1.5 text-xs font-normal text-[#5C6460]">
                            ({o.receiptNumber})
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5C6460]">
                        {o.scheduledAt ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#056B3C]">
                            <Calendar className="h-3.5 w-3.5" />
                            Scheduled: {formatDateTimeIST(o.scheduledAt)}
                          </span>
                        ) : isScheduled ? (
                          <span className="inline-flex items-center gap-1 text-[#5C6460]">
                            <Clock className="h-3.5 w-3.5" />
                            Slot pending confirmation
                            {o.createdAt ? ` • Booked ${formatDateTimeIST(o.createdAt)}` : ''}
                          </span>
                        ) : o.createdAt ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Ordered: {formatDateTimeIST(o.createdAt)}
                          </span>
                        ) : null}
                        {o.meetingLink && (
                          <a
                            href={o.meetingLink}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-[#079B55] hover:underline"
                          >
                            Join Session Link
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5 sm:justify-end">
                      <span className="text-sm font-semibold text-[#151515]">
                        {formatINR(o.priceINR)}
                      </span>
                      <span
                        className={`inline-flex items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize leading-none ${statusTone}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
