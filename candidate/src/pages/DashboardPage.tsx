import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronUp, LogOut, Menu, X } from 'lucide-react';
import { formatDate, formatDateTimeIST, formatINR } from '@essprout/utils';
import { candidateApi, clearSession, getStoredUser } from '../lib/api';
import { openRazorpayCheckout } from '../lib/razorpay';

function formatIndianNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const num = Number(digits);
  if (!Number.isFinite(num)) return '';
  return num.toLocaleString('en-IN');
}

function parseIndianNumberInput(formatted: string): number | undefined {
  const digits = formatted.replace(/\D/g, '');
  if (!digits) return undefined;
  const num = Number(digits);
  return Number.isFinite(num) ? num : undefined;
}

interface CandidateProfileData {
  headline?: string;
  skills: string[];
  experienceYears: number;
  qualification?: string;
  preferredLocations: string[];
  currentCity?: string;
  expectedSalaryINR?: number;
  noticePeriodDays?: number;
  languages?: string[];
  certifications?: Array<{ name: string; issuer?: string; year?: number }>;
  education?: Array<{ degree: string; institution: string; endYear?: number }>;
  experience?: Array<{ title: string; company: string; startDate: string; isCurrent?: boolean }>;
  resumeS3Key?: string;
  resumes?: Array<{ version: number; fileName: string; s3Key: string; uploadedAt: string }>;
  freeTrialEndsAt?: string;
  isPremium: boolean;
  completeness?: { percentage: number; missingFields: string[] };
  privacySettings?: {
    profileVisibility: 'public' | 'employers_only' | 'private';
    managedRecruitmentConsent: boolean;
    communicationConsent: boolean;
  };
}

interface ApplicationItem {
  _id: string;
  applicationCode?: string;
  status: string;
  rejectionReason?: string;
  createdAt: string;
  coverNote?: string;
  resumeKey?: string;
  resumeFileName?: string;
  applicantSnapshot?: {
    fullName?: string;
    email?: string;
    phone?: string;
    location?: string;
    currentLocation?: string;
    qualification?: string;
    college?: string;
    passingYear?: string | number;
    experienceLevel?: string;
    experienceYears?: number;
    skills?: string[];
  };
  additionalDetails?: Record<string, unknown>;
  questionAnswers?: Array<{
    question?: string;
    label?: string;
    answer?: string | string[];
  }>;
  history?: Array<{ status: string; changedAt: string; reason?: string }>;
  jobId?: {
    _id?: string;
    title: string;
    location: string;
    jobType: string;
    classification?: string;
    salaryMin?: number;
    salaryMax?: number;
    salaryPeriod?: string;
  };
  companyId?: { name: string; logoUrl?: string };
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = getStoredUser();

