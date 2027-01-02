import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock } from 'lucide-react';
import { formatDateTimeIST, formatINR } from '@essprout/utils';
import { candidateApi, getStoredUser } from '../lib/api';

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
  scheduledAt?: string;
  meetingLink?: string;
  createdAt?: string;
  updatedAt?: string;
}

function normalizeServiceKey(val?: string) {
  return (val || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function formatFallbackTitle(val: string) {
  return val
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function PremiumCareerServicesSection() {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [orders, setOrders] = useState<ServiceOrderItem[]>([]);
  const [isPremiumActive, setIsPremiumActive] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [premiumPlan, setPremiumPlan] = useState<{
    name?: string;
    basePriceINR?: number;
    gstApplicable?: boolean;
    gstAmountINR?: number;
    totalPriceINR?: number;
    validityDays?: number;
    features?: string[];
  } | null>(null);
  const user = getStoredUser();

  const premBase = Number(premiumPlan?.basePriceINR ?? 299);
  const premGst = premiumPlan ? (premiumPlan.gstApplicable ? Number(premiumPlan.gstAmountINR ?? Math.round(premBase * 0.18)) : 0) : 54;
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
    Promise.all([
      candidateApi.get('/payments/career-services/catalog'),
      candidateApi.get('/payments/plans?audience=candidate').catch(() => null),
      user ? candidateApi.get('/payments/me').catch(() => null) : Promise.resolve(null),
      user ? candidateApi.get('/candidates/me').catch(() => null) : Promise.resolve(null),
    ])
      .then(([catRes, plansRes, meRes, profRes]) => {
        setCatalog(catRes.data?.data ?? []);
        const candPlans = Array.isArray(plansRes?.data?.data) ? plansRes.data.data : [];
        const matched =
          candPlans.find((p: { code?: string }) => p.code === 'candidate_premium') ||
          candPlans.find((p: { totalPriceINR?: number; basePriceINR?: number }) =>
            Number(p.totalPriceINR ?? p.basePriceINR ?? 0) > 0
          ) ||
          null;
        if (matched) setPremiumPlan(matched);
        const meData = meRes?.data?.data;
        setOrders(meData?.serviceOrders ?? []);
        const hasActiveSub = Boolean(
          (meData?.subscriptions ?? []).some((s: { status?: string }) => s.status === 'active')
        );
        setIsPremiumActive(Boolean(profRes?.data?.data?.isPremium || profRes?.data?.data?.activeSubscription || hasActiveSub));
      })
      .catch(() => setError('Unable to load career services catalog.'))
      .finally(() => setLoading(false));
  }, []);

  function isServiceBooked(item: CatalogItem): boolean {
    const keys = new Set(
      [item.code, item.type, item.title].filter(Boolean).map((k) => normalizeServiceKey(k))
    );
    return orders.some(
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
    setStatusMsg(null);
    if (!user) {
      setStatusMsg('Please sign in first to purchase optional career services.');
      return;
    }
    if (purpose === 'career_service' && !termsAccepted) {
      setStatusMsg('Please accept the Career Services terms before checkout.');
      return;
    }
    try {
      const idempotencyKey = `${user.id}-${purpose}-${serviceType || 'prem'}-${Date.now()}`;
      const { data: orderRes } = await candidateApi.post('/payments/create-order', {
        purpose,
        amountINR,
        serviceType,
        termsAccepted,
        idempotencyKey,
      });
      const orderId = orderRes?.data?.razorpayOrderId;
      if (orderId) {
        setStatusMsg(
          `Order ${orderId} created for ${formatINR(amountINR)}. Complete Razorpay checkout to activate.`
        );
      }
    } catch {
      setStatusMsg('Could not initiate payment order.');
    }
  }

  return (
    <section id="premium-section" className="scroll-mt-20 bg-white py-20">
      <div className="mx-auto max-w-6xl px-6">
        <span className="inline-block rounded-full bg-[#E6F5ED] px-3 py-1 text-xs font-semibold text-[#056B3C]">
          Optional Career Boosters
        </span>
        <h2 className="mt-3 font-serif text-4xl font-bold text-[#151515]">
          Candidate Premium &amp; Career Services
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[#5C6460]">
          Job registration, search, and applications on ESSPROUT are always 100% free. These
          optional services help accelerate your preparation and profile visibility.
        </p>

        {statusMsg && (
          <div className="mt-5 rounded-xl border border-[#079B55]/30 bg-[#E6F5ED] px-4 py-3 text-sm text-[#056B3C]">
            {statusMsg}
          </div>
        )}

        <div className={`mt-8 rounded-2xl border p-6 ${isPremiumActive ? 'border-[#079B55]/50 bg-[#E6F5ED]/40' : 'border-[#079B55]/30 bg-white'}`}>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-serif text-2xl font-bold text-[#151515]">{premName}</h3>
              <p className="mt-1 text-sm text-[#5C6460]">
                Validity: {premDays} Days • Professional resume writing, mock interview &amp; confirmed interviews.
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-2xl font-bold tabular-nums text-[#151515]">{formatINR(premTotal)}</p>
              <p className="text-xs tabular-nums text-[#5C6460]">
                {premGst > 0
                  ? `${formatINR(premBase)} + ${formatINR(premGst)} (GST) = ${formatINR(premTotal)}`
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
                  onClick={() => handleOrder('candidate_premium', premTotal)}
                  className="mt-2 rounded-lg bg-[#079B55] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C]"
                >
                  Upgrade to {premName}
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
        </div>

        <h3 className="mt-10 font-serif text-2xl font-bold text-[#151515]">Optional Career Services</h3>
        <label className="mt-2 flex items-center gap-2 text-xs text-[#5C6460]">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
          />
          I accept the Career Services Terms &amp; Refund Policy (job applications remain 100% free).
        </label>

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
              const booked = isServiceBooked(item);
              return (
                <div
                  key={serviceKey}
                  className="flex flex-col justify-between rounded-2xl border border-[#E2E6E3] bg-white p-6"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="text-lg font-semibold leading-snug text-[#151515]">{item.title}</h4>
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
                    {booked ? (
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
                        onClick={() => handleOrder('career_service', item.priceINR, serviceKey)}
                        className="rounded-lg border border-[#079B55] px-4 py-2 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED]"
                      >
                        Book Service
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {orders.length > 0 && (
          <div className="mt-10 rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <h3 className="font-serif text-xl font-bold text-[#151515]">My Career Service Orders</h3>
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
      </div>
    </section>
  );
}
