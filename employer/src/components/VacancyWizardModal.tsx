import React, { useEffect, useState } from 'react';
import { formatINR } from '@essprout/utils';
import { JOB_CATEGORIES } from '@essprout/constants';
import { employerApi } from '../lib/api';

const STEPS = [
  'Basic Details',
  'Job Location',
  'Salary & Benefits',
  'Requirements',
  'Responsibilities',
  'Application',
  'Interview',
  'Listing & Review',
];

const BENEFITS_LIST = [
  'Health Insurance',
  'Provident Fund',
  'Paid Leave',
  'Food Allowance',
  'Travel Allowance',
  'Performance Bonus',
  'Accommodation',
];

interface VacancyWizardModalProps {
  branches: any[];
  canApprove: boolean;
  initialJob?: any;
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}

function Field({
  label,
  error,
  hint,
  children,
  span2,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  span2?: boolean;
}) {
  return (
    <div className={span2 ? 'sm:col-span-2' : ''}>
      <label className="mb-1 block text-xs font-semibold text-[#151515]">{label}</label>
      {children}
      {error ? (
        <p className="mt-1 text-[11px] font-medium text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-[#5C6460]">{hint}</p>
      ) : null}
    </div>
  );
}

export function VacancyWizardModal({
  branches,
  canApprove,
  initialJob,
  onClose,
  onSaved,
  onError,
}: VacancyWizardModalProps) {
  const [step, setStep] = useState(0);
  const [packages, setPackages] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [salaryStep, setSalaryStep] = useState<500 | 1000>(
    (initialJob?.salaryPeriod || 'Annual') === 'Annual' ? 1000 : 500
  );

  const defaultBranch = branches[0];
  const todayIstDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const minDeadlineDate = (() => {
    const [y, m, d] = todayIstDate.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    return next.toISOString().slice(0, 10);
  })();
  const [form, setForm] = useState({
    title: initialJob?.title || '',
    category: initialJob?.category || 'Engineering',
    department: initialJob?.department || 'Technology',
    description: initialJob?.description || '',
    vacancies: Math.max(1, Number(initialJob?.vacancies) || 1),
    jobType: initialJob?.jobType || 'Full-Time',
    workMode: initialJob?.workMode || 'On-site',
    branchId: initialJob?.branchId?._id || initialJob?.branchId || defaultBranch?._id || '',
    location: initialJob?.location || defaultBranch?.location || 'Bengaluru',
    state: initialJob?.locationDetails?.state || defaultBranch?.state || 'Karnataka',
    city: initialJob?.locationDetails?.city || initialJob?.location || defaultBranch?.location || 'Bengaluru',
    area: initialJob?.locationDetails?.area || '',
    workAddress: initialJob?.locationDetails?.workAddress || defaultBranch?.address || '',
    pincode: initialJob?.locationDetails?.pincode || defaultBranch?.pinCode || '',
    salaryMin: initialJob?.salaryMin ?? 600000,
    salaryMax: initialJob?.salaryMax ?? 1200000,
    salaryPeriod: initialJob?.salaryPeriod || 'Annual',
    salaryType: initialJob?.salaryType || 'Fixed',
    incentives: initialJob?.incentives || '',
    benefits: (initialJob?.benefits ?? []) as string[],
    showSalaryToCandidates: initialJob?.showSalaryToCandidates ?? true,
    experienceMin: initialJob?.experienceMin ?? 1,
    experienceMax: initialJob?.experienceMax ?? 5,
    qualification: initialJob?.qualification || 'Graduate',
    preferredQualification: initialJob?.preferredQualification || '',
    skillsText: (initialJob?.skills ?? []).join(', '),
    preferredSkillsText: (initialJob?.preferredSkills ?? []).join(', '),
    ageCriteria: initialJob?.ageCriteria || '',
    languagesText: (initialJob?.languages ?? ['English']).join(', '),
    certificationsText: (initialJob?.certifications ?? []).join(', '),
    responsibilitiesText: (initialJob?.responsibilities ?? []).join(', '),
    dailyActivities: initialJob?.dailyActivities || '',
    softSkillsText: (initialJob?.softSkills ?? []).join(', '),
    toolsAndTechText: (initialJob?.toolsAndTech ?? []).join(', '),
    additionalRequirements: initialJob?.additionalRequirements || '',
    applicationDeadline: initialJob?.applicationDeadline ? String(initialJob.applicationDeadline).slice(0, 10) : '',
    expectedJoiningDate: initialJob?.expectedJoiningDate ? String(initialJob.expectedJoiningDate).slice(0, 10) : '',
    resumeRequired: initialJob?.resumeRequired ?? true,
    additionalDocuments: initialJob?.additionalDocuments || '',
    applicationInstructions: initialJob?.applicationInstructions || '',
    interviewMode: initialJob?.interviewMode || 'Online',
    interviewRoundsCount: initialJob?.interviewRoundsCount ?? 2,
    interviewLocation: initialJob?.interviewLocation || '',
    interviewInstructions: initialJob?.interviewInstructions || '',
    preferredInterviewProcess: initialJob?.preferredInterviewProcess || '',
    classification: (initialJob?.classification || 'normal') as 'normal' | 'hot',
    hotJobPackageId: initialJob?.hotJobPackageId?._id || initialJob?.hotJobPackageId || '',
    status: initialJob?.status || (canApprove ? 'published' : 'pending_approval'),
  });

  useEffect(() => {
    employerApi
      .get('/jobs/hot-packages')
      .then((res) => setPackages(res.data?.data ?? []))
      .catch(() => setPackages([]));
  }, []);

  const toggleBenefit = (b: string) => {
    setForm((prev) => ({
      ...prev,
      benefits: prev.benefits.includes(b)
        ? prev.benefits.filter((x) => x !== b)
        : [...prev.benefits, b],
    }));
  };

  const splitCsv = (v: string) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setModalError('');
    setFieldErrors((prev) => {
      if (!prev[String(key)]) return prev;
      const copy = { ...prev };
      delete copy[String(key)];
      return copy;
    });
  };

  const validateStep = (stepIdx: number): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (stepIdx === 0) {
      if (form.title.trim().length < 3) {
        errs.title = 'Job title is required (at least 3 characters).';
      }
      if (form.category.trim().length < 2) {
        errs.category = 'Please select a job category.';
      }
      if (!Number.isInteger(Number(form.vacancies)) || Number(form.vacancies) < 1) {
        errs.vacancies = 'Number of openings must be at least 1.';
      }
      if (!form.jobType) {
        errs.jobType = 'Please select an employment type.';
      }
      if (!form.workMode) {
        errs.workMode = 'Please select a work mode.';
      }
      if (branches.length > 0 && !form.branchId) {
        errs.branchId = 'Please select an assigned branch.';
      }
      if (form.description.trim().length < 20) {
        errs.description = `Job description must be at least 20 characters (${form.description.trim().length}/20).`;
      }
    } else if (stepIdx === 1) {
      if (form.city.trim().length < 2) {
        errs.city = 'City is required (at least 2 characters).';
      }
      if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) {
        errs.pincode = 'PIN code must be exactly 6 digits.';
      }
    } else if (stepIdx === 2) {
      const minSal = Number(form.salaryMin);
      const maxSal = Number(form.salaryMax);
      if (!Number.isFinite(minSal) || minSal < 0) {
        errs.salaryMin = 'Minimum salary cannot be negative.';
      }
      if (!Number.isFinite(maxSal) || maxSal < 0) {
        errs.salaryMax = 'Maximum salary cannot be negative.';
      } else if (maxSal > 0 && Number.isFinite(minSal) && maxSal < minSal) {
        errs.salaryMax = 'Maximum salary must be greater than or equal to minimum salary.';
      }
    } else if (stepIdx === 3) {
      const minExp = Number(form.experienceMin);
      const maxExp = Number(form.experienceMax);
      if (!Number.isFinite(minExp) || minExp < 0) {
        errs.experienceMin = 'Minimum experience cannot be negative.';
      }
      if (!Number.isFinite(maxExp) || maxExp < 0) {
        errs.experienceMax = 'Maximum experience cannot be negative.';
      } else if (Number.isFinite(minExp) && maxExp < minExp) {
        errs.experienceMax = 'Maximum experience must be greater than or equal to minimum experience.';
      }
      if (!form.qualification.trim()) {
        errs.qualification = 'Please select a minimum qualification.';
      }
      if (splitCsv(form.skillsText).length === 0) {
        errs.skillsText = 'Enter at least one required skill (comma separated).';
      }
    } else if (stepIdx === 5) {
      if (form.applicationDeadline && form.applicationDeadline < minDeadlineDate) {
        errs.applicationDeadline = 'Application deadline (Job End Date) must be later than today.';
      }
      if (form.expectedJoiningDate && form.expectedJoiningDate < todayIstDate) {
        errs.expectedJoiningDate = 'Expected joining date cannot be in the past.';
      }
      if (
        form.applicationDeadline &&
        form.expectedJoiningDate &&
        form.expectedJoiningDate < form.applicationDeadline
      ) {
        errs.expectedJoiningDate = 'Expected joining date cannot be earlier than the application deadline.';
      }
    } else if (stepIdx === 6) {
      if (!Number.isInteger(Number(form.interviewRoundsCount)) || Number(form.interviewRoundsCount) < 1) {
        errs.interviewRoundsCount = 'Number of interview rounds must be at least 1.';
      }
    } else if (stepIdx === 7) {
      if (form.classification === 'hot' && packages.length > 0 && !form.hotJobPackageId) {
        errs.hotJobPackageId = 'Please select a Hot Job promotion package.';
      }
    }
    return errs;
  };

  const handleGoToStep = (targetIdx: number) => {
    if (targetIdx <= step) {
      setModalError('');
      setStep(targetIdx);
      return;
    }
    for (let i = step; i < targetIdx; i++) {
      const errs = validateStep(i);
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        setStep(i);
        const firstMsg = Object.values(errs)[0];
        setModalError(`Step ${i + 1} (${STEPS[i]}): ${firstMsg}`);
        return;
      }
    }
    setFieldErrors({});
    setModalError('');
    setStep(targetIdx);
  };

  const inputClass = (key: string) =>
    `w-full rounded-xl border px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none ${
      fieldErrors[key] ? 'border-red-400 bg-red-50/40' : 'border-[#E2E6E3]'
    }`;

  const submitVacancy = async (overrideStatus?: string) => {
    setModalError('');
    onError('');
    for (let i = 0; i < STEPS.length; i++) {
      const errs = validateStep(i);
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        setStep(i);
        const msg = `Step ${i + 1} (${STEPS[i]}): ${Object.values(errs)[0]}`;
        setModalError(msg);
        onError(msg);
        return;
      }
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const targetStatus =
        overrideStatus ??
        (canApprove
          ? form.classification === 'hot'
            ? 'pending_approval'
            : 'published'
          : form.status);
      const payload = {
        title: form.title,
        category: form.category,
        department: form.department,
        description: form.description,
        vacancies: Math.max(1, Number(form.vacancies) || 1),
        jobType: form.jobType,
        workMode: form.workMode,
        branchId: form.branchId || undefined,
        location: form.city || form.location,
        locationDetails: {
          state: form.state,
          city: form.city,
          area: form.area,
          workAddress: form.workAddress,
          pincode: form.pincode,
        },
        salaryMin: Number(form.salaryMin) || 0,
        salaryMax: Number(form.salaryMax) || 0,
        salaryPeriod: form.salaryPeriod,
        salaryType: form.salaryType,
        incentives: form.incentives || undefined,
        benefits: form.benefits,
        showSalaryToCandidates: form.showSalaryToCandidates,
        experienceMin: Number(form.experienceMin) || 0,
        experienceMax: Number(form.experienceMax) || 0,
        qualification: form.qualification,
        preferredQualification: form.preferredQualification || undefined,
        skills: splitCsv(form.skillsText),
        preferredSkills: splitCsv(form.preferredSkillsText),
        ageCriteria: form.ageCriteria || undefined,
        languages: splitCsv(form.languagesText),
        certifications: splitCsv(form.certificationsText),
        responsibilities: splitCsv(form.responsibilitiesText),
        dailyActivities: form.dailyActivities || undefined,
        softSkills: splitCsv(form.softSkillsText),
        toolsAndTech: splitCsv(form.toolsAndTechText),
        additionalRequirements: form.additionalRequirements || undefined,
        applicationDeadline: form.applicationDeadline || undefined,
        expectedJoiningDate: form.expectedJoiningDate || undefined,
        resumeRequired: form.resumeRequired,
        additionalDocuments: form.additionalDocuments || undefined,
        applicationInstructions: form.applicationInstructions || undefined,
        interviewMode: form.interviewMode,
        interviewRoundsCount: Number(form.interviewRoundsCount) || 2,
        interviewLocation: form.interviewLocation || undefined,
        interviewInstructions: form.interviewInstructions || undefined,
        preferredInterviewProcess: form.preferredInterviewProcess || undefined,
        classification: form.classification,
        hotJobPackageId: form.classification === 'hot' ? form.hotJobPackageId || undefined : undefined,
        status: targetStatus,
      };
      if (initialJob?._id) {
        await employerApi.put(`/jobs/${initialJob._id}`, payload);
        onSaved('Vacancy updated.');
      } else {
        await employerApi.post('/jobs', payload);
        onSaved(
          targetStatus === 'draft'
            ? 'Vacancy saved as draft.'
            : targetStatus === 'published'
              ? 'Vacancy published directly.'
              : 'Vacancy submitted for approval.'
        );
      }
      onClose();
    } catch (err: any) {
      const serverErrors = err?.response?.data?.errors;
      let detail = '';
      if (Array.isArray(serverErrors) && serverErrors.length > 0) {
        detail = serverErrors
          .map((e: any) => (e?.message ? `${e.path ? `${e.path}: ` : ''}${e.message}` : String(e)))
          .join(' • ');
      } else if (serverErrors && typeof serverErrors === 'object') {
        detail = Object.entries(serverErrors)
          .flatMap(([k, v]) => (Array.isArray(v) ? v.map((m) => `${k}: ${m}`) : [`${k}: ${String(v)}`]))
          .join(' • ');
      }
      const msg = detail || err?.response?.data?.message || 'Failed to save vacancy.';
      setModalError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-[#E2E6E3] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6E3] px-6 py-4">
          <div>
            <h2 className="font-serif text-xl font-bold text-[#151515]">
              Add Branch Vacancy — Step {step + 1} of {STEPS.length}: {STEPS[step]}
            </h2>
            <div className="mt-2 flex gap-1">
              {STEPS.map((s, idx) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleGoToStep(idx)}
                  className={`h-1.5 flex-1 rounded-full transition ${
                    idx <= step ? 'bg-[#2C4364]' : 'bg-[#E2E6E3]'
                  }`}
                  title={`Step ${idx + 1}: ${s}`}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs text-[#5C6460] hover:bg-[#F7F8F6]"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Job Title *" error={fieldErrors.title}>
                <input required placeholder="e.g. Senior React Developer" value={form.title} onChange={(e) => updateField('title', e.target.value)} className={inputClass('title')} />
              </Field>
              <Field label="Job Category *" error={fieldErrors.category}>
                <select
                  required
                  value={form.category}
                  onChange={(e) => updateField('category', e.target.value)}
                  className={`${inputClass('category')} bg-white`}
                >
                  <option value="">Select category...</option>
                  {JOB_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Department"><input placeholder="e.g. Technology" value={form.department} onChange={(e) => updateField('department', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Number of Openings *" error={fieldErrors.vacancies}>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.vacancies}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    updateField('vacancies', Number.isFinite(nextVal) && nextVal >= 1 ? Math.floor(nextVal) : 0);
                  }}
                  onBlur={() => {
                    if (!Number.isFinite(Number(form.vacancies)) || Number(form.vacancies) < 1) {
                      updateField('vacancies', 1);
                    }
                  }}
                  className={inputClass('vacancies')}
                />
              </Field>
              <Field label="Employment Type *" error={fieldErrors.jobType}>
                <select value={form.jobType} onChange={(e) => updateField('jobType', e.target.value)} className={`${inputClass('jobType')} bg-white`}>
                  <option value="Full-Time">Full-Time</option>
                  <option value="Part-Time">Part-Time</option>
                  <option value="Contract">Contract</option>
                  <option value="Internship">Internship</option>
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </Field>
              <Field label="Work Mode *" error={fieldErrors.workMode}>
                <select value={form.workMode} onChange={(e) => updateField('workMode', e.target.value)} className={`${inputClass('workMode')} bg-white`}>
                  <option value="On-site">On-site</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Remote">Remote</option>
                </select>
              </Field>
              {branches.length > 0 && (
                <Field label="Assigned Branch *" error={fieldErrors.branchId} span2>
                  <select
                    required
                    value={form.branchId}
                    onChange={(e) => updateField('branchId', e.target.value)}
                    className={`${inputClass('branchId')} bg-white ${
                      !form.branchId ? 'text-[#5C6460]' : 'text-[#151515]'
                    }`}
                  >
                    {branches.length > 1 && (
                      <option value="" disabled hidden>
                        Select Branch...
                      </option>
                    )}
                    {branches.map((b) => (
                      <option key={b._id} value={b._id} className="text-[#151515]">
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field
                label="Job Description (min 20 characters) *"
                error={fieldErrors.description}
                hint={`${form.description.trim().length} / 20 minimum characters`}
                span2
              >
                <textarea required rows={3} placeholder="Describe role, responsibilities..." value={form.description} onChange={(e) => updateField('description', e.target.value)} className={inputClass('description')} />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Country"><input value="India" readOnly className="w-full rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2 text-sm text-[#5C6460]" /></Field>
              <Field label="State"><input value={form.state} onChange={(e) => updateField('state', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="City *" error={fieldErrors.city}><input required value={form.city} onChange={(e) => updateField('city', e.target.value)} className={inputClass('city')} /></Field>
              <Field label="Area / Locality"><input placeholder="e.g. Koramangala" value={form.area} onChange={(e) => updateField('area', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Work Address"><input value={form.workAddress} onChange={(e) => updateField('workAddress', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="PIN Code" error={fieldErrors.pincode}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="560001"
                  value={form.pincode}
                  onChange={(e) => updateField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className={inputClass('pincode')}
                />
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2">
                <span className="text-xs font-medium text-[#5C6460]">
                  Arrow increment step
                </span>
                <div className="flex items-center gap-1.5">
                  {([500, 1000] as const).map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSalaryStep(amt)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        salaryStep === amt
                          ? 'border-[#2C4364] bg-[#2C4364] text-white'
                          : 'border-[#E2E6E3] bg-white text-[#5C6460] hover:border-[#2C4364]'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Minimum Salary (INR)" error={fieldErrors.salaryMin}>
                  <input
                    type="number"
                    min={0}
                    step={salaryStep}
                    value={form.salaryMin}
                    onChange={(e) => updateField('salaryMin', Math.max(0, Number(e.target.value)))}
                    className={inputClass('salaryMin')}
                  />
                </Field>
                <Field label="Maximum Salary (INR)" error={fieldErrors.salaryMax}>
                  <input
                    type="number"
                    min={0}
                    step={salaryStep}
                    value={form.salaryMax}
                    onChange={(e) => updateField('salaryMax', Math.max(0, Number(e.target.value)))}
                    className={inputClass('salaryMax')}
                  />
                </Field>
                <Field label="Salary Period">
                  <select
                    value={form.salaryPeriod}
                    onChange={(e) => {
                      const nextPeriod = e.target.value;
                      setForm({ ...form, salaryPeriod: nextPeriod });
                      setSalaryStep(nextPeriod === 'Annual' ? 1000 : 500);
                    }}
                    className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                  >
                    <option value="Annual">Annual</option>
                    <option value="Monthly">Monthly</option>
                    <option value="Hourly">Hourly</option>
                  </select>
                </Field>
                <Field label="Salary Type">
                  <select value={form.salaryType} onChange={(e) => setForm({ ...form, salaryType: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none">
                    <option value="Fixed">Fixed</option>
                    <option value="Negotiable">Negotiable</option>
                  </select>
                </Field>
                <Field label="Incentives / Bonus (optional)" span2><input placeholder="e.g. Performance bonus" value={form.incentives} onChange={(e) => setForm({ ...form, incentives: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#151515]">Additional Benefits</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {BENEFITS_LIST.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => toggleBenefit(b)}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        form.benefits.includes(b)
                          ? 'border-[#2C4364] bg-[#EAEFF5] font-semibold text-[#1F3048]'
                          : 'border-[#E2E6E3] text-[#5C6460]'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#5C6460]">
                <input type="checkbox" checked={form.showSalaryToCandidates} onChange={(e) => setForm({ ...form, showSalaryToCandidates: e.target.checked })} />
                Display salary range publicly to candidates
              </label>
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Minimum Experience (years) *" error={fieldErrors.experienceMin}>
                <input type="number" min={0} value={form.experienceMin} onChange={(e) => updateField('experienceMin', Number(e.target.value))} className={inputClass('experienceMin')} />
              </Field>
              <Field label="Maximum Experience (years)" error={fieldErrors.experienceMax}>
                <input type="number" min={0} value={form.experienceMax} onChange={(e) => updateField('experienceMax', Number(e.target.value))} className={inputClass('experienceMax')} />
              </Field>
              <Field label="Minimum Qualification *" error={fieldErrors.qualification}>
                <select value={form.qualification} onChange={(e) => updateField('qualification', e.target.value)} className={`${inputClass('qualification')} bg-white`}>
                  {['10th', '12th', 'Diploma', 'ITI', 'Undergraduate', 'Graduate', 'Postgraduate', 'Doctorate', 'Other'].map((q) => (
                    <option key={q} value={q}>{q}</option>
                  ))}
                </select>
              </Field>
              <Field label="Preferred Qualification"><input placeholder="e.g. B.Tech / MCA" value={form.preferredQualification} onChange={(e) => updateField('preferredQualification', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Required Skills (comma separated) *" error={fieldErrors.skillsText} span2>
                <input required placeholder="React, TypeScript, Node.js" value={form.skillsText} onChange={(e) => updateField('skillsText', e.target.value)} className={inputClass('skillsText')} />
              </Field>
              <Field label="Preferred Skills (comma separated)"><input placeholder="Docker, AWS" value={form.preferredSkillsText} onChange={(e) => updateField('preferredSkillsText', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Languages"><input placeholder="English, Hindi" value={form.languagesText} onChange={(e) => updateField('languagesText', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Age Criteria (optional)"><input placeholder="e.g. 21-35 years" value={form.ageCriteria} onChange={(e) => updateField('ageCriteria', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Certifications (optional)"><input placeholder="e.g. AWS Certified" value={form.certificationsText} onChange={(e) => updateField('certificationsText', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-3">
              <Field label="Key Responsibilities (comma separated)"><textarea rows={2} value={form.responsibilitiesText} onChange={(e) => setForm({ ...form, responsibilitiesText: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Daily Job Activities"><textarea rows={2} value={form.dailyActivities} onChange={(e) => setForm({ ...form, dailyActivities: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Soft Skills (comma separated)"><input value={form.softSkillsText} onChange={(e) => setForm({ ...form, softSkillsText: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Tools & Technologies (comma separated)"><input value={form.toolsAndTechText} onChange={(e) => setForm({ ...form, toolsAndTechText: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
              <Field label="Additional Requirements"><input value={form.additionalRequirements} onChange={(e) => setForm({ ...form, additionalRequirements: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" /></Field>
            </div>
          )}

          {step === 5 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Application Deadline"
                error={fieldErrors.applicationDeadline}
                hint={`Must be on or after ${minDeadlineDate} (after the job post date).`}
              >
                <input
                  type="date"
                  min={minDeadlineDate}
                  value={form.applicationDeadline}
                  onChange={(e) => updateField('applicationDeadline', e.target.value)}
                  className={inputClass('applicationDeadline')}
                />
              </Field>
              <Field
                label="Expected Joining Date"
                error={fieldErrors.expectedJoiningDate}
                hint="Cannot be in the past or before the deadline."
              >
                <input
                  type="date"
                  min={form.applicationDeadline || todayIstDate}
                  value={form.expectedJoiningDate}
                  onChange={(e) => updateField('expectedJoiningDate', e.target.value)}
                  className={inputClass('expectedJoiningDate')}
                />
              </Field>
              <label className="flex items-center gap-2 text-xs text-[#151515] sm:col-span-2">
                <input type="checkbox" checked={form.resumeRequired} onChange={(e) => updateField('resumeRequired', e.target.checked)} />
                Resume Required
              </label>
              <input placeholder="Additional Documents (optional)" value={form.additionalDocuments} onChange={(e) => updateField('additionalDocuments', e.target.value)} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm sm:col-span-2" />
              <textarea rows={2} placeholder="Application Instructions" value={form.applicationInstructions} onChange={(e) => updateField('applicationInstructions', e.target.value)} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm sm:col-span-2" />
            </div>
          )}

          {step === 6 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Interview Mode">
                <select value={form.interviewMode} onChange={(e) => updateField('interviewMode', e.target.value)} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm">
                  <option value="Online">Online</option>
                  <option value="Offline">Offline</option>
                </select>
              </Field>
              <Field label="Number of Interview Rounds *" error={fieldErrors.interviewRoundsCount}>
                <input type="number" min={1} placeholder="e.g. 2" value={form.interviewRoundsCount} onChange={(e) => updateField('interviewRoundsCount', Number(e.target.value))} className={inputClass('interviewRoundsCount')} />
              </Field>
              {form.interviewMode === 'Offline' && (
                <Field label="Interview Location" span2>
                  <input placeholder="Enter full office / venue address" value={form.interviewLocation} onChange={(e) => setForm({ ...form, interviewLocation: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
                </Field>
              )}
              <Field label="Preferred Interview Process" span2>
                <input placeholder="e.g. Aptitude → Technical → HR Round" value={form.preferredInterviewProcess} onChange={(e) => setForm({ ...form, preferredInterviewProcess: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
              </Field>
              <Field label="Interview Instructions" span2>
                <textarea rows={2} placeholder="e.g. Bring updated resume and ID proof" value={form.interviewInstructions} onChange={(e) => setForm({ ...form, interviewInstructions: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
              </Field>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <div className={canApprove ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-2'}>
                <select value={form.classification} onChange={(e) => setForm({ ...form, classification: e.target.value as 'normal' | 'hot' })} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm">
                  <option value="normal">Normal Job (Free — Find Jobs)</option>
                  <option value="hot">Hot Job (Paid / Sponsored)</option>
                </select>
                {!canApprove && (
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm">
                    <option value="pending_approval">Submit for Approval</option>
                    <option value="draft">Save as Draft</option>
                  </select>
                )}
              </div>

              {form.classification === 'hot' && (
                <div className="rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] p-4 space-y-2">
                  <p className="text-xs font-semibold text-[#1F3048]">Select Hot Job Promotion Package</p>
                  {packages.length === 0 ? (
                    <p className="text-xs text-[#5C6460]">No promotion packages configured by Admin yet.</p>
                  ) : (
                    <>
                      <select
                        value={form.hotJobPackageId}
                        onChange={(e) => updateField('hotJobPackageId', e.target.value)}
                        className={`${inputClass('hotJobPackageId')} bg-white`}
                      >
                        <option value="">Select a package...</option>
                        {packages.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} — {p.durationDays} Days ({formatINR(p.priceINR)})
                          </option>
                        ))}
                      </select>
                      {fieldErrors.hotJobPackageId && (
                        <p className="text-[11px] font-medium text-red-600">{fieldErrors.hotJobPackageId}</p>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-4 text-xs space-y-1">
                <p className="font-semibold text-[#151515]">Vacancy Preview</p>
                <p><strong>{form.title || 'Untitled'}</strong> • {form.category} ({form.department})</p>
                <p>{form.city}, {form.state} • {form.jobType} • {form.workMode}</p>
                <p>Experience: {form.experienceMin}–{form.experienceMax} yrs • Qualification: {form.qualification}</p>
                <p>Skills: {form.skillsText || '—'}</p>
              </div>
            </div>
          )}
        </div>

        {modalError && (
          <div className="mx-6 mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {modalError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6E3] px-6 py-4">
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)} className="rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-semibold text-[#5C6460]">
                Previous
              </button>
            )}
            <button type="button" disabled={submitting} onClick={() => submitVacancy('draft')} className="rounded-xl border border-[#2C4364] px-4 py-2 text-xs font-semibold text-[#2C4364]">
              Save as Draft
            </button>
          </div>
          <div className="flex gap-2">
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => handleGoToStep(step + 1)}
                className="rounded-xl bg-[#2C4364] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
              >
                Next
              </button>
            ) : (
              <button type="button" disabled={submitting} onClick={() => submitVacancy()} className="rounded-xl bg-[#2C4364] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]">
                {submitting
                  ? 'Saving...'
                  : canApprove
                    ? form.classification === 'hot'
                      ? 'Submit Vacancy'
                      : 'Publish Vacancy'
                    : form.status === 'draft'
                      ? 'Save as Draft'
                      : 'Submit for Approval'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
