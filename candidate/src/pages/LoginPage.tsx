import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, X } from 'lucide-react';
import { candidateApi, setSession } from '../lib/api';

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/dashboard';
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 2500);
    return () => window.clearTimeout(t);
  }, [error]);

  useEffect(() => {
    if (!info) return;
    const t = window.setTimeout(() => setInfo(null), 3000);
    return () => window.clearTimeout(t);
  }, [info]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const exactEmail = email.trim();
    const normalizedEmail = exactEmail.toLowerCase();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'login') {
        const { data } = await candidateApi.post(
          '/auth/login',
          { email: exactEmail, password },
          { timeout: 10000 }
        );
        if (data.success && data.data) {
          if (data.data.user?.role !== 'candidate') {
            setError(
              'This portal is exclusively for Candidates. Please use the Employer/HR or Admin portal.'
            );
            return;
          }
          setSession(data.data);
          navigate(redirectTo);
        } else {
          setError(data.message || 'Login failed');
        }
      } else if (mode === 'forgot') {
        const { data } = await candidateApi.post('/auth/forgot-password', {
          email: normalizedEmail,
        });
        const devOtp = data?.data?.devOtp ? ` (Mock OTP: ${data.data.devOtp})` : '';
        setEmail(normalizedEmail);
        setInfo((data.message || 'Recovery OTP sent.') + devOtp);
        setMode('reset');
      } else {
        const cleanedOtp = otp.replace(/\D/g, '').slice(0, 6);
        const { data } = await candidateApi.post('/auth/reset-password', {
          email: normalizedEmail,
          otp: cleanedOtp,
          newPassword,
        });
        setInfo(data.message || 'Password reset! Sign in now.');
        setMode('login');
      }
    } catch (err: unknown) {
      const axErr = err as { code?: string; response?: { data?: { message?: string } } };
      const msg =
        axErr?.response?.data?.message ||
        (axErr?.code === 'ECONNABORTED'
          ? 'Server took too long to respond. Please retry.'
          : 'Request failed. Please check your connection and try again.');
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8F6] px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between border-b border-[#E2E6E3] pb-4">
          <Link to="/" className="flex items-center gap-2">
            <img
              src="/essprout-logo.jpg"
              alt="ESSPROUT"
              className="h-7 w-7 shrink-0 rounded-lg bg-white object-contain"
            />
            <span className="text-base font-bold tracking-tight text-[#151515]">ESSPROUT</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E3] px-2.5 py-1 text-xs font-medium text-[#5C6460] transition hover:border-[#079B55]/40 hover:text-[#079B55]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>

        <h1 className="mt-5 font-serif text-2xl font-bold text-[#151515]">
          {mode === 'login'
            ? 'Candidate Login'
            : mode === 'forgot'
            ? 'Recover Password'
            : 'Reset Password'}
        </h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          {mode === 'login'
            ? 'Sign in to track your applications, saved jobs, and interviews.'
            : 'Enter your registered email and 6-digit recovery OTP.'}
        </p>

        {error && (
          <div className="mt-4 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="shrink-0 text-red-500 hover:text-red-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {info && (
          <div className="mt-4 flex items-start justify-between gap-2 rounded-lg border border-[#079B55]/30 bg-[#E6F5ED] px-3 py-2 text-xs text-[#056B3C]">
            <span>{info}</span>
            <button
              type="button"
              onClick={() => setInfo(null)}
              aria-label="Dismiss message"
              className="shrink-0 text-[#056B3C]/70 hover:text-[#056B3C]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
            />
          </div>

          {mode === 'login' && (
            <div>
              <label className="block text-xs font-medium text-[#151515]">Password</label>
              <div className="relative mt-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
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
              <p className="mt-1 text-[11px] text-[#5C6460]">
                Tip: Use a strong password (min 8 characters with uppercase, number, and special character).
              </p>
            </div>
          )}

          {mode === 'reset' && (
            <>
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
                  className="mt-1 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 font-mono text-sm tracking-widest focus:border-[#079B55] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">New Password</label>
                <div className="relative mt-1">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#5C6460] hover:text-[#151515]"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#079B55] py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C] disabled:opacity-50"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'forgot'
              ? 'Send Recovery OTP'
              : 'Reset Password'}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between text-xs text-[#5C6460]">
          <button
            type="button"
            onClick={() => setMode(mode === 'login' ? 'forgot' : 'login')}
            className="font-semibold text-[#079B55]"
          >
            {mode === 'login' ? 'Forgot password?' : 'Back to login'}
          </button>
          <Link to="/register" className="font-semibold text-[#079B55]">
            Create free account
          </Link>
        </div>
      </div>
    </div>
  );
}