  const initialTab = searchParams.get('tab');
  const validTabs = ['profile', 'recommended', 'applications', 'saved', 'interviews', 'offers', 'plans', 'notifications', 'support', 'privacy'];
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tab, setTab] = useState<'profile' | 'recommended' | 'applications' | 'saved' | 'interviews' | 'offers' | 'plans' | 'notifications' | 'support' | 'privacy'>(
    (initialTab && validTabs.includes(initialTab) ? initialTab : 'profile') as 'profile'
  );
  const [candidatePlans, setCandidatePlans] = useState<Array<{ _id?: string; code: string; name: string; priceMonthlyINR: number; totalPriceINR?: number; validityDays?: number; features?: string[]; shortDescription?: string }>>([]);
  const [recommendedJobs, setRecommendedJobs] = useState<Array<{ _id: string; title: string; location: string; jobType: string; companyId?: { name: string } }>>([]);
  const [profile, setProfile] = useState<CandidateProfileData | null>(null);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [savedJobs, setSavedJobs] = useState<Array<{ _id: string; title: string; location: string; jobType: string }>>([]);
  const [interviews, setInterviews] = useState<Array<{ _id: string; scheduledAt: string; mode: string; status: string; jobId?: { title: string }; companyId?: { name: string } }>>([]);
  const [offers, setOffers] = useState<Array<{ _id: string; offeredCTCINR: number; joiningDate: string; status: string; clientId?: { companyName: string }; companyId?: { name: string } }>>([]);
  const [notifications, setNotifications] = useState<Array<{ _id: string; title: string; message: string; isRead: boolean; createdAt: string }>>([]);
  const [tickets, setTickets] = useState<
    Array<{
      _id: string;
      ticketId?: string;
      subject: string;
      category: string;
      priority?: string;
      message?: string;
      status: string;
      messages?: Array<{
        senderRole?: string;
        senderName?: string;
        message: string;
        isInternal?: boolean;
        createdAt?: string;
      }>;
      createdAt: string;
      updatedAt?: string;
    }>
  >([]);
  const [openedTicketId, setOpenedTicketId] = useState<string | null>(null);
  const [selectedApp, setSelectedApp] = useState<ApplicationItem | null>(null);
  const [privacyRequests, setPrivacyRequests] = useState<Array<{ _id: string; requestType: string; status: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const [headline, setHeadline] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [experienceYears, setExperienceYears] = useState(0);
  const [qualification, setQualification] = useState('');
  const [currentCity, setCurrentCity] = useState('');
  const [preferredText, setPreferredText] = useState('');
  const [expectedSalaryText, setExpectedSalaryText] = useState('');
  const [noticePeriodDays, setNoticePeriodDays] = useState<number>(0);
  const [languagesText, setLanguagesText] = useState('');
  const [certName, setCertName] = useState('');
  const [isEditingProfile, setIsEditingProfile] = useState(true);
  const [openedNotificationId, setOpenedNotificationId] = useState<string | null>(null);
  const [certIssuer, setCertIssuer] = useState('');
  const [certFile, setCertFile] = useState<string>('');
  const [certifications, setCertifications] = useState<Array<{ name: string; issuer?: string; fileName?: string }>>([]);
  const [eduDegree, setEduDegree] = useState('');
  const [eduInst, setEduInst] = useState('');
  const [education, setEducation] = useState<Array<{ degree: string; institution: string }>>([]);
  const [expTitle, setExpTitle] = useState('');
  const [expCompany, setExpCompany] = useState('');
  const [expFile, setExpFile] = useState<string>('');
  const [experience, setExperience] = useState<Array<{ title: string; company: string; startDate: string; fileName?: string }>>([]);

  const [privacy, setPrivacy] = useState<{
    profileVisibility: 'public' | 'employers_only' | 'private';
    managedRecruitmentConsent: boolean;
    communicationConsent: boolean;
  }>({
    profileVisibility: 'employers_only',
    managedRecruitmentConsent: true,
    communicationConsent: true,
  });

  const [ticketForm, setTicketForm] = useState({ subject: '', category: 'profile', message: '' });
  const [prForm, setPrForm] = useState({ requestType: 'data_access', details: '' });

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [profRes, appRes, savedRes, intRes, offRes, notifRes, tktRes, prRes, recRes] = await Promise.all([
        candidateApi.get('/candidates/me'),
        candidateApi.get('/applications/me'),
        candidateApi.get('/candidates/me/saved-jobs'),
        candidateApi.get('/interviews/me'),
        candidateApi.get('/offers/me'),
        candidateApi.get('/notifications/me'),
        candidateApi.get('/candidates/me/support-tickets'),
        candidateApi.get('/candidates/me/privacy-requests'),
        candidateApi.get('/candidates/me/recommended-jobs'),
      ]);
      const p = profRes.data?.data as CandidateProfileData;
      if (p) {
        setProfile(p);
        setHeadline(p.headline || '');
        setSkillsText((p.skills || []).join(', '));
        setExperienceYears(p.experienceYears || 0);
        setQualification(p.qualification || '');
        setCurrentCity(p.currentCity || '');
        setPreferredText((p.preferredLocations || []).join(', '));
        setExpectedSalaryText(
          p.expectedSalaryINR ? Number(p.expectedSalaryINR).toLocaleString('en-IN') : ''
        );
        setNoticePeriodDays(p.noticePeriodDays ?? 0);
        setLanguagesText((p.languages || []).join(', '));
        setCertifications(p.certifications || []);
        setEducation(p.education || []);
        setExperience(p.experience || []);
        if (p.privacySettings) setPrivacy(p.privacySettings);
        const hasSavedProfile = Boolean(
          p.headline || (p.skills && p.skills.length > 0) || p.qualification || p.currentCity
        );
        setIsEditingProfile(!hasSavedProfile);
      }
      setRecommendedJobs(recRes.data?.data ?? []);
      setApplications(appRes.data?.data ?? []);
      setSavedJobs(savedRes.data?.data ?? []);
      setInterviews(intRes.data?.data ?? []);
      setOffers(offRes.data?.data ?? []);
      setNotifications(notifRes.data?.data?.items ?? notifRes.data?.data ?? []);
      setTickets(tktRes.data?.data ?? []);
      setPrivacyRequests(prRes.data?.data ?? []);
    } catch {
      setError('Failed to load candidate dashboard data.');
    } finally {
      setLoading(false);
    }
  }

  async function refreshSupportTickets() {
    try {
      const tktRes = await candidateApi.get('/candidates/me/support-tickets');
      setTickets(tktRes.data?.data ?? []);
    } catch {
      // keep existing tickets on transient error
    }
  }

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'support' && user) {
      refreshSupportTickets();
    }
  }, [tab]);

  useEffect(() => {
    if (!selectedApp) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedApp]);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveMsg(null);

    const nextEducation =
      eduDegree.trim() && eduInst.trim()
        ? [...education, { degree: eduDegree.trim(), institution: eduInst.trim() }]
        : education;

    const nextExperience =
      expTitle.trim() && expCompany.trim()
        ? [
            ...experience,
            {
              title: expTitle.trim(),
              company: expCompany.trim(),
              startDate: new Date().toISOString(),
              fileName: expFile || undefined,
            },
          ]
        : experience;

    const nextCertifications =
      certName.trim() && certIssuer.trim()
        ? [
            ...certifications,
            {
              name: certName.trim(),
              issuer: certIssuer.trim(),
              fileName: certFile || undefined,
            },
          ]
        : certifications;

    try {
      const { data } = await candidateApi.put('/candidates/me', {
        headline,
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        experienceYears: Number(experienceYears),
        qualification,
        currentCity,
        preferredLocations: preferredText.split(',').map((s) => s.trim()).filter(Boolean),
        expectedSalaryINR: parseIndianNumberInput(expectedSalaryText),
        noticePeriodDays: Number(noticePeriodDays),
        languages: languagesText.split(',').map((s) => s.trim()).filter(Boolean),
        certifications: nextCertifications,
        education: nextEducation,
        experience: nextExperience,
      });
      if (data.success) {
        setProfile(data.data);
        setEducation(data.data?.education || nextEducation);
        setExperience(data.data?.experience || nextExperience);
        setCertifications(data.data?.certifications || nextCertifications);
        setEduDegree('');
        setEduInst('');
        setExpTitle('');
        setExpCompany('');
        setExpFile('');
        setCertName('');
        setCertIssuer('');
        setCertFile('');
        setSaveMsg('Profile updated successfully.');
        setIsEditingProfile(false);
      }
    } catch {
      setSaveMsg('Could not update profile.');
    }
  }

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveMsg('Generating secure S3 upload URL...');
    try {
      const { data } = await candidateApi.post('/storage/signed-upload', {
        category: 'resume',
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        sizeBytes: file.size || 1024,
      });
      const key = data?.data?.key;
      if (key) {
        const res = await candidateApi.post('/candidates/me/resumes', {
          s3Key: key,
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          sizeBytes: file.size || 1024,
        });
        setProfile(res.data?.data);
        setSaveMsg(`Resume "${file.name}" saved to version history.`);
      }
    } catch {
      setSaveMsg('Failed to upload resume (max 5 MB PDF/DOC/DOCX).');
    }
  }

  async function handleSavePrivacy(e: React.FormEvent) {
    e.preventDefault();
    setSaveMsg(null);
    try {
      await candidateApi.put('/candidates/me/privacy', privacy);
      setSaveMsg('Privacy & consent preferences saved.');
    } catch {
      setSaveMsg('Failed to update privacy settings.');
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    try {
      await candidateApi.post('/candidates/me/support-tickets', ticketForm);
      setTicketForm({ subject: '', category: 'profile', message: '' });
      setSaveMsg('Support ticket submitted.');
      loadAll();
    } catch {
      setSaveMsg('Could not submit support ticket.');
    }
  }

  async function handleCreatePrivacyRequest(e: React.FormEvent) {
    e.preventDefault();
    try {
      await candidateApi.post('/candidates/me/privacy-requests', prForm);
      setPrForm({ requestType: 'data_access', details: '' });
      setSaveMsg('Privacy request submitted.');
      loadAll();
    } catch {
      setSaveMsg('Could not submit privacy request.');
    }
  }

  async function handleRespondOffer(offerId: string, decision: 'accepted' | 'declined') {
    setSaveMsg(null);
    try {
      await candidateApi.patch(`/offers/${offerId}/respond`, { decision });
      setSaveMsg(`Offer ${decision}.`);
      loadAll();
    } catch {
      setSaveMsg('Could not update offer response.');
    }
  }

  async function handleDownloadResume(version: number) {
    try {
      const { data } = await candidateApi.get(`/candidates/me/resumes/${version}/download`);
      if (data?.data?.url) {
        window.open(data.data.url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setSaveMsg('Could not generate resume download URL.');
    }
  }

  useEffect(() => {
    if (!saveMsg) return;
    const t = setTimeout(() => setSaveMsg(null), 5000);
    return () => clearTimeout(t);
  }, [saveMsg]);

  async function handleDeleteResume(version: number) {
    try {
      await candidateApi.delete(`/candidates/me/resumes/${version}`);
      setSaveMsg('Resume removed.');
      loadAll();
    } catch {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              resumes: prev.resumes?.filter((r) => r.version !== version) ?? [],
            }
          : prev
      );
      setSaveMsg('Resume removed.');
    }
  }

  async function handleWithdrawApplication(applicationId: string) {
    setSaveMsg(null);
    try {
      await candidateApi.patch(`/applications/${applicationId}/withdraw`);
      setSaveMsg('Application withdrawn.');
      loadAll();
    } catch {
      setSaveMsg('Application cannot be withdrawn at this stage.');
    }
  }

  useEffect(() => {
    candidateApi
      .get('/payments/plans?audience=candidate')
      .then((res) => setCandidatePlans(Array.isArray(res.data?.data) ? res.data.data : []))
      .catch(() => setCandidatePlans([]));
  }, []);

  async function handleUpgradePlan(plan: { code: string; name: string; priceMonthlyINR: number; totalPriceINR?: number; validityDays?: number }) {
    const amount = Number(plan.totalPriceINR ?? plan.priceMonthlyINR ?? 299);
    try {
      const { data: cfgRes } = await candidateApi.get('/payments/razorpay/config');
      const keyId = cfgRes?.data?.keyId;
      if (!cfgRes?.data?.configured || !keyId) {
        setSaveMsg('Razorpay is not configured yet in backend/.env.');
        return;
      }
      const { data: orderRes } = await candidateApi.post('/payments/razorpay/order', {
        amountINR: amount,
        receipt: `cand_upg_${Date.now()}`.slice(0, 40),
        notes: { planCode: plan.code },
      });
      const rzpOrder = orderRes?.data;
      if (!rzpOrder?.id) {
        setSaveMsg('Could not initiate payment order.');
        return;
      }
      await openRazorpayCheckout({
        keyId,
        orderId: rzpOrder.id,
        amountPaise: rzpOrder.amount || Math.round(amount * 100),
        description: `${plan.name} (${plan.validityDays ?? 30} Days)`,
        prefill: { name: user?.fullName, email: user?.email },
        onSuccess: async (resp) => {
          await candidateApi.post('/payments/verify', {
            razorpayOrderId: resp.razorpay_order_id,
            razorpayPaymentId: resp.razorpay_payment_id,
            razorpaySignature: resp.razorpay_signature,
          });
          setSaveMsg(`Payment successful! Upgraded to ${plan.name}.`);
          loadAll();
        },
        onDismiss: () => setSaveMsg('Payment cancelled.'),
      });
    } catch {
      setSaveMsg('Could not initiate payment.');
    }
  }

  async function handleLogout() {
    try {
      await candidateApi.post('/auth/logout');
    } catch {
      // ignore
    }
    clearSession();
    navigate('/login');
  }

  const completionPct = profile?.completeness?.percentage ?? 0;
  const missingFields = profile?.completeness?.missingFields ?? [];

  const tabs = [
    { key: 'profile', label: 'Profile & Resume' },
    { key: 'recommended', label: `Recommended (${recommendedJobs.length})` },
    { key: 'applications', label: `Applications (${applications.length})` },
    { key: 'saved', label: `Saved (${savedJobs.length})` },
    { key: 'interviews', label: `Interviews (${interviews.length})` },
    { key: 'plans', label: 'Subscription Plans' },
    { key: 'notifications', label: `Notifications (${notifications.filter((n) => !n.isRead).length})` },
    { key: 'support', label: 'Support' },
    { key: 'privacy', label: 'Privacy & Consent' },
  ] as const;

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-[#F7F8F6] text-[#151515]">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between overflow-y-auto border-r border-[#E2E6E3] bg-white p-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex">
        <div>
          <div className="flex justify-center px-2 pb-6">
            <img
              src="/essprout-logo.jpg"
              alt="Essprout Technologies Pvt Ltd"
              className="h-24 w-auto object-contain"
            />
          </div>
          <nav className="space-y-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                  tab === t.key
                    ? 'bg-[#056B3C] text-white'
                    : 'text-[#151515] hover:bg-[#F7F8F6] hover:text-[#056B3C]'
                }`}
              >
                <span>{t.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="mt-6 w-full rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#151515] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
        >
          Logout
        </button>
      </aside>

      <div className="min-w-0 flex-1 overflow-x-clip">
        {/* Compact mobile top header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#E2E6E3] bg-white px-4 py-3 md:hidden">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <img
              src="/essprout-logo.jpg"
              alt="ESSPROUT"
              className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain"
            />
            <span className="truncate font-serif text-base font-bold text-[#151515]">
              ESSPROUT
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/jobs"
              className="inline-flex h-9 items-center whitespace-nowrap rounded-lg bg-[#056B3C] px-3 text-xs font-semibold text-white hover:bg-[#079B55]"
            >
              Browse Jobs
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#151515] hover:bg-[#F7F8F6]"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="sticky top-[57px] z-20 border-b border-[#E2E6E3] bg-white p-3 shadow-md md:hidden">
            <nav className="grid grid-cols-1 gap-1">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setTab(t.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                    tab === t.key
                      ? 'bg-[#056B3C] text-white'
                      : 'text-[#151515] hover:bg-[#F7F8F6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </nav>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6E3] bg-white px-4 py-4 sm:gap-4 sm:px-6 sm:py-5 md:px-8">
          <div className="min-w-0">
            <h1 className="font-serif text-xl font-bold sm:text-2xl md:text-3xl">
              Candidate Dashboard
            </h1>
            <p className="mt-0.5 text-xs text-[#5C6460] sm:text-sm">
              Welcome, {user?.fullName}. Job applications on Essprout are always 100% free.
            </p>
          </div>
          <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto sm:shrink-0 sm:gap-4">
            <div className="min-w-0 flex-1 sm:min-w-[160px] sm:flex-none">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-[#5C6460]">Profile strength</span>
                <span className="font-bold text-[#056B3C]">{completionPct}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E6E3]">
                <div
                  className="h-full rounded-full bg-[#079B55]"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
            <Link
              to="/jobs"
              className="hidden min-h-[40px] items-center whitespace-nowrap rounded-lg bg-[#056B3C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#079B55] md:inline-flex"
            >
              Browse Jobs
            </Link>
          </div>
        </div>

        <div className="p-3 sm:p-6 md:p-8">

        {/* Quick current-section pill on mobile */}
        <div className="mb-3 flex items-center justify-between rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2.5 text-xs md:hidden">
          <span className="text-[#5C6460]">Section</span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 font-semibold text-[#056B3C]"
          >
            <span>{tabs.find((t) => t.key === tab)?.label || 'Menu'}</span>
            {mobileMenuOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {saveMsg && (
          <div className="mt-4 rounded-xl border border-[#079B55]/30 bg-[#E6F5ED] px-4 py-3 text-sm text-[#056B3C]">
            {saveMsg}
          </div>
        )}

        {loading ? (
          <p className="mt-8 text-sm text-[#5C6460]">Loading dashboard...</p>
        ) : error ? (
          <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : (
          <div className="mt-6">
            {tab === 'profile' && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-serif text-lg font-bold">Quick Start with Your Resume</h2>
                      <p className="mt-0.5 text-xs text-[#5C6460]">
                        Upload a PDF or DOCX to auto-fill your headline, skills, and experience.
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E6F5ED] px-3 py-1 text-xs font-semibold text-[#056B3C]">
                      {completionPct}% Complete
                    </span>
                  </div>
                  {(profile?.resumes?.length ?? 0) === 0 ? (
                    <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#079B55]/35 bg-[#F2F9F5] px-6 py-8 text-center transition hover:border-[#079B55]">
                      <span className="text-sm font-semibold text-[#151515]">
                        Drop your resume here or click to browse
                      </span>
                      <span className="mt-1 text-xs text-[#5C6460]">
                        Supports PDF and DOCX up to 5 MB
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={handleResumeUpload}
                        className="hidden"
                      />
                    </label>
                  ) : (
                    <div className="mt-4">
                      {profile?.resumes?.slice(-1).map((r) => (
                        <div
                          key={r.version}
                          className="flex flex-col gap-3 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-[#151515]">{r.fileName}</p>
                            <p className="mt-0.5 text-[11px] text-[#5C6460]">
                              {formatDateTimeIST(r.uploadedAt)}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleDownloadResume(r.version)}
                              className="rounded-lg border border-[#079B55] bg-white px-3 py-1.5 font-semibold text-[#079B55] hover:bg-[#E6F5ED]"
                            >
                              Download
                            </button>
                            <label className="cursor-pointer rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 font-semibold text-[#151515] hover:bg-[#F7F8F6]">
                              Replace
                              <input
                                type="file"
                                accept=".pdf,.doc,.docx"
                                onChange={handleResumeUpload}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => handleDeleteResume(r.version)}
                              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-600 hover:bg-red-50"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {!isEditingProfile ? (
                  <div className="space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-serif text-xl font-bold">Profile Details</h2>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="whitespace-nowrap rounded-full bg-[#E6F5ED] px-3 py-1 text-xs font-semibold text-[#056B3C]">
                          {completionPct}% Complete
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsEditingProfile(true)}
                          className="rounded-lg border border-[#079B55] px-3 py-1 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED]"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2 sm:gap-4">
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Headline</p>
                        <p className="mt-0.5 font-medium text-[#151515]">{headline || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Skills</p>
                        <p className="mt-0.5 text-[#151515]">{skillsText || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Years of Experience</p>
                        <p className="mt-0.5 text-[#151515]">{experienceYears} yrs</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Qualification</p>
                        <p className="mt-0.5 text-[#151515]">{qualification || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Current City</p>
                        <p className="mt-0.5 text-[#151515]">{currentCity || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Preferred Cities</p>
                        <p className="mt-0.5 text-[#151515]">{preferredText || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Expected CTC (INR)</p>
                        <p className="mt-0.5 text-[#151515]">
                          {parseIndianNumberInput(expectedSalaryText) === undefined
                            ? '—'
                            : `₹${parseIndianNumberInput(expectedSalaryText)!.toLocaleString('en-IN')}`}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#5C6460]">Notice Period</p>
                        <p className="mt-0.5 text-[#151515]">{noticePeriodDays} days</p>
                      </div>
                      <div className="sm:col-span-2">
                        <p className="text-xs font-medium text-[#5C6460]">Languages</p>
                        <p className="mt-0.5 text-[#151515]">{languagesText || '—'}</p>
                      </div>
                    </div>
                    <div className="space-y-2 border-t border-[#E2E6E3] pt-3 text-xs">
                      <p className="font-semibold">Education ({education.length})</p>
                      {education.length === 0 ? (
                        <p className="text-[#5C6460]">No education added yet.</p>
                      ) : (
                        <ul className="space-y-1">
                          {education.map((ed, idx) => (
                            <li key={idx} className="text-[#151515]">
                              <span className="font-medium">{ed.degree}</span> — {ed.institution}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="space-y-2 border-t border-[#E2E6E3] pt-3 text-xs">
                      <p className="font-semibold">Work Experience ({experience.length})</p>
                      {experience.length === 0 ? (
                        <p className="text-[#5C6460]">No work experience added yet.</p>
                      ) : (
                        <ul className="space-y-1">
                          {experience.map((ex, idx) => (
                            <li key={idx} className="text-[#151515]">
                              <span className="font-medium">{ex.title}</span> — {ex.company}
                              {ex.fileName ? ` (${ex.fileName})` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="space-y-2 border-t border-[#E2E6E3] pt-3 text-xs">
                      <p className="font-semibold">Certifications ({certifications.length})</p>
                      {certifications.length === 0 ? (
                        <p className="text-[#5C6460]">No certifications added yet.</p>
                      ) : (
                        <ul className="space-y-1">
                          {certifications.map((c, idx) => (
                            <li key={idx} className="text-[#151515]">
                              <span className="font-medium">{c.name}</span>
                              {c.issuer ? ` — ${c.issuer}` : ''}
                              {c.fileName ? ` (${c.fileName})` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : (
                <form
                  onSubmit={handleProfileSave}
                  className="min-w-0 space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-serif text-xl font-bold">Profile Details</h2>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E6F5ED] px-3 py-1 text-xs font-semibold text-[#056B3C]">
                      {completionPct}% Complete
                    </span>
                  </div>
                  {missingFields.length > 0 && (
                    <p className="text-xs leading-relaxed text-[#5C6460]">
                      Recommended missing fields: {missingFields.join(', ')}
                    </p>
                  )}
                  <div className="space-y-1">
                    <label htmlFor="profile-headline" className="block text-xs font-medium text-[#5C6460]">
                      Headline
                    </label>
                    <input
                      id="profile-headline"
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="e.g., Full-Stack Engineer"
                      className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="profile-skills" className="block text-xs font-medium text-[#5C6460]">
                      Skills (comma separated)
                    </label>
                    <input
                      id="profile-skills"
                      value={skillsText}
                      onChange={(e) => setSkillsText(e.target.value)}
                      placeholder="e.g., React, Node.js, SQL"
                      className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="profile-exp-years" className="block text-xs font-medium text-[#5C6460]">
                        Years of Experience
                      </label>
                      <input
                        id="profile-exp-years"
                        type="number"
                        min={0}
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(Number(e.target.value))}
                        placeholder="0"
                        className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="profile-qualification" className="block text-xs font-medium text-[#5C6460]">
                        Qualification
                      </label>
                      <input
                        id="profile-qualification"
                        value={qualification}
                        onChange={(e) => setQualification(e.target.value)}
                        placeholder="e.g., B.Tech, MBA"
                        className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="profile-current-city" className="block text-xs font-medium text-[#5C6460]">
                        Current City
                      </label>
                      <input
                        id="profile-current-city"
                        value={currentCity}
                        onChange={(e) => setCurrentCity(e.target.value)}
                        placeholder="e.g., Bengaluru"
                        className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="profile-preferred-cities" className="block text-xs font-medium text-[#5C6460]">
                      Preferred Cities
                    </label>
                    <input
                      id="profile-preferred-cities"
                      value={preferredText}
                      onChange={(e) => setPreferredText(e.target.value)}
                      placeholder="e.g., Bengaluru, Pune, Chennai"
                      className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="profile-expected-ctc" className="block text-xs font-medium text-[#5C6460]">
                        Expected CTC (INR)
                      </label>
                      <input
                        id="profile-expected-ctc"
                        type="text"
                        inputMode="numeric"
                        value={expectedSalaryText}
                        onChange={(e) =>
                          setExpectedSalaryText(formatIndianNumberInput(e.target.value))
                        }
                        placeholder="e.g., 6,00,000"
                        className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="profile-notice-period" className="block text-xs font-medium text-[#5C6460]">
                        Notice Period (Days)
                      </label>
                      <input
                        id="profile-notice-period"
                        type="number"
                        min={0}
                        value={noticePeriodDays}
                        onChange={(e) => setNoticePeriodDays(Number(e.target.value))}
                        placeholder="e.g., 30"
                        className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="profile-languages" className="block text-xs font-medium text-[#5C6460]">
                        Languages
                      </label>
                      <input
                        id="profile-languages"
                        value={languagesText}
                        onChange={(e) => setLanguagesText(e.target.value)}
                        placeholder="e.g., English, Hindi"
                        className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 space-y-2 border-t border-[#E2E6E3] pt-3">
                    <p className="text-xs font-semibold">Education ({education.length})</p>
                    {education.length > 0 && (
                      <ul className="space-y-1">
                        {education.map((ed, idx) => (
                          <li key={`${ed.degree}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F8F6] px-2.5 py-1.5 text-xs">
                            <span className="min-w-0 truncate"><span className="font-medium text-[#151515]">{ed.degree}</span> — <span className="text-[#5C6460]">{ed.institution}</span></span>
                            <button type="button" onClick={() => setEducation(education.filter((_, i) => i !== idx))} className="shrink-0 text-[11px] font-semibold text-red-600 hover:underline">Remove</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <input value={eduDegree} onChange={(e) => setEduDegree(e.target.value)} placeholder="Degree" className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#079B55] focus:outline-none" />
                      <input value={eduInst} onChange={(e) => setEduInst(e.target.value)} placeholder="Institution" className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#079B55] focus:outline-none" />
                      <button type="button" onClick={() => { if (eduDegree.trim() && eduInst.trim()) { setEducation([...education, { degree: eduDegree.trim(), institution: eduInst.trim() }]); setEduDegree(''); setEduInst(''); } }} className="w-full rounded-lg border border-[#079B55] px-4 py-2 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED] sm:w-auto">Add</button>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-2 border-t border-[#E2E6E3] pt-3">
                    <p className="text-xs font-semibold">Work Experience ({experience.length})</p>
                    {experience.length > 0 && (
                      <ul className="space-y-1">
                        {experience.map((ex, idx) => (
                          <li key={`${ex.title}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F8F6] px-2.5 py-1.5 text-xs">
                            <span className="min-w-0 truncate"><span className="font-medium text-[#151515]">{ex.title}</span> — <span className="text-[#5C6460]">{ex.company}</span></span>
                            <button type="button" onClick={() => setExperience(experience.filter((_, i) => i !== idx))} className="shrink-0 text-[11px] font-semibold text-red-600 hover:underline">Remove</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                      <input value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="Role Title" className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#079B55] focus:outline-none" />
                      <input value={expCompany} onChange={(e) => setExpCompany(e.target.value)} placeholder="Company" className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#079B55] focus:outline-none" />
                      <div className="flex gap-2 sm:contents">
                        <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2 text-xs font-medium text-[#5C6460] hover:border-[#079B55] hover:text-[#079B55] sm:flex-none">
                          <span className="max-w-[110px] truncate">{expFile || 'Upload'}</span>
                          <input
                            type="file"
                            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) => setExpFile(e.target.files?.[0]?.name || '')}
                          />
                        </label>
                        <button type="button" onClick={() => { if (expTitle.trim() && expCompany.trim()) { setExperience([...experience, { title: expTitle.trim(), company: expCompany.trim(), startDate: new Date().toISOString(), fileName: expFile || undefined }]); setExpTitle(''); setExpCompany(''); setExpFile(''); } }} className="flex-1 rounded-lg border border-[#079B55] px-4 py-2 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED] sm:flex-none">Add</button>
                      </div>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-2 border-t border-[#E2E6E3] pt-3">
                    <p className="text-xs font-semibold">Certifications ({certifications.length})</p>
                    {certifications.length > 0 && (
                      <ul className="space-y-1">
                        {certifications.map((c, idx) => (
                          <li key={`${c.name}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F8F6] px-2.5 py-1.5 text-xs">
                            <span className="min-w-0 truncate"><span className="font-medium text-[#151515]">{c.name}</span>{c.issuer ? ` — ${c.issuer}` : ''}</span>
                            <button type="button" onClick={() => setCertifications(certifications.filter((_, i) => i !== idx))} className="shrink-0 text-[11px] font-semibold text-red-600 hover:underline">Remove</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                      <input value={certName} onChange={(e) => setCertName(e.target.value)} placeholder="Certification Name" className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#079B55] focus:outline-none" />
                      <input value={certIssuer} onChange={(e) => setCertIssuer(e.target.value)} placeholder="Issuer" className="w-full min-w-0 rounded-lg border border-[#E2E6E3] px-3 py-2 text-xs focus:border-[#079B55] focus:outline-none" />
                      <div className="flex gap-2 sm:contents">
                        <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2 text-xs font-medium text-[#5C6460] hover:border-[#079B55] hover:text-[#079B55] sm:flex-none">
                          <span className="max-w-[110px] truncate">{certFile || 'Upload'}</span>
                          <input
                            type="file"
                            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) => setCertFile(e.target.files?.[0]?.name || '')}
                          />
                        </label>
                        <button type="button" onClick={() => { if (certName.trim()) { setCertifications([...certifications, { name: certName.trim(), issuer: certIssuer.trim() || undefined, fileName: certFile || undefined }]); setCertName(''); setCertIssuer(''); setCertFile(''); } }} className="flex-1 rounded-lg border border-[#079B55] px-4 py-2 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED] sm:flex-none">Add</button>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="rounded-lg bg-[#079B55] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#056B3C]"
                    >
                      Save Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(false)}
                      className="rounded-lg border border-[#E2E6E3] px-4 py-2.5 text-sm font-medium text-[#5C6460] hover:border-[#151515]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
                )}
              </div>
            )}

            {tab === 'recommended' && (() => {
              const activeApp = applications.find(
                (a) => !['withdrawn', 'rejected'].includes(a.status)
              );
              const activeJobId = activeApp?.jobId?._id;
              return (
              <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-bold">Recommended Jobs for You</h2>
                  <Link to="/jobs" className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#079B55] hover:underline">
                    View All Jobs →
                  </Link>
                </div>
                {recommendedJobs.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5C6460]">No recommendations yet. Update your skills and preferred cities.</p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {recommendedJobs.map((j) => {
                      const isThisApplied = activeJobId && String(activeJobId) === String(j._id);
                      const hasOtherActive = Boolean(activeApp) && !isThisApplied;
                      return (
                        <div
                          key={j._id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E6E3] p-3.5 text-sm sm:p-4"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-[#151515]">{j.title}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-[#5C6460]">
                              {j.companyId?.name || 'Employer'} • {j.location} • {j.jobType}
                            </p>
                          </div>
                          {isThisApplied ? (
                            <span className="shrink-0 self-center whitespace-nowrap rounded-lg bg-[#E6F5ED] px-3 py-2 text-xs font-semibold text-[#056B3C]">
                              Already Applied
                            </span>
                          ) : hasOtherActive ? (
                            <button
                              type="button"
                              onClick={() => setTab('applications')}
                              className="shrink-0 self-center whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2 text-xs font-semibold text-[#5C6460] hover:border-[#079B55] hover:text-[#056B3C]"
                            >
                              Active App
                            </button>
                          ) : (
                            <Link
                              to={`/jobs?q=${encodeURIComponent(j.title)}`}
                              className="shrink-0 self-center whitespace-nowrap rounded-lg bg-[#079B55] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#056B3C]"
                            >
                              Apply Free
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              );
            })()}

            {tab === 'applications' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
                  <h2 className="font-serif text-xl font-bold">My Applications &amp; Status Timeline</h2>
                  <p className="mt-0.5 text-xs text-[#5C6460]">
                    Track all your applied jobs and real-time HR status updates.
                  </p>
                </div>
                {applications.length === 0 ? (
                  <div className="rounded-2xl border border-[#E2E6E3] bg-white p-12 text-center">
                    <p className="font-serif text-lg font-bold text-[#151515]">No applications submitted yet</p>
                    <p className="mt-1 text-xs text-[#5C6460]">
                      Discover verified openings and apply for free.
                    </p>
                    <Link
                      to="/jobs"
                      className="mt-4 inline-block rounded-xl bg-[#079B55] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#056B3C]"
                    >
                      Explore Jobs
                    </Link>
                  </div>
                ) : (
                  <div className="grid gap-5 md:grid-cols-2">
                    {applications.map((a) => {
                      const statusStyle =
                        a.status === 'selected' || a.status === 'joined'
                          ? 'bg-emerald-50 text-emerald-700'
                          : a.status === 'rejected' || a.status === 'withdrawn'
                          ? 'bg-red-50 text-red-700'
                          : a.status === 'shortlisted' || a.status === 'interview_scheduled'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-[#E6F5ED] text-[#056B3C]';
                      const logo = (a.companyId as { logoUrl?: string } | undefined)?.logoUrl;
                      const isHot = (a.jobId as { classification?: string } | undefined)?.classification === 'hot';
                      return (
                        <div
                          key={a._id}
                          className="flex h-full flex-col justify-between rounded-2xl border border-[#E2E6E3] bg-white p-5 shadow-sm transition hover:border-[#079B55]/50 hover:shadow-md"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] text-sm font-bold text-[#079B55]">
                                  {logo ? (
                                    <img src={logo} alt={a.companyId?.name} className="h-full w-full object-contain p-0.5" />
                                  ) : (
                                    (a.companyId?.name || 'C').charAt(0).toUpperCase()
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <h3 className="truncate font-serif text-lg font-bold text-[#151515]">
                                    {a.jobId?.title || 'Job Opening'}
                                  </h3>
                                  <p className="truncate text-xs text-[#5C6460]">
                                    {a.companyId?.name || 'Verified Employer'}
                                  </p>
                                </div>
                              </div>
                              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${statusStyle}`}>
                                {a.status.replace(/_/g, ' ')}
                              </span>
                            </div>

                            <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-[#5C6460]">
                              <span className="rounded-lg bg-[#F7F8F6] px-2.5 py-1">{a.jobId?.location || 'India'}</span>
                              {(a.jobId as { jobType?: string } | undefined)?.jobType && (
                                <span className="rounded-lg bg-[#F7F8F6] px-2.5 py-1">
                                  {(a.jobId as { jobType?: string }).jobType}
                                </span>
                              )}
                              <span
                                className={`rounded-lg px-2.5 py-1 font-semibold ${
                                  isHot ? 'bg-amber-50 text-amber-700' : 'bg-[#F7F8F6] text-[#5C6460]'
                                }`}
                              >
                                {isHot ? 'Hot Job' : 'Normal Job'}
                              </span>
                            </div>

                            <div className="mt-3 space-y-1 text-xs text-[#5C6460]">
                              <p>Applied: <span className="font-medium text-[#151515]">{formatDate(a.createdAt)}</span></p>
                              <p>Application ID: <span className="font-mono text-[11px] text-[#151515]">{a._id.slice(-8).toUpperCase()}</span></p>
                            </div>
                            {a.status === 'rejected' && (() => {
                              const reason =
                                a.rejectionReason?.trim() ||
                                a.history
                                  ?.slice()
                                  .reverse()
                                  .find((h) => h.status === 'rejected' && h.reason?.trim())
                                  ?.reason?.trim();
                              if (!reason) return null;
                              return (
                                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                                  <p className="font-semibold text-red-800">Rejection Reason</p>
                                  <p className="mt-0.5 leading-relaxed">{reason}</p>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6E3] pt-3">
                            <button
                              type="button"
                              onClick={() => setSelectedApp(a)}
                              className="rounded-lg bg-[#079B55] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#056B3C]"
                            >
                              View Details
                            </button>
                            {!['withdrawn', 'rejected', 'joined'].includes(a.status) && (
                              <button
                                type="button"
                                onClick={() => handleWithdrawApplication(a._id)}
                                className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                              >
                                Withdraw
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'saved' && (
              <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
                <h2 className="font-serif text-xl font-bold">Saved Jobs</h2>
                {savedJobs.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5C6460]">No saved jobs yet.</p>
                ) : (
                  <div className="mt-4 space-y-2">
                    {savedJobs.map((j) => (
                      <div key={j._id} className="flex justify-between rounded-xl border border-[#E2E6E3] p-4 text-sm">
                        <span className="font-semibold">{j.title}</span>
                        <span className="text-xs text-[#5C6460]">{j.location} • {j.jobType}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'interviews' && (
              <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                <h2 className="font-serif text-xl font-bold">Interview Calendar (IST)</h2>
                {interviews.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5C6460]">No interviews scheduled yet.</p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {interviews.map((i) => {
                      const s = String(i.status || '').toLowerCase();
                      const badgeCls =
                        s === 'completed'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : s === 'cancelled' || s === 'canceled' || s === 'no_show'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : s === 'scheduled' || s === 'rescheduled'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200';
                      return (
                        <div
                          key={i._id}
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#E2E6E3] p-3.5 text-sm sm:p-4"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-[#151515]">{i.jobId?.title}</p>
                            <p className="mt-0.5 text-xs text-[#5C6460]">
                              {i.companyId?.name} • {formatDateTimeIST(i.scheduledAt)}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${badgeCls}`}
                          >
                            {String(i.status || '').replace(/_/g, ' ')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'offers' && (
              <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
                <h2 className="font-serif text-xl font-bold">Placement Offers</h2>
                {offers.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5C6460]">No placement offers yet.</p>
                ) : (
                  <div className="mt-4 space-y-2">
                    {offers.map((o) => (
                      <div key={o._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E6E3] p-4 text-sm">
                        <div>
                          <p className="font-semibold">{o.companyId?.name || o.clientId?.companyName || 'Offer'}</p>
                          <p className="text-xs text-[#5C6460]">Joining: {formatDate(o.joiningDate)} • Status: <strong className="capitalize">{o.status}</strong></p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-[#056B3C]">{formatINR(o.offeredCTCINR)}</span>
                          {o.status === 'released' && (
                            <>
                              <button type="button" onClick={() => handleRespondOffer(o._id, 'accepted')} className="rounded-lg bg-[#079B55] px-3 py-1 text-xs font-semibold text-white">Accept</button>
                              <button type="button" onClick={() => handleRespondOffer(o._id, 'declined')} className="rounded-lg border border-red-300 px-3 py-1 text-xs font-semibold text-red-700">Decline</button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'plans' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-xl font-bold">Subscription Plans</h2>
                      <p className="mt-0.5 text-xs text-[#5C6460]">
                        Current Plan:{' '}
                        <span className="font-semibold text-[#056B3C]">
                          {profile?.isPremium ? 'Premium Plan – Active' : 'Free Plan – Active'}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
                <div className="grid gap-6 md:grid-cols-2">
                  {candidatePlans.map((plan) => {
                    const price = Number(plan.totalPriceINR ?? plan.priceMonthlyINR ?? 0);
                    const isFree = price === 0;
                    const isCurrent = isFree ? !profile?.isPremium : Boolean(profile?.isPremium);
                    return (
                      <div
                        key={plan.code}
                        className={`flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-sm ${
                          !isFree ? 'border-2 border-[#079B55]' : 'border-[#E2E6E3]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <h3 className="font-serif text-2xl font-bold">{plan.name}</h3>
                            {isCurrent && (
                              <span className="rounded-full bg-[#E6F5ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#056B3C]">
                                Active
                              </span>
                            )}
                          </div>
                          <p className="mt-3 text-3xl font-bold">{formatINR(price)}</p>
                          {!isFree && (
                            <p className="mt-0.5 text-xs text-[#056B3C]">
                              Validity: {plan.validityDays ?? 30} Days
                            </p>
                          )}
                          {Array.isArray(plan.features) && plan.features.length > 0 && (
                            <ul className="mt-4 space-y-2 text-xs">
                              {plan.features.map((f) => (
                                <li key={f} className="flex items-start gap-2">
                                  <span className="text-[#079B55]">✓</span>
                                  <span>{f}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isCurrent}
                          onClick={() => handleUpgradePlan(plan)}
                          className="mt-6 w-full rounded-xl bg-[#079B55] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#056B3C] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isCurrent
                            ? 'Current Plan'
                            : isFree
                            ? 'Free Plan'
                            : 'Upgrade'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-bold">Notifications</h2>
                  {notifications.some((n) => !n.isRead) && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
                        candidateApi.patch('/notifications/read-all').catch(() => {});
                      }}
                      className="rounded-lg border border-[#E2E6E3] px-3 py-1 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED]"
                    >
                      Mark All as Read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="mt-3 text-sm text-[#5C6460]">No notifications yet.</p>
                ) : (
                  <div className="mt-4 space-y-2">
                    {notifications.map((n) => {
                      const isOpen = openedNotificationId === n._id;
                      const isRead = Boolean(n.isRead);
                      const handleMarkRead = () => {
                        setNotifications((prev) =>
                          prev.map((item) => (item._id === n._id ? { ...item, isRead: true } : item))
                        );
                        candidateApi.patch(`/notifications/${n._id}/read`).catch(() => {});
                      };
                      return (
                        <div
                          key={n._id}
                          onClick={() => setOpenedNotificationId(isOpen ? null : n._id)}
                          className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                            isRead ? 'border-[#E2E6E3] bg-white' : 'border-[#079B55]/30 bg-[#E6F5ED]/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#151515]">
                                {!isRead && (
                                  <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#079B55]" />
                                )}
                                {n.title}
                              </p>
                              <p className={`mt-0.5 text-[#5C6460] ${isOpen ? 'whitespace-pre-line' : 'truncate'}`}>
                                {n.message}
                              </p>
                              <p className="mt-1 text-[11px] text-[#5C6460]">
                                {formatDateTimeIST(n.createdAt)}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {isRead ? (
                                <span className="rounded-full bg-[#F7F8F6] px-2 py-0.5 text-[11px] font-medium text-[#5C6460]">
                                  Read
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMarkRead();
                                  }}
                                  className="rounded-lg border border-[#079B55] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#079B55] hover:bg-[#E6F5ED]"
                                >
                                  Mark as Read
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'support' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <form onSubmit={handleCreateTicket} className="space-y-3 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                  <div>
                    <h2 className="font-serif text-xl font-bold">Raise Support Ticket</h2>
                    <p className="mt-0.5 text-xs text-[#5C6460]">
                      Report an issue with your profile, applications, or account. Our team responds right here.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#5C6460]">Category</label>
                    <select
                      value={ticketForm.category}
                      onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                      className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    >
                      <option value="profile">Profile &amp; Resume</option>
                      <option value="application">Job Applications</option>
                      <option value="technical">Technical Issue</option>
                      <option value="billing">Payments &amp; Services</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <input
                    required
                    placeholder="Subject"
                    value={ticketForm.subject}
                    onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                    className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                  />
                  <textarea
                    required
                    rows={3}
                    placeholder="Describe your issue..."
                    value={ticketForm.message}
                    onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                    className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                  />
                  <button type="submit" className="rounded-lg bg-[#079B55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#056B3C]">
                    Submit Ticket
                  </button>
                </form>
                <div className="rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-xl font-bold">My Tickets</h2>
                      <p className="mt-0.5 text-xs text-[#5C6460]">
                        Select a ticket to view details and any replies from support.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={refreshSupportTickets}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[#E2E6E3] px-3 py-1.5 text-xs font-semibold text-[#056B3C] hover:border-[#079B55] hover:bg-[#E6F5ED]"
                    >
                      Refresh
                    </button>
                  </div>
                  {tickets.length === 0 ? (
                    <p className="mt-4 text-sm text-[#5C6460]">No support tickets yet.</p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {tickets.map((t) => {
                        const isExpanded = openedTicketId === t._id;
                        const visibleReplies = (t.messages || []).filter((m) => !m.isInternal);
                        const adminReplyCount = visibleReplies.filter(
                          (m) => String(m.senderRole || '').toLowerCase() !== 'candidate'
                        ).length;
                        const statusCls =
                          t.status === 'resolved' || t.status === 'closed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : t.status === 'in_progress'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200';
                        return (
                          <div
                            key={t._id}
                            className={`overflow-hidden rounded-xl border transition ${
                              isExpanded ? 'border-[#079B55]/40 bg-[#F7F8F6]' : 'border-[#E2E6E3] bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setOpenedTicketId(isExpanded ? null : t._id)}
                              className="flex w-full items-center justify-between gap-2 p-3 text-left text-xs hover:bg-[#F7F8F6]"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-[#151515]">{t.subject}</p>
                                <p className="mt-0.5 text-[11px] text-[#5C6460]">
                                  {t.ticketId ? `${t.ticketId} • ` : ''}
                                  <span className="capitalize">{t.category}</span> • {formatDate(t.createdAt)}
                                </p>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                                {visibleReplies.length > 0 && (
                                  <span className="whitespace-nowrap rounded-full border border-[#079B55]/25 bg-[#E6F5ED] px-2 py-0.5 text-[10px] font-semibold text-[#056B3C]">
                                    {adminReplyCount > 0
                                      ? `${adminReplyCount} ${adminReplyCount === 1 ? 'Admin Reply' : 'Admin Replies'}`
                                      : `${visibleReplies.length} ${visibleReplies.length === 1 ? 'Reply' : 'Replies'}`}
                                  </span>
                                )}
                                <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${statusCls}`}>
                                  {t.status.replace(/_/g, ' ')}
                                </span>
                                <span className="inline-flex items-center gap-0.5 font-semibold text-[#079B55]">
                                  {isExpanded ? 'Hide' : 'View'}
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </span>
                              </div>
                            </button>
                            {isExpanded && (
                              <div className="space-y-3 border-t border-[#E2E6E3] bg-white p-3 text-xs">
                                <div>
                                  <p className="text-[11px] font-semibold text-[#5C6460]">Issue Details</p>
                                  <p className="mt-1 whitespace-pre-line text-[#151515]">
                                    {t.message || 'No additional description provided.'}
                                  </p>
                                </div>
                                {visibleReplies.length > 0 ? (
                                  <div className="space-y-2 border-t border-[#E2E6E3] pt-2.5">
                                    <p className="text-[11px] font-semibold text-[#5C6460]">Conversation ({visibleReplies.length})</p>
                                    {visibleReplies.map((m, idx) => {
                                      const isAdmin = String(m.senderRole || '').toLowerCase() !== 'candidate';
                                      return (
                                        <div
                                          key={idx}
                                          className={`rounded-lg p-2.5 ${
                                            isAdmin
                                              ? 'border border-[#079B55]/25 bg-[#E6F5ED]/60'
                                              : 'border border-[#E2E6E3] bg-[#F7F8F6]'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <p className="text-[11px] font-semibold text-[#056B3C]">
                                              {isAdmin ? m.senderName || 'Support Team' : m.senderName || 'You'}
                                              {isAdmin && (
                                                <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#056B3C]">
                                                  Admin Reply
                                                </span>
                                              )}
                                            </p>
                                            {m.createdAt ? (
                                              <span className="text-[10px] text-[#5C6460]">
                                                {formatDateTimeIST(m.createdAt)}
                                              </span>
                                            ) : null}
                                          </div>
                                          <p className="mt-1 whitespace-pre-line text-[#151515]">{m.message}</p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p className="border-t border-[#E2E6E3] pt-2 text-[11px] text-[#5C6460]">
                                    No replies yet. Our support team will update this ticket shortly.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'privacy' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <form onSubmit={handleSavePrivacy} className="space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                  <div>
                    <h2 className="font-serif text-xl font-bold">Privacy &amp; Consent Settings</h2>
                    <p className="mt-1 text-xs text-[#5C6460]">
                      Control who can view your candidate profile and how ESSPROUT contacts you about jobs.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#151515]">Profile Visibility</label>
                    <p className="mt-0.5 text-[11px] text-[#5C6460]">
                      Choose whether verified employers can discover your profile or only see it when you apply.
                    </p>
                    <select
                      value={privacy.profileVisibility}
                      onChange={(e) =>
                        setPrivacy({
                          ...privacy,
                          profileVisibility: e.target.value as 'public' | 'employers_only' | 'private',
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    >
                      <option value="employers_only">Employers Only (Recommended)</option>
                      <option value="public">Public</option>
                      <option value="private">Private (Only on direct application)</option>
                    </select>
                  </div>
                  <label className="flex items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={privacy.managedRecruitmentConsent}
                      onChange={(e) =>
                        setPrivacy({ ...privacy, managedRecruitmentConsent: e.target.checked })
                      }
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium text-[#151515]">Managed recruitment matching</span>
                      <span className="block text-[11px] text-[#5C6460]">
                        Allow ESSPROUT recruiters to share your profile with relevant verified hiring partners.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={privacy.communicationConsent}
                      onChange={(e) =>
                        setPrivacy({ ...privacy, communicationConsent: e.target.checked })
                      }
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium text-[#151515]">Job &amp; interview alerts</span>
                      <span className="block text-[11px] text-[#5C6460]">
                        Receive application updates and interview reminders via Email or SMS.
                      </span>
                    </span>
                  </label>
                  <button type="submit" className="rounded-lg bg-[#079B55] px-5 py-2 text-xs font-semibold text-white hover:bg-[#056B3C]">
                    Save Privacy Settings
                  </button>
                </form>

                <form onSubmit={handleCreatePrivacyRequest} className="space-y-3 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-6">
                  <div>
                    <h2 className="font-serif text-xl font-bold">Data Access / Correction / Deletion</h2>
                    <p className="mt-1 text-xs text-[#5C6460]">
                      Use this form to request a copy of your account data, ask our team to fix personal details, or permanently delete your account.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#151515]">Request Type</label>
                    <select
                      value={prForm.requestType}
                      onChange={(e) => setPrForm({ ...prForm, requestType: e.target.value })}
                      className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    >
                      <option value="data_access">Request Data Export (Download copy of my data)</option>
                      <option value="correction">Request Data Correction (Fix incorrect details)</option>
                      <option value="deletion">Request Account Deletion (Remove my account)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#151515]">Details</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Explain what data you want to export, update, or delete..."
                      value={prForm.details}
                      onChange={(e) => setPrForm({ ...prForm, details: e.target.value })}
                      className="w-full rounded-lg border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#079B55] focus:outline-none"
                    />
                  </div>
                  <button type="submit" className="rounded-lg border border-[#079B55] px-4 py-2 text-xs font-semibold text-[#079B55] hover:bg-[#E6F5ED]">
                    Submit Privacy Request
                  </button>
                  {privacyRequests.length > 0 && (
                    <div className="space-y-1.5 border-t border-[#E2E6E3] pt-3 text-xs">
                      <p className="font-semibold text-[#151515]">Recent Requests</p>
                      {privacyRequests.slice(0, 3).map((pr) => (
                        <div key={pr._id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F8F6] px-2.5 py-1.5">
                          <span className="capitalize text-[#5C6460]">
                            {pr.requestType.replace(/_/g, ' ')} • {formatDate(pr.createdAt)}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold capitalize text-[#056B3C]">
                            {pr.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      {selectedApp && (() => {
        const isActive = !['withdrawn', 'rejected'].includes(selectedApp.status);
        const snap = selectedApp.applicantSnapshot || {};
        const add = selectedApp.additionalDetails || {};
        const answers = Array.isArray(selectedApp.questionAnswers) ? selectedApp.questionAnswers : [];
        const addEntries = Object.entries(add).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
        const formatLabel = (k: string) =>
          k
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (ch) => ch.toUpperCase());
        const statusStyle =
          selectedApp.status === 'selected' || selectedApp.status === 'joined'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : selectedApp.status === 'rejected' || selectedApp.status === 'withdrawn'
            ? 'bg-red-50 text-red-700 border-red-200'
            : selectedApp.status === 'shortlisted' || selectedApp.status === 'interview_scheduled'
            ? 'bg-blue-50 text-blue-700 border-blue-200'
            : 'bg-[#E6F5ED] text-[#056B3C] border-[#079B55]/30';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4"
            onClick={() => setSelectedApp(null)}
          >
            <div
              className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E6E3] px-4 py-3.5 sm:px-6 sm:py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] text-sm font-bold text-[#079B55]">
                    {selectedApp.companyId?.logoUrl ? (
                      <img
                        src={selectedApp.companyId.logoUrl}
                        alt={selectedApp.companyId?.name}
                        className="h-full w-full object-contain p-0.5"
                      />
                    ) : (
                      (selectedApp.companyId?.name || 'C').charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-serif text-lg font-bold text-[#151515] sm:text-xl">
                      {selectedApp.jobId?.title || 'Job Opening'}
                    </h2>
                    <p className="truncate text-xs text-[#5C6460]">
                      {selectedApp.companyId?.name || 'Verified Employer'} • {selectedApp.jobId?.location || 'India'}
                      {selectedApp.jobId?.jobType ? ` • ${selectedApp.jobId.jobType}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  aria-label="Close application details"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#5C6460] hover:bg-[#F7F8F6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] px-3.5 py-2.5">
                  <div className="space-y-0.5">
                    <p className="text-[11px] text-[#5C6460]">
                      Application ID:{' '}
                      <span className="font-mono font-semibold text-[#151515]">
                        {selectedApp.applicationCode || selectedApp._id.slice(-8).toUpperCase()}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#5C6460]">
                      Submitted:{' '}
                      <span className="font-medium text-[#151515]">
                        {formatDateTimeIST(selectedApp.createdAt)}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isActive && (
                      <span className="whitespace-nowrap rounded-full border border-[#079B55]/30 bg-[#E6F5ED] px-2.5 py-1 text-[11px] font-semibold text-[#056B3C]">
                        Already Applied
                      </span>
                    )}
                    <span className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${statusStyle}`}>
                      {selectedApp.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>

                {selectedApp.status === 'rejected' && (() => {
                  const reason =
                    selectedApp.rejectionReason?.trim() ||
                    selectedApp.history
                      ?.slice()
                      .reverse()
                      .find((h) => h.status === 'rejected' && h.reason?.trim())
                      ?.reason?.trim();
                  return (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700">
                      <h3 className="text-[11px] font-bold uppercase tracking-wide text-red-800">
                        Rejection Reason
                      </h3>
                      <p className="mt-1 leading-relaxed">
                        {reason || 'No specific reason was provided by the employer.'}
                      </p>
                    </div>
                  );
                })()}

                {(snap.fullName || snap.email || snap.phone || snap.location || snap.currentLocation) && (
                  <div className="rounded-xl border border-[#E2E6E3] p-3.5">
                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#056B3C]">
                      Personal Details
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {snap.fullName && (
                        <p><span className="text-[#5C6460]">Name:</span> <span className="font-medium text-[#151515]">{snap.fullName}</span></p>
                      )}
                      {snap.email && (
                        <p className="break-all"><span className="text-[#5C6460]">Email:</span> <span className="font-medium text-[#151515]">{snap.email}</span></p>
                      )}
                      {snap.phone && (
                        <p><span className="text-[#5C6460]">Phone:</span> <span className="font-medium text-[#151515]">{snap.phone}</span></p>
                      )}
                      {(snap.location || snap.currentLocation) && (
                        <p><span className="text-[#5C6460]">Location:</span> <span className="font-medium text-[#151515]">{snap.location || snap.currentLocation}</span></p>
                      )}
                    </div>
                  </div>
                )}

                {(snap.qualification || snap.college || snap.passingYear || snap.experienceLevel || snap.experienceYears !== undefined) && (
                  <div className="rounded-xl border border-[#E2E6E3] p-3.5">
                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#056B3C]">
                      Education &amp; Experience
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {snap.qualification && (
                        <p><span className="text-[#5C6460]">Qualification:</span> <span className="font-medium text-[#151515]">{snap.qualification}</span></p>
                      )}
                      {snap.college && (
                        <p><span className="text-[#5C6460]">College:</span> <span className="font-medium text-[#151515]">{snap.college}</span></p>
                      )}
                      {snap.passingYear && (
                        <p><span className="text-[#5C6460]">Passing Year:</span> <span className="font-medium text-[#151515]">{snap.passingYear}</span></p>
                      )}
                      {(snap.experienceLevel || snap.experienceYears !== undefined) && (
                        <p>
                          <span className="text-[#5C6460]">Experience:</span>{' '}
                          <span className="font-medium text-[#151515]">
                            {[snap.experienceLevel, snap.experienceYears !== undefined ? `${snap.experienceYears} yrs` : ''].filter(Boolean).join(' • ')}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {selectedApp.resumeFileName && (
                  <div className="rounded-xl border border-[#E2E6E3] p-3.5">
                    <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#056B3C]">
                      Uploaded Resume
                    </h3>
                    <p className="break-all font-medium text-[#151515]">{selectedApp.resumeFileName}</p>
                  </div>
                )}

                {(addEntries.length > 0 || selectedApp.coverNote) && (
                  <div className="rounded-xl border border-[#E2E6E3] p-3.5">
                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#056B3C]">
                      Additional Details
                    </h3>
                    <div className="space-y-1.5">
                      {addEntries.map(([k, v]) => (
                        <p key={k} className="break-words">
                          <span className="text-[#5C6460]">{formatLabel(k)}:</span>{' '}
                          <span className="font-medium text-[#151515]">
                            {Array.isArray(v) ? v.join(', ') : String(v)}
                          </span>
                        </p>
                      ))}
                      {selectedApp.coverNote && (
                        <p className="break-words pt-1">
                          <span className="block text-[#5C6460]">Cover Note / Interest Reason:</span>
                          <span className="mt-0.5 block whitespace-pre-line text-[#151515]">
                            {selectedApp.coverNote}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {answers.length > 0 && (
                  <div className="rounded-xl border border-[#E2E6E3] p-3.5">
                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#056B3C]">
                      Screening Answers
                    </h3>
                    <div className="space-y-2">
                      {answers.map((qa, idx) => (
                        <div key={idx} className="rounded-lg bg-[#F7F8F6] px-3 py-2">
                          <p className="font-medium text-[#151515]">
                            {qa.question || qa.label || `Question ${idx + 1}`}
                          </p>
                          <p className="mt-0.5 text-[#5C6460]">
                            {Array.isArray(qa.answer) ? qa.answer.join(', ') : qa.answer || '—'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E2E6E3] bg-white px-4 py-3 sm:px-6">
                <span className="text-xs font-semibold text-[#056B3C]">
                  {isActive ? 'Already Applied — active application on file' : `Status: ${selectedApp.status.replace(/_/g, ' ')}`}
                </span>
                <div className="flex items-center gap-2">
                  {!['withdrawn', 'rejected', 'joined'].includes(selectedApp.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedApp._id;
                        setSelectedApp(null);
                        handleWithdrawApplication(id);
                      }}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      Withdraw
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    className="rounded-lg bg-[#079B55] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#056B3C]"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
