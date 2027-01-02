import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, MailCheck, X } from 'lucide-react';
import { candidateApi, setSession } from '../lib/api';
import { openRazorpayCheckout } from '../lib/razorpay';

export default function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedPlan =
    searchParams.get('plan') || localStorage.getItem('essprout_selected_plan') || 'candidate_free';
  const isPremium = selectedPlan === 'candidate_premium';

  const [step, setStep] = useState<'register' | 'otp' | 'payment' | 'success'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [communicationConsent, setCommunicationConsent] = useState(false);
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otpToast, setOtpToast] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [paymentId, setPaymentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [planDetails, setPlanDetails] = useState<{
    code?: string;
    name?: string;
    totalPriceINR?: number;
    basePriceINR?: number;
    priceMonthlyINR?: number;
    validityDays?: number;
  } | null>(null);

  const planName = planDetails?.name || (isPremium ? 'Premium Registration' : 'Free Registration');
  const planPrice = Number(
    planDetails?.totalPriceINR ??
      planDetails?.basePriceINR ??
      planDetails?.priceMonthlyINR ??
      (isPremium ? 353 : 0)
  );
  const planDays = Number(planDetails?.validityDays ?? (isPremium ? 60 : 0));

  useEffect(() => {
    candidateApi
      .get('/payments/plans?audience=candidate', { timeout: 8000 })
      .then((res) => {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const match = list.find(
          (p: { code?: string; planCode?: string }) => (p.code || p.planCode) === selectedPlan
        );
        if (match) setPlanDetails(match);
      })
      .catch(() => {
        // Fallback to default display values when plans API is unreachable
      });
  }, [selectedPlan]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (!otpToast) return;
    const t = window.setTimeout(() => setOtpToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [otpToast]);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    const cleanedName = fullName.trim();
    if (cleanedName.length < 2 || !/^[A-Za-z][A-Za-z\s.'-]*$/.test(cleanedName)) {
      setError('Please enter a valid full name (letters and spaces only).');
      return;
    }
    const cleanedPhone = phone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setError('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!termsAccepted || !privacyAccepted) {
      setError('Please accept the Terms of Service & Privacy Policy to continue.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const { data } = await candidateApi.post('/auth/register', {
        fullName: cleanedName,
        email: normalizedEmail,
        phone: cleanedPhone,
        password,
        role: 'candidate',
        termsAccepted,
        privacyAccepted,
        communicationConsent,
      });
      if (data.success) {
        const otpVal: string | undefined = data?.data?.devOtp;
        setEmail(normalizedEmail);
        setDevOtpHint(otpVal ?? null);
        setSuccess(
          otpVal
            ? `Mock OTP generated for ${normalizedEmail}. Enter the 6-digit code below.`
            : data.message || `6-digit OTP sent to ${normalizedEmail}.`
        );
        setOtpToast(
          otpVal
            ? `Mock OTP: ${otpVal}`
            : `6-digit OTP sent to ${normalizedEmail}`
        );
        setResendCooldown(30);
        setStep('otp');
      } else {
        setError(data.message || 'Registration failed');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Unable to register. Check your details.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    if (resendCooldown > 0 || resending) return;
    const normalizedEmail = email.trim().toLowerCase();
    setResending(true);
    setError(null);
    try {
      const { data } = await candidateApi.post('/auth/otp/request', { email: normalizedEmail });
      const otpVal: string | undefined = data?.data?.devOtp;
      if (otpVal) setDevOtpHint(otpVal);
      setSuccess(
        otpVal
          ? `A new Mock OTP has been generated for ${normalizedEmail}.`
          : data?.message || `New OTP sent to ${normalizedEmail}.`
      );
      setOtpToast(otpVal ? `New Mock OTP: ${otpVal}` : `New OTP sent to ${normalizedEmail}`);
      setResendCooldown(30);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not resend OTP. Please try again.';
      setError(msg);
    } finally {
      setResending(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const cleanedOtp = otp.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setError('Please enter the 6-digit numeric OTP.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    setLoading(true);
    setError(null);
    try {
      const { data } = await candidateApi.post('/auth/otp/verify', {
        email: normalizedEmail,
        otp: cleanedOtp,
      });
      if (data.success) {
        setOtpToast(null);
        setDevOtpHint(null);
        if (isPremium) {
          try {
            const { data: loginRes } = await candidateApi.post('/auth/login', {
              email: normalizedEmail,
              password,
            });
            if (loginRes?.data?.accessToken) {
              setSession(loginRes.data);
            }
          } catch {
            // User can still retry login/payment
          }
          setSuccess(`OTP verified! Please complete your ${planName} payment (₹${planPrice}).`);
          setStep('payment');
        } else {
          setSuccess('Account activated! Redirecting to login...');
          setTimeout(() => navigate('/login'), 900);
        }
      } else {
        setError(data.message || 'Invalid OTP');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'OTP verification failed';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handlePremiumPayment() {
    setLoading(true);
    setError(null);
    try {
      if (email && password) {
        try {
          const { data: loginRes } = await candidateApi.post('/auth/login', { email, password });
          if (loginRes?.data?.accessToken) {
            setSession(loginRes.data);
          }
        } catch {
          // continue with existing session if present
        }
      }
      const { data: cfgRes } = await candidateApi.get('/payments/razorpay/config');
      const keyId = cfgRes?.data?.keyId;
      if (!cfgRes?.data?.configured || !keyId) {
        setError('Razorpay is not configured yet in backend/.env.');
        setLoading(false);
        return;
      }

      const { data: orderRes } = await candidateApi.post('/payments/razorpay/order', {
        amountINR: planPrice,
        purpose: selectedPlan,
        planCode: selectedPlan,
        planName,
        billingCycle: 'monthly',
        validityDays: planDays,
        receipt: `cand_prem_${Date.now()}`.slice(0, 40),
        notes: { planCode: selectedPlan, email },
      });
      const rzpOrder = orderRes?.data;
      if (!rzpOrder?.id) {
        setError('Could not create Razorpay order. Please retry.');
        setLoading(false);
        return;
      }

      await openRazorpayCheckout({
        keyId,
        orderId: rzpOrder.id,
        amountPaise: rzpOrder.amount || Math.round(planPrice * 100),
        description: `ESSPROUT ${planName}${planDays > 0 ? ` (${planDays} Days)` : ''}`,
        prefill: { name: fullName, email, contact: phone },
        onSuccess: async (resp) => {
          try {
            await candidateApi.post('/payments/verify', {
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            setPaymentId(resp.razorpay_payment_id);
            setStep('success');
            setError(null);
          } catch {
            setError(
              `Payment received (${resp.razorpay_payment_id}), but verification failed. Please contact support or retry.`
            );
          } finally {
            setLoading(false);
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
          setError(failure.description || 'Payment failed. You can retry anytime without registering again.');
          setLoading(false);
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
          setError('Payment was cancelled. You can retry anytime without registering again.');
          setLoading(false);
        },
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data
          ?.message ||
        (err as { message?: string })?.message ||
        'Could not initiate payment. Please retry.';
      setError(msg);
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8F6] px-4 py-8">
      {otpToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 z-50 flex max-w-sm items-start gap-2.5 rounded-xl border border-[#079B55]/30 bg-white px-4 py-3 text-xs text-[#151515] shadow-lg"
        >
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#079B55]" />
          <div className="flex-1">
            <p className="font-semibold text-[#056B3C]">OTP Notification</p>
            <p className="mt-0.5 text-[#5C6460]">{otpToast}</p>
          </div>
          <button
            type="button"
            onClick={() => setOtpToast(null)}
            aria-label="Dismiss OTP notification"
            className="text-[#5C6460] hover:text-[#151515]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-sm sm:p-8">
        <Link to="/plans/candidate" className="text-xs font-semibold text-[#079B55] hover:underline">
          ← Back to Plans
        </Link>
        <h1 className="mt-2 font-serif text-2xl font-bold text-[#151515]">
          {step === 'register'
            ? isPremium
              ? 'Register for Premium Plan'
              : 'Create Free Candidate Account'
            : step === 'otp'
            ? 'Verify Your OTP'
            : step === 'payment'
            ? 'Complete Premium Payment'
            : 'Payment Successful!'}
        </h1>
        {step === 'register' && (
          <div className="mt-2 inline-block rounded-full bg-[#E6F5ED] px-3 py-1 text-xs font-semibold text-[#056B3C]">
            {planPrice <= 0
              ? `Selected Plan: ${planName} — ₹0`
              : `Selected Plan: ${planName} — ₹${planPrice}${planDays > 0 ? ` (${planDays} Days)` : ''}`}
          </div>
        )}
        <p className="mt-1 text-sm text-[#5C6460]">
          {step === 'register'
            ? 'Job search & applications are always 100% free.'
            : step === 'otp'
            ? `Enter the 6-digit mock OTP generated for ${email}.`
            : step === 'payment'
            ? 'Complete your payment to activate Premium access.'
            : 'Your Premium Plan is now active.'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-4 rounded-lg border border-[#079B55]/30 bg-[#E6F5ED] px-3 py-2.5 text-xs text-[#056B3C]">
            <p>{success}</p>
            {step === 'otp' && devOtpHint && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-[#079B55]/25 bg-white px-2.5 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#E6F5ED] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#056B3C]">
                    Mock OTP
                  </span>
                  <span className="font-mono text-sm font-bold tracking-widest text-[#056B3C]">
                    {devOtpHint}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOtp(devOtpHint)}
                  className="rounded bg-[#079B55] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#056B3C]"
                >
                  Use OTP
                </button>
              </div>
            )}
          </div>
        )}

        {step === 'register' ? (
          <form onSubmit={handleRegister} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#151515]">Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value.replace(/[^A-Za-z\s.'-]/g, ''))}
                placeholder="Aarav Sharma"
                className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#5C6460]">Letters and spaces only.</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value.toLowerCase())}
                placeholder="aarav@example.com"
                className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Indian Mobile</label>
              <div className="mt-1 flex overflow-hidden rounded-lg border border-[#E2E6E3] focus-within:border-[#079B55]">
                <span className="flex items-center border-r border-[#E2E6E3] bg-[#F7F8F6] px-3 text-xs font-semibold text-[#5C6460]">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  required
                  maxLength={10}
                  pattern="[6-9][0-9]{9}"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 text-sm focus:outline-none"
                />
              </div>
              <p className="mt-1 text-[11px] text-[#5C6460]">
                10-digit Indian mobile number starting with 6–9.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">
                Password (min 8 chars, include uppercase, number &amp; special character)
              </label>
              <div className="relative mt-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 pr-10 text-sm focus:border-[#079B55] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#5C6460] hover:text-[#151515]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {password && !/(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/.test(password) && (
                <p className="mt-1 text-[11px] text-amber-700">
                  For a strong password, include an uppercase letter, a number, and a special character (e.g. @, #, $).
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#151515]">Confirm Password</label>
              <div className="relative mt-1">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  aria-invalid={Boolean(confirmPassword && password !== confirmPassword)}
                  className={`w-full rounded-lg border px-3 py-2 pr-10 text-sm focus:outline-none ${
                    confirmPassword && password !== confirmPassword
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-[#E2E6E3] focus:border-[#079B55]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#5C6460] hover:text-[#151515]"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {confirmPassword && password !== confirmPassword && (
                <p className="mt-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700">
                  Passwords do not match. Please enter the same password in both fields.
                </p>
              )}
            </div>
            <div className="space-y-2 pt-1 text-xs text-[#5C6460]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  required
                  checked={termsAccepted && privacyAccepted}
                  onChange={(e) => {
                    setTermsAccepted(e.target.checked);
                    setPrivacyAccepted(e.target.checked);
                  }}
                />
                I accept the Terms of Service &amp; Privacy Policy
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={communicationConsent}
                  onChange={(e) => setCommunicationConsent(e.target.checked)}
                />
                Send me job alerts via Email / SMS / WhatsApp
              </label>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#079B55] py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C] disabled:opacity-50"
            >
              {loading ? 'Creating account...' : 'Register Free'}
            </button>
          </form>
        ) : step === 'otp' ? (
          <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#151515]">6-Digit OTP</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2.5 text-center font-mono text-base tracking-[0.35em] focus:border-[#079B55] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#079B55] py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C] disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify OTP'}
            </button>
            <div className="flex items-center justify-between text-xs text-[#5C6460]">
              <span>Didn&apos;t receive the code?</span>
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resendCooldown > 0 || resending}
                className="font-semibold text-[#079B55] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resending
                  ? 'Sending...'
                  : resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : 'Resend OTP'}
              </button>
            </div>
          </form>
        ) : step === 'payment' ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-4 text-xs text-[#151515]">
              <div className="flex justify-between">
                <span className="text-[#5C6460]">Plan</span>
                <span className="font-semibold">{planName}</span>
              </div>
              <div className="mt-2 flex justify-between">
                <span className="text-[#5C6460]">Amount</span>
                <span className="font-bold text-[#056B3C]">₹{planPrice}</span>
              </div>
              <div className="mt-2 flex justify-between">
                <span className="text-[#5C6460]">Validity</span>
                <span className="font-semibold">{planDays > 0 ? `${planDays} Days` : 'Lifetime'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handlePremiumPayment}
              disabled={loading}
              className="w-full rounded-lg bg-[#079B55] py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C] disabled:opacity-50"
            >
              {loading
                ? 'Opening Razorpay...'
                : error
                ? `Retry Payment (₹${planPrice})`
                : `Pay ₹${planPrice} with Razorpay`}
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-[#079B55]" />
            <p className="text-sm font-semibold text-[#151515]">{planName} Activated</p>
            <div className="rounded-xl border border-[#079B55]/30 bg-[#E6F5ED] p-4 text-left text-xs text-[#151515]">
              <div className="flex justify-between">
                <span className="text-[#5C6460]">Amount Paid</span>
                <span className="font-bold">₹{planPrice}</span>
              </div>
              <div className="mt-1.5 flex justify-between">
                <span className="text-[#5C6460]">Subscription Validity</span>
                <span className="font-semibold">{planDays > 0 ? `${planDays} Days` : 'Lifetime'}</span>
              </div>
              <div className="mt-1.5 flex justify-between">
                <span className="text-[#5C6460]">Payment Status</span>
                <span className="font-semibold text-[#056B3C]">Successful</span>
              </div>
              {paymentId && (
                <div className="mt-1.5 flex justify-between">
                  <span className="text-[#5C6460]">Payment ID</span>
                  <span className="font-mono text-[11px]">{paymentId}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full rounded-lg bg-[#079B55] py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C]"
            >
              Continue to Login
            </button>
          </div>
        )}

        <p className="mt-4 text-center text-xs text-[#5C6460]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#079B55]">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
