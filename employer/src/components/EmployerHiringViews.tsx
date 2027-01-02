import React, { useEffect, useState } from 'react';
import { formatDateTimeIST, formatINR } from '@essprout/utils';
import { employerApi } from '../lib/api';
import { VacancyWizardModal } from './VacancyWizardModal';

export function JobPostingsView({
  canApprove,
  approvalsOnly = false,
  isCompanyOwner = false,
}: {
  canApprove: boolean;
  approvalsOnly?: boolean;
  isCompanyOwner?: boolean;
}) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [quota, setQuota] = useState<{ totalQuota: number; usedQuota: number; remainingQuota: number; hasJobPostingPlan: boolean } | null>(null);
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'pending_approval' | 'approved_published' | 'rejected'>('all');
  const [form, setForm] = useState({
    title: '',
    category: 'Engineering',
    description: '',
    skillsText: '',
    qualification: 'B.Tech',
    experienceMin: 1,
    experienceMax: 5,
    salaryMin: 600000,
    salaryMax: 1200000,
    location: 'Bengaluru',
    jobType: 'Full-Time',
    workMode: 'On-site',
    classification: 'normal' as 'normal' | 'hot',
    branchId: '',
    status: 'pending_approval',
  });
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingJob, setEditingJob] = useState<any>(null);
  const [selectedJob, setSelectedJob] = useState<any>(null);

  const load = () => {
    Promise.allSettled([
      employerApi.get('/jobs/company'),
      employerApi.get('/companies/branches'),
      employerApi.get('/jobs/company/quota'),
    ]).then(([jRes, bRes, qRes]) => {
      if (jRes.status === 'fulfilled') {
        setJobs(jRes.value.data?.data ?? []);
      } else {
        setError((jRes.reason as any)?.response?.data?.message || 'Failed to load company jobs.');
      }
      if (bRes.status === 'fulfilled') {
        const branchList = bRes.value.data?.data ?? [];
        setBranches(branchList);
        if (branchList.length > 0) {
          setForm((prev) => (prev.branchId ? prev : { ...prev, branchId: branchList[0]._id }));
        }
      }
      if (qRes.status === 'fulfilled' && qRes.value.data?.data) {
        setQuota(qRes.value.data.data);
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await employerApi.post('/jobs', {
        ...form,
        branchId: form.branchId || undefined,
        skills: form.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        experienceMin: Number(form.experienceMin),
        experienceMax: Number(form.experienceMax),
        salaryMin: Number(form.salaryMin),
        salaryMax: Number(form.salaryMax),
      });
      setFeedback('Vacancy saved.');
      setForm((prev) => ({ ...prev, title: '', description: '', skillsText: '' }));
      setShowCreateModal(false);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save vacancy.');
    }
  };

  const handleSubmitForApproval = async (jobId: string) => {
    setError('');
    setFeedback('');
    try {
      await employerApi.patch(`/jobs/${jobId}/submit`);
      setFeedback('Vacancy submitted to HR Manager for approval.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to submit vacancy.');
    }
  };

  const handleHotPayment = async (jobId: string) => {
    if (!isCompanyOwner) return;
    setError('');
    setFeedback('');
    try {
      const { data: quoteRes } = await employerApi.get(`/jobs/${jobId}/hot-upgrade-quote`);
      const q = quoteRes?.data;
      if (!q) {
        setError('Could not calculate Hot Job upgrade quote.');
        return;
      }
      const confirmed = window.confirm(
        `Upgrade "${q.jobTitle}" to Hot Job?\n\n` +
          `Original Normal Job Price: ${formatINR(q.normalJobFullPriceINR)}\n` +
          `Hot Job Full Price: ${formatINR(q.hotJobFullPriceINR)}\n` +
          `Remaining Validity: ${q.remainingValidityDays} / ${q.totalValidityDays} days\n` +
          `Unused Normal Job Credit: ${formatINR(q.unusedNormalValueINR)}\n` +
          `Final Payable Upgrade Amount: ${formatINR(q.upgradeAmountINR)}\n\n` +
          `Note: Job expiry date will NOT restart.`
      );
      if (!confirmed) return;

      const { data: cfgRes } = await employerApi.get('/payments/razorpay/config');
      const keyId = cfgRes?.data?.keyId;
      if (!cfgRes?.data?.configured || !keyId) {
        setError('Razorpay is not configured yet on the server.');
        return;
      }

      const { data: orderRes } = await employerApi.post(`/jobs/${jobId}/hot-upgrade-order`, {
        hotJobPackageId: q.hotJobPackageId,
      });
      const order = orderRes?.data;
      if (!order?.id) {
        setError('Could not create Razorpay upgrade order.');
        return;
      }

      const RazorpayCtor = (window as unknown as { Razorpay?: new (o: Record<string, unknown>) => { open: () => void } }).Razorpay;
      if (!RazorpayCtor) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://checkout.razorpay.com/v1/checkout.js';
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('Failed to load Razorpay Checkout'));
          document.body.appendChild(s);
        });
      }
      const Rzp = (window as unknown as { Razorpay?: new (o: Record<string, unknown>) => { open: () => void } }).Razorpay;
      if (!Rzp) {
        setError('Could not load Razorpay Checkout.');
        return;
      }

      const rzp = new Rzp({
        key: keyId,
        amount: order.amount || Math.round(q.upgradeAmountINR * 100),
        currency: 'INR',
        name: 'ESSPROUT',
        description: `Hot Job Upgrade (${q.remainingValidityDays} days remaining)`,
        order_id: order.id,
        handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await employerApi.post('/payments/verify', {
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            setFeedback('Job successfully upgraded to Hot Job for its remaining validity.');
            load();
          } catch (verifyErr: any) {
            setError(verifyErr?.response?.data?.message || 'Payment verification failed. Job remains a Normal Job.');
          }
        },
        modal: {
          ondismiss: () => {
            void employerApi
              .post('/payments/mark-failed', {
                razorpayOrderId: order.id,
                failureCode: 'USER_CANCELLED',
                failureReason: 'Payment cancelled by user',
                cancelledByUser: true,
              })
              .catch(() => {});
            setError('Payment cancelled. Job remains a Normal Job.');
          },
        },
      });
      if (typeof (rzp as any).on === 'function') {
        (rzp as any).on('payment.failed', (resp: any) => {
          const err = resp?.error ?? {};
          const meta = err?.metadata ?? {};
          void employerApi
            .post('/payments/mark-failed', {
              razorpayOrderId: meta.order_id || order.id,
              razorpayPaymentId: meta.payment_id,
              failureCode: err.code,
              failureReason: err.description || err.reason || 'Payment failed at gateway',
              cancelledByUser: false,
            })
            .catch(() => {});
          setError(err.description || 'Payment failed. Job remains a Normal Job.');
        });
      }
      rzp.open();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to initiate Hot Job upgrade.');
    }
  };

  const handleDecision = async (
    jobId: string,
    action: 'submit' | 'approve' | 'publish' | 'reject' | 'pause' | 'close',
    approveOnly = false,
    reasonOverride?: string
  ) => {
    const reason =
      reasonOverride ??
      (action === 'reject'
        ? 'Changes requested'
        : undefined);
    try {
      await employerApi.patch(`/jobs/${jobId}/decision`, { action, reason, approveOnly });
      const labelMap: Record<string, string> = {
        publish: 'published / reopened',
        close: 'closed',
        pause: 'paused',
        approve: approveOnly ? 'approved' : 'approved & published',
        reject: 'rejected',
      };
      setFeedback(`Vacancy ${labelMap[action] || action}.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || `Failed to ${action} vacancy.`);
    }
  };

  const approvalScopedJobs = jobs.filter((j) =>
    ['pending_approval', 'approved', 'published', 'rejected'].includes(j.status)
  );
  const visibleJobs = approvalsOnly
    ? approvalScopedJobs.filter((j) => {
        if (approvalFilter === 'pending_approval') return j.status === 'pending_approval';
        if (approvalFilter === 'approved_published') return ['approved', 'published'].includes(j.status);
        if (approvalFilter === 'rejected') return j.status === 'rejected';
        return true;
      })
    : jobs;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold">
            {approvalsOnly ? 'Vacancy Approvals Queue' : 'Branch Vacancies & Approval Workflow'}
          </h1>
          <p className="mt-1 text-sm text-[#5C6460]">
            {approvalsOnly
              ? 'Review HR-submitted vacancies, track approved & published openings, and view remarks.'
              : 'Create branch-linked vacancies, submit for HR Manager approval, and publish approved openings.'}
          </p>
        </div>
        {!approvalsOnly && (
          <div className="flex flex-wrap items-center gap-2">
            {quota && quota.totalQuota > 0 && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
                  quota.remainingQuota <= 0
                    ? 'border border-amber-200 bg-amber-50 text-amber-800'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {quota.usedQuota} / {quota.totalQuota} Job Credits Used
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
            >
              + Add Job
            </button>
          </div>
        )}
      </div>
      {approvalsOnly && (
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all', label: `All (${approvalScopedJobs.length})` },
            {
              key: 'pending_approval',
              label: `Pending (${approvalScopedJobs.filter((j) => j.status === 'pending_approval').length})`,
            },
            {
              key: 'approved_published',
              label: `Approved / Published (${approvalScopedJobs.filter((j) => ['approved', 'published'].includes(j.status)).length})`,
            },
            {
              key: 'rejected',
              label: `Rejected (${approvalScopedJobs.filter((j) => j.status === 'rejected').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setApprovalFilter(tab.key as any)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                approvalFilter === tab.key
                  ? 'border-[#2C4364] bg-[#2C4364] text-white'
                  : 'border-[#E2E6E3] bg-white text-[#5C6460] hover:border-[#2C4364]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {!approvalsOnly && quota && quota.totalQuota > 0 && quota.remainingQuota <= 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          <span>
            You have used all {quota.totalQuota} job posting credits on your current plan. New jobs can still be saved as drafts, or upgrade your plan to publish more openings.
          </span>
        </div>
      )}
      {error && <div className="w-fit max-w-full break-words rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:max-w-lg">{error}</div>}
      {feedback && <div className="w-fit max-w-full break-words rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] px-3.5 py-2.5 text-xs text-[#1F3048] sm:max-w-lg">{feedback}</div>}

      {!approvalsOnly && (showCreateModal || editingJob) && (
        <VacancyWizardModal
          branches={branches}
          canApprove={canApprove}
          initialJob={editingJob}
          onClose={() => {
            setShowCreateModal(false);
            setEditingJob(null);
          }}
          onSaved={(msg) => {
            setFeedback(msg);
            load();
          }}
          onError={(msg) => setError(msg)}
        />
      )}

      {visibleJobs.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
          <p className="text-xs text-[#5C6460]">No vacancies found for your branch scope.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleJobs.map((j) => (
            <div key={j._id} className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2E6E3] bg-white p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-[#151515]">{j.title}</p>
                  {j.branchId?.name && (
                    <span className="shrink-0 rounded-full bg-[#EAEFF5] px-2 py-0.5 text-[11px] font-medium text-[#1F3048]">
                      {j.branchId.name}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-[#5C6460]">
                  {j.category} • {j.location} • {j.workMode}
                </p>
                <p className="mt-1 text-xs text-[#5C6460]">
                  Status: <strong className="capitalize text-[#151515]">{j.status.replace('_', ' ')}</strong>
                  {j.createdBy?.fullName ? ` • By ${j.createdBy.fullName}` : ''}
                </p>
                {(j.approvalRemarks || j.rejectionReason) && (
                  <p className="mt-1 text-xs text-[#5C6460]">
                    {j.approvalRemarks ? `Remarks: "${j.approvalRemarks}"` : `Reason: "${j.rejectionReason}"`}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-[#E2E6E3] pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedJob(j)}
                  className="rounded-lg border border-[#E2E6E3] px-3 py-1 text-[#151515] hover:border-[#2C4364]"
                >
                  View Details
                </button>
                {!approvalsOnly && (
                  <button
                    type="button"
                    onClick={() => setEditingJob(j)}
                    className="rounded-lg border border-[#2C4364] px-3 py-1 text-[#2C4364] hover:bg-[#EAEFF5]"
                  >
                    Edit
                  </button>
                )}
                {['draft', 'rejected'].includes(j.status) && (
                  <button onClick={() => handleSubmitForApproval(j._id)} className="rounded-lg border border-[#2C4364] px-3 py-1 text-[#2C4364]">
                    Submit for Approval
                  </button>
                )}
                {isCompanyOwner && j.status === 'published' && j.classification === 'normal' && (
                  <button
                    type="button"
                    onClick={() => handleHotPayment(j._id)}
                    className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-white hover:bg-amber-600"
                  >
                    Upgrade to Hot Job
                  </button>
                )}
                {isCompanyOwner && j.classification === 'hot' && j.hotJobPaymentStatus !== 'paid' && j.hotJobPaymentStatus !== 'refunded' && (
                  <button
                    type="button"
                    onClick={() => handleHotPayment(j._id)}
                    className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-white hover:bg-amber-600"
                  >
                    Pay {j.hotJobAmountINR ? formatINR(j.hotJobAmountINR) : 'Hot Job'}
                  </button>
                )}
                {canApprove && j.status === 'pending_approval' && (
                  <>
                    <button onClick={() => handleDecision(j._id, 'approve', false)} className="rounded-lg bg-[#2C4364] px-3 py-1 text-white">
                      Approve &amp; Publish
                    </button>
                    <button onClick={() => handleDecision(j._id, 'reject')} className="rounded-lg border border-red-300 px-3 py-1 text-red-700">
                      Reject
                    </button>
                  </>
                )}
                {canApprove && ['approved', 'paused'].includes(j.status) && (
                  <button onClick={() => handleDecision(j._id, 'publish')} className="rounded-lg bg-[#2C4364] px-3 py-1 text-white">
                    Publish
                  </button>
                )}
                {canApprove && j.status === 'published' && (
                  <button onClick={() => handleDecision(j._id, 'pause')} className="rounded-lg border border-[#E2E6E3] px-3 py-1">
                    Pause
                  </button>
                )}
                {canApprove && ['published', 'paused', 'approved'].includes(j.status) && (
                  <button type="button" onClick={() => handleDecision(j._id, 'close')} className="rounded-lg border border-[#E2E6E3] px-3 py-1 hover:border-red-300 hover:text-red-700">
                    Close
                  </button>
                )}
                {canApprove && j.status === 'closed' && (
                  <button
                    type="button"
                    onClick={() => handleDecision(j._id, 'publish', false, 'Job reopened by employer')}
                    className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                  >
                    Reopen Job
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E6E3] pb-3">
              <div>
                <h2 className="font-serif text-xl font-bold text-[#151515]">{selectedJob.title}</h2>
                <p className="text-xs text-[#5C6460]">
                  {selectedJob.category}{selectedJob.department ? ` • ${selectedJob.department}` : ''} • {selectedJob.jobType} • {selectedJob.workMode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="rounded-lg px-2 py-1 text-xs text-[#5C6460] hover:bg-[#F7F8F6]"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
              <div><strong>Branch:</strong> {selectedJob.branchId?.name || '—'}</div>
              <div><strong>Status:</strong> <span className="capitalize">{selectedJob.status?.replace('_', ' ')}</span></div>
              <div><strong>Listing Type:</strong> {selectedJob.classification === 'hot' ? 'Hot Job (Sponsored)' : 'Normal Job (Free)'}</div>
              <div><strong>Openings:</strong> {selectedJob.vacancies ?? 1}</div>
              <div><strong>Location:</strong> {selectedJob.locationDetails?.city || selectedJob.location}{selectedJob.locationDetails?.state ? `, ${selectedJob.locationDetails.state}` : ''}{selectedJob.locationDetails?.pincode ? ` - ${selectedJob.locationDetails.pincode}` : ''}</div>
              {selectedJob.locationDetails?.area && <div><strong>Area:</strong> {selectedJob.locationDetails.area}</div>}
              {selectedJob.locationDetails?.workAddress && <div className="sm:col-span-2"><strong>Work Address:</strong> {selectedJob.locationDetails.workAddress}</div>}
              <div><strong>Experience:</strong> {selectedJob.experienceMin}–{selectedJob.experienceMax} yrs</div>
              <div><strong>Qualification:</strong> {selectedJob.qualification}{selectedJob.preferredQualification ? ` (Preferred: ${selectedJob.preferredQualification})` : ''}</div>
              <div><strong>Salary:</strong> {selectedJob.salaryMin ? `${formatINR(selectedJob.salaryMin)} – ${formatINR(selectedJob.salaryMax || 0)} (${selectedJob.salaryPeriod || 'Annual'}, ${selectedJob.salaryType || 'Fixed'})` : 'Not disclosed'}</div>
              {selectedJob.incentives && <div><strong>Incentives:</strong> {selectedJob.incentives}</div>}
              {isCompanyOwner && selectedJob.classification === 'hot' && (
                <div><strong>Hot Job Payment:</strong> <span className="capitalize">{selectedJob.hotJobPaymentStatus || 'pending'}</span></div>
              )}
              <div className="sm:col-span-2"><strong>Required Skills:</strong> {(selectedJob.skills ?? []).join(', ') || '—'}</div>
              {selectedJob.preferredSkills?.length > 0 && <div className="sm:col-span-2"><strong>Preferred Skills:</strong> {selectedJob.preferredSkills.join(', ')}</div>}
              {selectedJob.languages?.length > 0 && <div><strong>Languages:</strong> {selectedJob.languages.join(', ')}</div>}
              {selectedJob.ageCriteria && <div><strong>Age Criteria:</strong> {selectedJob.ageCriteria}</div>}
              {selectedJob.certifications?.length > 0 && <div className="sm:col-span-2"><strong>Certifications:</strong> {selectedJob.certifications.join(', ')}</div>}
              {selectedJob.benefits?.length > 0 && (
                <div className="sm:col-span-2"><strong>Benefits:</strong> {selectedJob.benefits.join(', ')}</div>
              )}
              <div className="sm:col-span-2"><strong>Description:</strong> {selectedJob.description}</div>
              {selectedJob.responsibilities?.length > 0 && <div className="sm:col-span-2"><strong>Responsibilities:</strong> {selectedJob.responsibilities.join(', ')}</div>}
              {selectedJob.dailyActivities && <div className="sm:col-span-2"><strong>Daily Activities:</strong> {selectedJob.dailyActivities}</div>}
              {selectedJob.softSkills?.length > 0 && <div className="sm:col-span-2"><strong>Soft Skills:</strong> {selectedJob.softSkills.join(', ')}</div>}
              {selectedJob.toolsAndTech?.length > 0 && <div className="sm:col-span-2"><strong>Tools &amp; Tech:</strong> {selectedJob.toolsAndTech.join(', ')}</div>}
              {selectedJob.additionalRequirements && <div className="sm:col-span-2"><strong>Additional Requirements:</strong> {selectedJob.additionalRequirements}</div>}
              {selectedJob.applicationDeadline && <div><strong>Application Deadline:</strong> {String(selectedJob.applicationDeadline).slice(0, 10)}</div>}
              {selectedJob.expectedJoiningDate && <div><strong>Expected Joining:</strong> {String(selectedJob.expectedJoiningDate).slice(0, 10)}</div>}
              <div><strong>Resume Required:</strong> {selectedJob.resumeRequired === false ? 'No' : 'Yes'}</div>
              {selectedJob.additionalDocuments && <div><strong>Additional Documents:</strong> {selectedJob.additionalDocuments}</div>}
              {selectedJob.applicationInstructions && <div className="sm:col-span-2"><strong>Application Instructions:</strong> {selectedJob.applicationInstructions}</div>}
              <div><strong>Interview Mode:</strong> {selectedJob.interviewMode || 'Online'} ({selectedJob.interviewRoundsCount ?? 2} rounds)</div>
              {selectedJob.interviewLocation && <div><strong>Interview Location:</strong> {selectedJob.interviewLocation}</div>}
              {selectedJob.preferredInterviewProcess && <div className="sm:col-span-2"><strong>Interview Process:</strong> {selectedJob.preferredInterviewProcess}</div>}
              {selectedJob.interviewInstructions && <div className="sm:col-span-2"><strong>Interview Instructions:</strong> {selectedJob.interviewInstructions}</div>}
              <div><strong>Created By:</strong> {selectedJob.createdBy?.fullName || '—'}</div>
              {selectedJob.approvalRemarks && (
                <div className="sm:col-span-2"><strong>Remarks:</strong> {selectedJob.approvalRemarks}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ApplicationsView() {
  const [apps, setApps] = useState<any[]>([]);
  const [profileModal, setProfileModal] = useState<any>(null);
  const [resumeModal, setResumeModal] = useState<{
    candidateName: string;
    jobTitle: string;
    url: string;
    inlineUrl: string;
    fileName: string;
  } | null>(null);
  const [resumeBlobUrl, setResumeBlobUrl] = useState<string>('');
  const [resumeBlobType, setResumeBlobType] = useState<string>('');
  const [resumeLoading, setResumeLoading] = useState(false);
  const [resumePreviewError, setResumePreviewError] = useState('');
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    employerApi
      .get('/applications/company')
      .then((res) => setApps(res.data?.data ?? []))
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load applications.'));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    return () => {
      if (resumeBlobUrl) URL.revokeObjectURL(resumeBlobUrl);
    };
  }, [resumeBlobUrl]);

  const closeResumeModal = () => {
    if (resumeBlobUrl) {
      URL.revokeObjectURL(resumeBlobUrl);
      setResumeBlobUrl('');
    }
    setResumeBlobType('');
    setResumePreviewError('');
    setResumeModal(null);
  };

  const toApiPath = (rawUrl: string) =>
    rawUrl.startsWith('/api/v1/') ? rawUrl.slice('/api/v1'.length) : rawUrl;

  const isExternalOrInlineUrl = (rawUrl: string) =>
    /^https?:\/\//i.test(rawUrl) || /^data:/i.test(rawUrl) || /^blob:/i.test(rawUrl);

  const readBlobError = async (blob: Blob): Promise<string | null> => {
    try {
      const text = await blob.text();
      const parsed = JSON.parse(text);
      return parsed?.message || null;
    } catch {
      return null;
    }
  };

  const isInvalidErrorBlob = async (blob: Blob): Promise<string | null> => {
    if (!blob || blob.size === 0) {
      return 'Resume file is empty. Please ask the candidate to re-upload their resume.';
    }
    const lowerType = (blob.type || '').toLowerCase();
    if (lowerType.includes('application/json')) {
      return (
        (await readBlobError(blob)) ||
        'Resume file is currently unavailable. Ask the candidate to re-upload their resume.'
      );
    }
    if (lowerType.includes('text/html')) {
      return 'Resume file could not be retrieved from storage. Ask the candidate to re-upload their resume.';
    }
    try {
      const head = await blob.slice(0, 64).text();
      if (head.trimStart().startsWith('{') && head.includes('"success":false')) {
        const fullText = await blob.text();
        const parsed = JSON.parse(fullText);
        return parsed?.message || 'Resume file is currently unavailable.';
      }
      if (/^<!doctype\s+html/i.test(head.trimStart()) || /^<html/i.test(head.trimStart())) {
        return 'Resume file could not be retrieved from storage. Ask the candidate to re-upload their resume.';
      }
    } catch {
      // Binary file, safe to proceed
    }
    return null;
  };

  const downloadResume = async (rawUrl: string, fileName = 'resume.pdf') => {
    const cleanUrl = String(rawUrl || '').trim();
    if (!cleanUrl) {
      setError('No resume file available to download.');
      return;
    }
    setError('');
    if (isExternalOrInlineUrl(cleanUrl)) {
      try {
        const res = await fetch(cleanUrl);
        if (!res.ok) {
          throw new Error('Failed to fetch resume file.');
        }
        const blob = await res.blob();
        const blobErr = await isInvalidErrorBlob(blob);
        if (blobErr) {
          setError(blobErr);
          return;
        }
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
        return;
      } catch {
        const a = document.createElement('a');
        a.href = cleanUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
    }
    try {
      const res = await employerApi.get(toApiPath(cleanUrl), { responseType: 'blob' });
      const blob = res.data as Blob;
      const blobErr = await isInvalidErrorBlob(blob);
      if (blobErr) {
        setError(blobErr);
        return;
      }
      const finalBlob =
        !blob.type || blob.type === 'application/octet-stream'
          ? fileName.toLowerCase().endsWith('.pdf')
            ? new Blob([blob], { type: 'application/pdf' })
            : blob
          : blob;
      const blobUrl = URL.createObjectURL(finalBlob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    } catch (err: any) {
      let msg = err?.response?.data?.message || '';
      if (!msg && err?.response?.data instanceof Blob) {
        msg = (await readBlobError(err.response.data)) || '';
      }
      setError(
        msg || 'Resume file is currently unavailable. Ask the candidate to re-upload their resume.'
      );
    }
  };

  const openProfile = async (appId: string) => {
    setError('');
    setLoadingActionId(`${appId}:profile`);
    try {
      const { data } = await employerApi.get(`/applications/${appId}/candidate-profile`);
      setProfileModal(data.data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load candidate profile.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const openResume = async (app: any) => {
    setError('');
    setResumePreviewError('');
    if (resumeBlobUrl) {
      URL.revokeObjectURL(resumeBlobUrl);
      setResumeBlobUrl('');
    }
    setResumeBlobType('');
    setLoadingActionId(`${app._id}:resume`);
    try {
      const { data } = await employerApi.get(`/applications/${app._id}/candidate-profile`);
      const signed = data?.data?.resumeSignedUrl;
      const rawUrl = String(signed?.url || '').trim();
      if (!rawUrl) {
        setError('No resume uploaded for this candidate.');
        return;
      }
      const inlineUrl = String(
        signed?.inlineUrl ||
          (isExternalOrInlineUrl(rawUrl)
            ? rawUrl
            : rawUrl.includes('?')
            ? `${rawUrl}&inline=1`
            : `${rawUrl}?inline=1`)
      ).trim();
      const fileName = String(signed?.fileName || 'resume.pdf');

      setResumeModal({
        candidateName: app.candidateId?.fullName || data?.data?.application?.candidateId?.fullName || 'Candidate',
        jobTitle: app.jobId?.title || data?.data?.application?.jobId?.title || '',
        url: rawUrl,
        inlineUrl,
        fileName,
      });

      if (isExternalOrInlineUrl(inlineUrl)) {
        setResumeBlobUrl(inlineUrl);
        setResumeBlobType(
          inlineUrl.startsWith('data:image/') || /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(inlineUrl) || /\.(png|jpe?g|webp|gif)$/i.test(fileName)
            ? 'image/*'
            : 'application/pdf'
        );
      } else {
        setResumeLoading(true);
        try {
          const res = await employerApi.get(toApiPath(inlineUrl), { responseType: 'blob' });
          const blob = res.data as Blob;
          const blobErr = await isInvalidErrorBlob(blob);
          if (blobErr) {
            setResumePreviewError(blobErr);
          } else {
            const finalType =
              blob.type && blob.type !== 'application/octet-stream'
                ? blob.type
                : /\.(png|jpe?g|webp|gif)$/i.test(fileName)
                  ? 'image/*'
                  : 'application/pdf';
            const finalBlob = blob.type === finalType ? blob : new Blob([blob], { type: finalType });
            const objUrl = URL.createObjectURL(finalBlob);
            setResumeBlobUrl(objUrl);
            setResumeBlobType(finalType);
          }
        } catch (err: any) {
          let msg = err?.response?.data?.message || '';
          if (!msg && err?.response?.data instanceof Blob) {
            msg = (await readBlobError(err.response.data)) || '';
          }
          setResumePreviewError(
            msg || 'Resume file is currently unavailable. Ask the candidate to re-upload their resume.'
          );
        } finally {
          setResumeLoading(false);
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load candidate resume.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const [rejectingApp, setRejectingApp] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const updateStatus = async (app: any, status: 'shortlisted' | 'selected') => {
    setError('');
    setFeedback('');
    if (status === 'selected' && Array.isArray(app.otherSelectedRoles) && app.otherSelectedRoles.length > 0) {
      const roles = app.otherSelectedRoles.map((r: any) => r.jobTitle).filter(Boolean).join(', ');
      setError(
        `${app.candidateId?.fullName || 'This candidate'} is already selected for another role (${roles || 'another opening'}) in your company.`
      );
      return;
    }
    const reason =
      status === 'shortlisted' ? 'Shortlisted by employer' : 'Selected by employer';
    try {
      await employerApi.patch(`/applications/${app._id}/status`, { status, reason });
      setApps((prev) =>
        prev.map((row) => (row._id === app._id ? { ...row, status } : row))
      );
      setFeedback(`Applicant marked ${status}.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update application status.');
    }
  };

  const openRejectModal = (app: any) => {
    setRejectReason('');
    setRejectError('');
    setRejectingApp(app);
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingApp) return;
    const trimmed = rejectReason.trim();
    if (trimmed.length < 3) {
      setRejectError('Please enter a rejection reason (at least 3 characters).');
      return;
    }
    setRejectError('');
    setError('');
    try {
      await employerApi.patch(`/applications/${rejectingApp._id}/status`, {
        status: 'rejected',
        reason: trimmed,
      });
      setApps((prev) =>
        prev.map((row) =>
          row._id === rejectingApp._id
            ? { ...row, status: 'rejected', rejectionReason: trimmed }
            : row
        )
      );
      setFeedback(`Application rejected with reason shared to the candidate.`);
      setRejectingApp(null);
      setRejectReason('');
      load();
    } catch (err: any) {
      setRejectError(err?.response?.data?.message || 'Failed to reject application.');
    }
  };

  const [schedulingApp, setSchedulingApp] = useState<any>(null);
  const [scheduleForm, setScheduleForm] = useState({
    scheduledAt: '',
    mode: 'online' as 'online' | 'in_person' | 'phone',
    venue: '',
    meetingLink: '',
    interviewerName: '',
  });

  const openScheduleModal = (app: any) => {
    const defaultDate = new Date(Date.now() + 86400000);
    const localIso = new Date(defaultDate.getTime() - defaultDate.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setScheduleForm({
      scheduledAt: localIso,
      mode: 'online',
      venue: '',
      meetingLink: '',
      interviewerName: '',
    });
    setSchedulingApp(app);
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingApp || !scheduleForm.scheduledAt) return;
    setError('');
    try {
      await employerApi.post('/interviews', {
        applicationId: schedulingApp._id,
        scheduledAt: new Date(scheduleForm.scheduledAt).toISOString(),
        mode: scheduleForm.mode,
        venue: scheduleForm.venue || undefined,
        meetingLink: scheduleForm.meetingLink || undefined,
        interviewerName: scheduleForm.interviewerName || undefined,
      });
      setApps((prev) =>
        prev.map((row) =>
          row._id === schedulingApp._id
            ? { ...row, status: 'interview_scheduled' }
            : row
        )
      );
      setFeedback('Interview scheduled. Status updated to Interview Scheduled.');
      setSchedulingApp(null);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to schedule interview.');
    }
  };

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'selected':
      case 'joined':
      case 'offer_accepted':
        return 'border-emerald-200 bg-emerald-50 text-emerald-700';
      case 'rejected':
        return 'border-red-200 bg-red-50 text-red-700';
      case 'withdrawn':
        return 'border-gray-200 bg-gray-100 text-gray-600';
      case 'interview_scheduled':
        return 'border-blue-200 bg-blue-50 text-blue-700';
      case 'shortlisted':
        return 'border-[#2C4364]/25 bg-[#EAEFF5] text-[#1F3048]';
      default:
        return 'border-amber-200 bg-amber-50 text-amber-800';
    }
  };

  const renderActionButtons = (a: any, mobileLayout = false) => (
    <div className={mobileLayout ? 'grid grid-cols-2 gap-2.5 pt-1 text-xs' : 'flex flex-wrap items-center gap-2 text-xs'}>
      <button
        type="button"
        disabled={loadingActionId === `${a._id}:profile`}
        onClick={() => openProfile(a._id)}
        className="whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 font-medium text-[#151515] hover:border-[#2C4364] hover:bg-[#F7F8F6] disabled:opacity-60"
      >
        {loadingActionId === `${a._id}:profile` ? 'Loading...' : 'Profile'}
      </button>
      <button
        type="button"
        disabled={loadingActionId === `${a._id}:resume`}
        onClick={() => openResume(a)}
        className="whitespace-nowrap rounded-lg border border-[#2C4364]/30 bg-[#EAEFF5]/60 px-3 py-1.5 font-medium text-[#1F3048] hover:border-[#2C4364] hover:bg-[#EAEFF5] disabled:opacity-60"
      >
        {loadingActionId === `${a._id}:resume` ? 'Opening...' : 'Resume'}
      </button>
      {a.status === 'selected' || a.status === 'joined' || a.status === 'rejected' || a.status === 'withdrawn' ? null : a.status === 'interview_scheduled' ? (
        <>
          <button
            type="button"
            onClick={() => updateStatus(a, 'selected')}
            className="whitespace-nowrap rounded-lg bg-[#2C4364] px-3 py-1.5 font-medium text-white hover:bg-[#1F3048]"
          >
            Select
          </button>
          <button
            type="button"
            onClick={() => openRejectModal(a)}
            className="whitespace-nowrap rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-50"
          >
            Reject
          </button>
        </>
      ) : (
        <>
          {a.status !== 'shortlisted' && (
            <button
              type="button"
              onClick={() => updateStatus(a, 'shortlisted')}
              className="whitespace-nowrap rounded-lg border border-[#2C4364] bg-white px-3 py-1.5 font-medium text-[#2C4364] hover:bg-[#EAEFF5]"
            >
              Shortlist
            </button>
          )}
          <button
            type="button"
            onClick={() => openScheduleModal(a)}
            className="whitespace-nowrap rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 font-medium text-[#151515] hover:bg-[#F7F8F6]"
          >
            Schedule Interview
          </button>
          <button
            type="button"
            onClick={() => updateStatus(a, 'selected')}
            className="whitespace-nowrap rounded-lg bg-[#2C4364] px-3 py-1.5 font-medium text-white hover:bg-[#1F3048]"
          >
            Select
          </button>
          <button
            type="button"
            onClick={() => openRejectModal(a)}
            className="whitespace-nowrap rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-50"
          >
            Reject
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-bold">Candidate Applications</h1>
        <p className="mt-1 text-xs text-[#5C6460]">
          Review applicant profiles, preview resumes, schedule interviews, and avoid selecting the same candidate for multiple roles.
        </p>
      </div>
      {error && (
        <div className="w-fit max-w-full break-words rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:max-w-lg">
          {error}
        </div>
      )}
      {feedback && (
        <div className="w-fit max-w-full break-words rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] px-3.5 py-2.5 text-xs text-[#1F3048] sm:max-w-lg">
          {feedback}
        </div>
      )}

      <div className="rounded-2xl border border-[#E2E6E3] bg-white">
        {apps.length === 0 ? (
          <p className="p-6 text-xs text-[#5C6460]">No applications received yet.</p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="divide-y divide-[#E2E6E3] md:hidden">
              {apps.map((a) => (
                <div key={a._id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#151515]">{a.candidateId?.fullName || 'Candidate'}</p>
                      <p className="mt-0.5 text-xs text-[#5C6460]">Role: <span className="font-medium text-[#151515]">{a.jobId?.title || '—'}</span></p>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(a.status)}`}
                    >
                      {String(a.status || '').replace(/_/g, ' ')}
                    </span>
                  </div>
                  {(a.totalApplicationsInCompany > 1 || (a.otherSelectedRoles?.length ?? 0) > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {a.totalApplicationsInCompany > 1 && (
                        <span className="rounded-full bg-[#EAEFF5] px-2 py-0.5 text-[10px] font-medium text-[#1F3048]">
                          Applied to {a.totalApplicationsInCompany} roles
                        </span>
                      )}
                      {(a.otherSelectedRoles?.length ?? 0) > 0 && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Also selected: {a.otherSelectedRoles.map((r: any) => r.jobTitle).filter(Boolean).join(', ')}
                        </span>
                      )}
                    </div>
                  )}
                  {renderActionButtons(a, true)}
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[11px] uppercase tracking-wide text-[#5C6460]">
                    <th className="px-4 py-3 font-semibold">Candidate Name</th>
                    <th className="px-4 py-3 font-semibold">Role Applied</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6E3]">
                  {apps.map((a) => (
                    <tr key={a._id} className="align-middle hover:bg-[#F7F8F6]/60">
                      <td className="px-4 py-3.5">
                        <p className="text-sm font-semibold text-[#151515]">{a.candidateId?.fullName || 'Candidate'}</p>
                        {a.candidateId?.email && (
                          <p className="mt-0.5 text-[11px] text-[#5C6460]">{a.candidateId.email}</p>
                        )}
                        {(a.totalApplicationsInCompany > 1 || (a.otherSelectedRoles?.length ?? 0) > 0) && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {a.totalApplicationsInCompany > 1 && (
                              <span className="rounded-full bg-[#EAEFF5] px-2 py-0.5 text-[10px] font-medium text-[#1F3048]">
                                Applied to {a.totalApplicationsInCompany} roles
                              </span>
                            )}
                            {(a.otherSelectedRoles?.length ?? 0) > 0 && (
                              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                Also selected: {a.otherSelectedRoles.map((r: any) => r.jobTitle).filter(Boolean).join(', ')}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-sm font-medium text-[#151515]">
                        {a.jobId?.title || '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${statusBadgeClass(a.status)}`}
                        >
                          {String(a.status || '').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">{renderActionButtons(a)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {schedulingApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setSchedulingApp(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl font-bold text-[#151515]">Schedule Interview</h2>
                <p className="mt-0.5 text-xs text-[#5C6460]">
                  {schedulingApp.candidateId?.fullName} — {schedulingApp.jobId?.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSchedulingApp(null)}
                className="rounded-lg px-2 py-1 text-xs text-[#5C6460] hover:bg-[#F7F8F6]"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleScheduleSubmit} className="mt-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="block font-medium text-[#5C6460]">Date &amp; Time *</label>
                <input
                  type="datetime-local"
                  required
                  value={scheduleForm.scheduledAt}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, scheduledAt: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-[#5C6460]">Interview Mode *</label>
                <select
                  value={scheduleForm.mode}
                  onChange={(e) =>
                    setScheduleForm({
                      ...scheduleForm,
                      mode: e.target.value as 'online' | 'in_person' | 'phone',
                    })
                  }
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                >
                  <option value="online">Online</option>
                  <option value="in_person">In Person</option>
                  <option value="phone">Phone</option>
                </select>
              </div>
              {scheduleForm.mode === 'online' ? (
                <div className="space-y-1">
                  <label className="block font-medium text-[#5C6460]">Meeting Link (optional)</label>
                  <input
                    type="url"
                    placeholder="https://meet.google.com/..."
                    value={scheduleForm.meetingLink}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, meetingLink: e.target.value })}
                    className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                  />
                </div>
              ) : scheduleForm.mode === 'in_person' ? (
                <div className="space-y-1">
                  <label className="block font-medium text-[#5C6460]">Venue / Address (optional)</label>
                  <input
                    placeholder="Office address"
                    value={scheduleForm.venue}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, venue: e.target.value })}
                    className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                  />
                </div>
              ) : null}
              <div className="space-y-1">
                <label className="block font-medium text-[#5C6460]">Interviewer Name (optional)</label>
                <input
                  placeholder="e.g. HR Manager"
                  value={scheduleForm.interviewerName}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, interviewerName: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSchedulingApp(null)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
                >
                  Confirm Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {rejectingApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setRejectingApp(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl font-bold text-[#151515]">Reject Application</h2>
                <p className="mt-0.5 text-xs text-[#5C6460]">
                  {rejectingApp.candidateId?.fullName} — {rejectingApp.jobId?.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectingApp(null)}
                className="rounded-lg px-2 py-1 text-xs text-[#5C6460] hover:bg-[#F7F8F6]"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="mt-4 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="block font-medium text-[#5C6460]">
                  Rejection Reason (visible to the candidate) *
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={3}
                  placeholder="Share constructive feedback explaining why the application was not selected..."
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (rejectError) setRejectError('');
                  }}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm focus:border-[#2C4364] focus:outline-none"
                />
              </div>
              {rejectError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {rejectError}
                </p>
              )}
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectingApp(null)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-semibold hover:bg-[#F7F8F6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {profileModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setProfileModal(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E6E3] pb-3">
              <div>
                <h2 className="font-serif text-xl font-bold text-[#151515]">
                  {profileModal.application?.candidateId?.fullName || 'Candidate Profile'}
                </h2>
                <p className="mt-0.5 text-[#5C6460]">
                  {profileModal.application?.candidateId?.email || '—'}
                  {profileModal.application?.candidateId?.phone
                    ? ` • ${profileModal.application.candidateId.phone}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileModal(null)}
                className="rounded-lg border border-[#E2E6E3] px-3 py-1.5 font-medium text-[#5C6460] hover:bg-[#F7F8F6] hover:text-[#151515]"
              >
                Close
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div><span className="text-[#5C6460]">Headline:</span> <span className="font-semibold">{profileModal.profile?.headline || '—'}</span></div>
              <div><span className="text-[#5C6460]">Qualification:</span> <span className="font-semibold">{profileModal.profile?.qualification || '—'}</span></div>
              <div><span className="text-[#5C6460]">Experience:</span> <span className="font-semibold">{profileModal.profile?.experienceYears ?? 0} yrs</span></div>
              <div><span className="text-[#5C6460]">Current City:</span> <span className="font-semibold">{profileModal.profile?.currentCity || '—'}</span></div>
              <div><span className="text-[#5C6460]">Preferred Locations:</span> <span className="font-semibold">{(profileModal.profile?.preferredLocations ?? []).join(', ') || '—'}</span></div>
              <div><span className="text-[#5C6460]">Expected CTC:</span> <span className="font-semibold">{profileModal.profile?.expectedSalaryINR ? `₹${profileModal.profile.expectedSalaryINR}` : '—'}</span></div>
              <div><span className="text-[#5C6460]">Notice Period:</span> <span className="font-semibold">{profileModal.profile?.noticePeriodDays != null ? `${profileModal.profile.noticePeriodDays} days` : '—'}</span></div>
              <div><span className="text-[#5C6460]">Languages:</span> <span className="font-semibold">{(profileModal.profile?.languages ?? []).join(', ') || '—'}</span></div>
            </div>

            <div>
              <p className="font-semibold text-[#151515]">Skills</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {(profileModal.profile?.skills ?? []).length > 0 ? (
                  profileModal.profile.skills.map((skill: string) => (
                    <span key={skill} className="rounded-full bg-[#EAEFF5] px-2.5 py-0.5 text-[11px] font-medium text-[#2C4364]">
                      {skill}
                    </span>
                  ))
                ) : (
                  <span className="text-[#5C6460]">—</span>
                )}
              </div>
            </div>

            {(profileModal.profile?.education ?? []).length > 0 && (
              <div>
                <p className="font-semibold text-[#151515]">Education</p>
                <div className="mt-1 space-y-1">
                  {profileModal.profile.education.map((ed: any, idx: number) => (
                    <p key={idx} className="text-[#5C6460]">
                      <span className="font-medium text-[#151515]">{ed.degree}</span> — {ed.institution}
                      {ed.year ? ` (${ed.year})` : ''}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {(profileModal.profile?.experience ?? []).length > 0 && (
              <div>
                <p className="font-semibold text-[#151515]">Work Experience</p>
                <div className="mt-1 space-y-1">
                  {profileModal.profile.experience.map((ex: any, idx: number) => (
                    <p key={idx} className="text-[#5C6460]">
                      <span className="font-medium text-[#151515]">{ex.role || ex.title}</span> at {ex.company}
                      {ex.duration ? ` (${ex.duration})` : ''}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E2E6E3] pt-3">
              {profileModal.resumeSignedUrl?.url && (
                <button
                  type="button"
                  onClick={() => {
                    const url = profileModal.resumeSignedUrl.url;
                    const fileName = profileModal.resumeSignedUrl.fileName || 'resume.pdf';
                    downloadResume(url, fileName);
                  }}
                  className="rounded-lg bg-[#2C4364] px-4 py-2 font-semibold text-white hover:bg-[#1F3048]"
                >
                  Download Resume
                </button>
              )}
              <button
                type="button"
                onClick={() => setProfileModal(null)}
                className="rounded-lg border border-[#E2E6E3] px-4 py-2 font-semibold text-[#151515] hover:bg-[#F7F8F6]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {resumeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5"
          onClick={closeResumeModal}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E2E6E3] px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 className="truncate font-serif text-lg font-bold text-[#151515]">
                  {resumeModal.candidateName} — Resume
                </h2>
                <p className="truncate text-xs text-[#5C6460]">
                  {resumeModal.jobTitle ? `${resumeModal.jobTitle} • ` : ''}
                  {resumeModal.fileName}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => downloadResume(resumeModal.url, resumeModal.fileName)}
                  className="whitespace-nowrap rounded-lg bg-[#2C4364] px-3.5 py-1.5 font-semibold text-white hover:bg-[#1F3048]"
                >
                  Download Resume
                </button>
                <button
                  type="button"
                  onClick={closeResumeModal}
                  className="whitespace-nowrap rounded-lg border border-[#E2E6E3] px-3 py-1.5 font-medium text-[#5C6460] hover:bg-[#F7F8F6] hover:text-[#151515]"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="flex min-h-[360px] flex-1 items-center justify-center overflow-auto bg-[#F7F8F6] p-4">
              {resumeLoading ? (
                <p className="text-sm text-[#5C6460]">Loading resume preview...</p>
              ) : resumePreviewError ? (
                <div className="max-w-md rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-xs text-red-700">
                  {resumePreviewError}
                </div>
              ) : !resumeBlobUrl ? (
                <p className="text-sm text-[#5C6460]">Preview unavailable.</p>
              ) : resumeBlobType.startsWith('image/') ? (
                <img
                  src={resumeBlobUrl}
                  alt={resumeModal.fileName}
                  className="max-h-[75dvh] max-w-full rounded-lg border border-[#E2E6E3] bg-white object-contain shadow-sm"
                />
              ) : (
                <iframe
                  src={resumeBlobUrl}
                  title={resumeModal.fileName}
                  className="h-[75dvh] w-full rounded-lg border border-[#E2E6E3] bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function InterviewsOutcomesView() {
  const [interviews, setInterviews] = useState<any[]>([]);
  const [offers, setOffers] = useState<any[]>([]);
  const [placements, setPlacements] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [outcomeTarget, setOutcomeTarget] = useState<any>(null);
  const [outcomeChoice, setOutcomeChoice] = useState<'proceed' | 'hold' | 'reject'>('proceed');
  const [outcomeRating, setOutcomeRating] = useState(4);
  const [outcomeNotes, setOutcomeNotes] = useState('');
  const [savingOutcome, setSavingOutcome] = useState(false);

  // Offer state
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [editingOffer, setEditingOffer] = useState<any>(null);
  const [detailOffer, setDetailOffer] = useState<any>(null);
  const [offerStatusTarget, setOfferStatusTarget] = useState<{ offer: any; nextStatus: 'accepted' | 'declined' | 'withdrawn' } | null>(null);
  const [offerStatusNote, setOfferStatusNote] = useState('');
  const [offerForm, setOfferForm] = useState({
    applicationId: '',
    offeredCTCINR: 600000,
    joiningDate: '',
    milestonesText: 'Document Verification, Joining Confirmation',
  });
  const [savingOffer, setSavingOffer] = useState(false);

  // Placement state
  const [detailPlacement, setDetailPlacement] = useState<any>(null);
  const [verifyTarget, setVerifyTarget] = useState<any>(null);
  const [verifyEvidence, setVerifyEvidence] = useState('');
  const [savingPlacement, setSavingPlacement] = useState(false);

  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  const load = () => {
    Promise.allSettled([
      employerApi.get('/interviews/company').catch(() => employerApi.get('/interviews/internal')),
      employerApi.get('/offers/company'),
      employerApi.get('/placements'),
      employerApi.get('/applications/company'),
    ]).then(([i, o, p, a]) => {
      if (i.status === 'fulfilled') setInterviews(i.value.data?.data ?? []);
      if (o.status === 'fulfilled') setOffers(o.value.data?.data ?? []);
      if (p.status === 'fulfilled') setPlacements(p.value.data?.data ?? []);
      if (a.status === 'fulfilled') setApplications(a.value.data?.data ?? []);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const activeOfferAppIds = new Set(
    offers
      .filter((o) => ['released', 'accepted'].includes(o.status))
      .map((o) => String(o.applicationId?._id || o.applicationId || ''))
      .filter(Boolean)
  );
  const eligibleAppsForOffer = applications.filter(
    (a) =>
      ['selected', 'interview_completed', 'interview_scheduled', 'shortlisted'].includes(a.status) &&
      !activeOfferAppIds.has(String(a._id))
  );

  const openIssueOfferModal = (preselectedAppId = '') => {
    setError('');
    setEditingOffer(null);
    const defaultJoin = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    setOfferForm({
      applicationId: preselectedAppId || eligibleAppsForOffer[0]?._id || '',
      offeredCTCINR: 600000,
      joiningDate: defaultJoin,
      milestonesText: 'Document Verification, Joining Confirmation',
    });
    setShowOfferModal(true);
  };

  const openEditOfferModal = (offer: any) => {
    setError('');
    setEditingOffer(offer);
    setOfferForm({
      applicationId: String(offer.applicationId?._id || offer.applicationId || ''),
      offeredCTCINR: Number(offer.offeredCTCINR || 600000),
      joiningDate: offer.joiningDate ? String(offer.joiningDate).slice(0, 10) : todayIst,
      milestonesText: (offer.preJoiningMilestones ?? ['Document Verification', 'Joining Confirmation']).join(', '),
    });
    setShowOfferModal(true);
  };

  const submitOfferForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const ctc = Number(offerForm.offeredCTCINR);
    if (!Number.isFinite(ctc) || ctc <= 0) {
      setError('Offered CTC must be a positive amount in INR.');
      return;
    }
    if (!offerForm.joiningDate || offerForm.joiningDate < todayIst) {
      setError('Joining date cannot be in the past.');
      return;
    }
    const milestones = offerForm.milestonesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingOffer(true);
    try {
      if (editingOffer) {
        await employerApi.patch(`/offers/${editingOffer._id}`, {
          offeredCTCINR: ctc,
          joiningDate: offerForm.joiningDate,
          preJoiningMilestones: milestones.length > 0 ? milestones : ['Document Verification', 'Joining Confirmation'],
        });
        setFeedback('Offer details updated.');
      } else {
        if (!offerForm.applicationId) {
          setError('Please select a candidate application.');
          setSavingOffer(false);
          return;
        }
        await employerApi.post('/offers', {
          applicationId: offerForm.applicationId,
          offeredCTCINR: ctc,
          joiningDate: offerForm.joiningDate,
          preJoiningMilestones: milestones.length > 0 ? milestones : ['Document Verification', 'Joining Confirmation'],
        });
        setFeedback('Offer released and placement record created.');
      }
      setShowOfferModal(false);
      setEditingOffer(null);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to save offer.');
    } finally {
      setSavingOffer(false);
    }
  };

  const submitOfferStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerStatusTarget) return;
    setError('');
    setSavingOffer(true);
    try {
      await employerApi.patch(`/offers/${offerStatusTarget.offer._id}/status`, {
        status: offerStatusTarget.nextStatus,
        note: offerStatusNote.trim() || undefined,
      });
      setFeedback(`Offer marked ${offerStatusTarget.nextStatus}.`);
      setOfferStatusTarget(null);
      setOfferStatusNote('');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update offer status.');
    } finally {
      setSavingOffer(false);
    }
  };

  const updateInterview = async (id: string, status: 'completed' | 'rescheduled' | 'cancelled') => {
    setError('');
    try {
      await employerApi.patch(`/interviews/${id}`, {
        status,
        ...(status === 'rescheduled' ? { scheduledAt: new Date(Date.now() + 2 * 86400000).toISOString() } : {}),
      });
      setFeedback(`Interview marked ${status}.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update interview.');
    }
  };

  const remindInterview = async (id: string) => {
    try {
      await employerApi.post(`/interviews/${id}/remind`);
      setFeedback('Reminder sent to candidate.');
    } catch {
      setError('Could not send reminder.');
    }
  };

  const submitOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcomeTarget) return;
    setError('');
    setSavingOutcome(true);
    try {
      const outcomeStatus =
        outcomeChoice === 'proceed'
          ? 'selected'
          : outcomeChoice === 'reject'
            ? 'rejected'
            : 'on_hold';
      await employerApi.post(`/interviews/${outcomeTarget._id}/feedback`, {
        rating: outcomeRating,
        recommendation: outcomeChoice,
        notes: outcomeNotes.trim() || `Marked as ${outcomeChoice === 'proceed' ? 'Success (Selected)' : outcomeChoice === 'reject' ? 'Failure (Rejected)' : 'On Hold'}`,
        outcomeStatus,
      });
      setFeedback(
        `Interview outcome recorded: ${outcomeChoice === 'proceed' ? 'Success (Selected)' : outcomeChoice === 'reject' ? 'Failure (Rejected)' : 'On Hold'}.`
      );
      setOutcomeTarget(null);
      setOutcomeNotes('');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to record interview outcome.');
    } finally {
      setSavingOutcome(false);
    }
  };

  const confirmJoining = async (placementId: string) => {
    setError('');
    setSavingPlacement(true);
    try {
      await employerApi.patch(`/placements/${placementId}/confirm-joining`);
      setFeedback('Candidate joining confirmation recorded.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to record candidate joining confirmation.');
    } finally {
      setSavingPlacement(false);
    }
  };

  const submitVerifyJoining = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    const trimmed = verifyEvidence.trim();
    if (trimmed.length < 3) {
      setError('Please enter joining verification evidence (at least 3 characters).');
      return;
    }
    setError('');
    setSavingPlacement(true);
    try {
      await employerApi.patch(`/placements/${verifyTarget._id}/verify-joining`, { evidence: trimmed });
      setFeedback('Employer joining verification recorded.');
      setVerifyTarget(null);
      setVerifyEvidence('');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to verify joining.');
    } finally {
      setSavingPlacement(false);
    }
  };

  const closePlacement = async (placementId: string) => {
    setError('');
    setSavingPlacement(true);
    try {
      await employerApi.patch(`/placements/${placementId}/close`);
      setFeedback('Placement closed successfully.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Placement closure blocked until candidate & employer verification are complete.');
    } finally {
      setSavingPlacement(false);
    }
  };

  const outcomeBadge = (i: any) => {
    const latest = Array.isArray(i.feedbacks) && i.feedbacks.length > 0
      ? i.feedbacks[i.feedbacks.length - 1]
      : null;
    if (!latest) return null;
    if (latest.recommendation === 'proceed') {
      return (
        <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
          Success • Selected ({latest.rating}/5)
        </span>
      );
    }
    if (latest.recommendation === 'reject') {
      return (
        <span className="inline-block rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
          Failure • Rejected ({latest.rating}/5)
        </span>
      );
    }
    return (
      <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
        On Hold ({latest.rating}/5)
      </span>
    );
  };

  const offerStatusBadgeClass = (status: string) => {
    if (status === 'accepted') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    if (status === 'declined' || status === 'withdrawn') return 'border-red-200 bg-red-50 text-red-700';
    return 'border-blue-200 bg-blue-50 text-blue-700';
  };

  const placementStatusBadgeClass = (status: string) => {
    if (status === 'closed') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    if (status === 'joined_verified') return 'border-blue-200 bg-blue-50 text-blue-700';
    return 'border-amber-200 bg-amber-50 text-amber-800';
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold">Interviews, Offers &amp; Placements</h1>
          <p className="mt-1 text-xs text-[#5C6460]">
            Track scheduled interviews, record outcomes, release and manage offers, and verify candidate placements through onboarding.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openIssueOfferModal()}
          className="rounded-xl bg-[#2C4364] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F3048]"
        >
          + Issue Offer
        </button>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] p-3 text-xs text-[#1F3048]">{feedback}</div>}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Interviews Column */}
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <h2 className="font-serif text-lg font-bold">Interviews ({interviews.length})</h2>
          <div className="mt-3 space-y-3 text-xs">
            {interviews.length === 0 ? (
              <p className="rounded-xl bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                No interviews scheduled yet.
              </p>
            ) : (
              interviews.map((i) => {
                const latestFeedback = Array.isArray(i.feedbacks) && i.feedbacks.length > 0
                  ? i.feedbacks[i.feedbacks.length - 1]
                  : null;
                const appIdStr = String(i.applicationId?._id || i.applicationId || '');
                const canQuickOffer =
                  appIdStr &&
                  latestFeedback?.recommendation === 'proceed' &&
                  !activeOfferAppIds.has(appIdStr);
                return (
                  <div key={i._id} className="space-y-1.5 border-b border-[#E2E6E3] pb-3 last:border-0">
                    <p className="font-semibold text-[#151515]">
                      {i.candidateId?.fullName || 'Candidate'} ({i.jobId?.title || i.requirementId?.title || 'Role'})
                    </p>
                    <p className="text-[#5C6460]">
                      {formatDateTimeIST(i.scheduledAt)} • <span className="capitalize">{i.status}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {outcomeBadge(i)}
                    </div>
                    {(latestFeedback?.notes || i.feedback) && (
                      <p className="rounded-lg bg-[#F7F8F6] px-2.5 py-1.5 text-[11px] text-[#5C6460]">
                        {latestFeedback?.notes || i.feedback}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOutcomeTarget(i);
                          setOutcomeChoice(latestFeedback?.recommendation || 'proceed');
                          setOutcomeRating(latestFeedback?.rating || 4);
                          setOutcomeNotes(latestFeedback?.notes || '');
                        }}
                        className="rounded border border-[#2C4364] bg-[#EAEFF5] px-2 py-0.5 font-semibold text-[#2C4364] hover:bg-[#dce5f0]"
                      >
                        {latestFeedback ? 'Update Outcome' : 'Record Outcome'}
                      </button>
                      {canQuickOffer && (
                        <button
                          type="button"
                          onClick={() => openIssueOfferModal(appIdStr)}
                          className="rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-700"
                        >
                          Issue Offer
                        </button>
                      )}
                      {i.status !== 'completed' && i.status !== 'cancelled' && (
                        <>
                          <button type="button" onClick={() => remindInterview(i._id)} className="rounded border border-[#E2E6E3] px-2 py-0.5">Remind</button>
                          <button type="button" onClick={() => updateInterview(i._id, 'completed')} className="rounded border border-emerald-300 px-2 py-0.5 text-emerald-700">Complete</button>
                          <button type="button" onClick={() => updateInterview(i._id, 'rescheduled')} className="rounded border border-[#E2E6E3] px-2 py-0.5">Reschedule</button>
                          <button type="button" onClick={() => updateInterview(i._id, 'cancelled')} className="rounded border border-red-300 px-2 py-0.5 text-red-700">Cancel</button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Offers Column */}
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-bold">Offers ({offers.length})</h2>
            <button
              type="button"
              onClick={() => openIssueOfferModal()}
              className="rounded-lg border border-[#2C4364] px-2.5 py-1 text-[11px] font-semibold text-[#2C4364] hover:bg-[#EAEFF5]"
            >
              + New
            </button>
          </div>
          <p className="mt-0.5 text-[11px] text-[#5C6460]">
            Job offers extended to candidates after selection.
          </p>
          <div className="mt-3 space-y-3 text-xs">
            {offers.length === 0 ? (
              <div className="rounded-xl bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460] space-y-2">
                <p>No offers extended yet. Issue an offer to a selected candidate to begin onboarding.</p>
                {eligibleAppsForOffer.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openIssueOfferModal()}
                    className="rounded-lg bg-[#2C4364] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1F3048]"
                  >
                    Issue First Offer
                  </button>
                )}
              </div>
            ) : (
              offers.map((o) => {
                const candidateName = o.candidateId?.fullName || 'Candidate';
                const jobTitle = o.applicationId?.jobId?.title || o.jobTitle || 'Role';
                return (
                  <div key={o._id} className="space-y-1.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/50 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#151515]">{candidateName}</p>
                        <p className="truncate text-[11px] text-[#5C6460]">{jobTitle}</p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${offerStatusBadgeClass(o.status)}`}>
                        {o.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#151515]">
                      <strong>{formatINR(o.offeredCTCINR)}</strong> • Joining: {o.joiningDate ? String(o.joiningDate).slice(0, 10) : '—'}
                    </p>
                    {o.candidateResponseNote && (
                      <p className="rounded bg-white px-2 py-1 text-[11px] text-[#5C6460]">
                        Note: {o.candidateResponseNote}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setDetailOffer(o)}
                        className="rounded border border-[#E2E6E3] bg-white px-2 py-0.5 font-medium text-[#151515] hover:border-[#2C4364]"
                      >
                        Details
                      </button>
                      {['released', 'accepted'].includes(o.status) && (
                        <button
                          type="button"
                          onClick={() => openEditOfferModal(o)}
                          className="rounded border border-[#2C4364] bg-white px-2 py-0.5 font-medium text-[#2C4364] hover:bg-[#EAEFF5]"
                        >
                          Edit
                        </button>
                      )}
                      {o.status === 'released' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setOfferStatusNote('');
                              setOfferStatusTarget({ offer: o, nextStatus: 'accepted' });
                            }}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700"
                          >
                            Mark Accepted
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOfferStatusNote('');
                              setOfferStatusTarget({ offer: o, nextStatus: 'declined' });
                            }}
                            className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800"
                          >
                            Declined
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOfferStatusNote('');
                              setOfferStatusTarget({ offer: o, nextStatus: 'withdrawn' });
                            }}
                            className="rounded border border-red-300 bg-white px-2 py-0.5 font-medium text-red-700"
                          >
                            Withdraw
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Placements Column */}
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <h2 className="font-serif text-lg font-bold">Placements ({placements.length})</h2>
          <p className="mt-0.5 text-[11px] text-[#5C6460]">
            Confirmed hires and dual-verified onboarding status.
          </p>
          <div className="mt-3 space-y-3 text-xs">
            {placements.length === 0 ? (
              <p className="rounded-xl bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                No placements tracked yet. A placement record is created automatically when an offer is released.
              </p>
            ) : (
              placements.map((p) => {
                const jobTitle = p.applicationId?.jobId?.title || p.clientId?.companyName || 'Role';
                const canClose =
                  p.status !== 'closed' &&
                  Boolean(p.joiningConfirmedByCandidate) &&
                  Boolean(p.employerVerificationEvidence) &&
                  Boolean(p.employerVerifiedAt);
                return (
                  <div key={p._id} className="space-y-2 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/50 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#151515]">{p.candidateId?.fullName || 'Candidate'}</p>
                        <p className="truncate text-[11px] text-[#5C6460]">{jobTitle}</p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${placementStatusBadgeClass(p.status)}`}>
                        {String(p.status || '').replace(/_/g, ' ')}
                      </span>
                    </div>
                    {p.offerId?.offeredCTCINR ? (
                      <p className="text-[11px] text-[#151515]">
                        <strong>{formatINR(p.offerId.offeredCTCINR)}</strong>
                        {p.offerId.joiningDate ? ` • Joining: ${String(p.offerId.joiningDate).slice(0, 10)}` : ''}
                      </p>
                    ) : null}
                    <div className="space-y-1 text-[11px]">
                      <p className={p.joiningConfirmedByCandidate ? 'text-emerald-700' : 'text-[#5C6460]'}>
                        {p.joiningConfirmedByCandidate ? '✓' : '○'} Candidate Joining Confirmed
                      </p>
                      <p className={p.employerVerifiedAt ? 'text-emerald-700' : 'text-[#5C6460]'}>
                        {p.employerVerifiedAt ? '✓' : '○'} Employer Verified
                        {p.employerVerificationEvidence ? ` (${p.employerVerificationEvidence})` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setDetailPlacement(p)}
                        className="rounded border border-[#E2E6E3] bg-white px-2 py-0.5 font-medium text-[#151515] hover:border-[#2C4364]"
                      >
                        Details
                      </button>
                      {p.status !== 'closed' && !p.joiningConfirmedByCandidate && (
                        <button
                          type="button"
                          disabled={savingPlacement}
                          onClick={() => confirmJoining(p._id)}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700"
                        >
                          Confirm Joining
                        </button>
                      )}
                      {p.status !== 'closed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setVerifyEvidence(p.employerVerificationEvidence || '');
                            setVerifyTarget(p);
                          }}
                          className="rounded border border-[#2C4364] bg-white px-2 py-0.5 font-medium text-[#2C4364] hover:bg-[#EAEFF5]"
                        >
                          {p.employerVerifiedAt ? 'Update Verification' : 'Verify Joining'}
                        </button>
                      )}
                      {p.status !== 'closed' && (
                        <button
                          type="button"
                          disabled={!canClose || savingPlacement}
                          onClick={() => closePlacement(p._id)}
                          title={canClose ? 'Close placement' : 'Requires both candidate confirmation and employer verification'}
                          className="rounded bg-[#2C4364] px-2 py-0.5 font-semibold text-white hover:bg-[#1F3048] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          Close Placement
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Record Interview Outcome Modal */}
      {outcomeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setOutcomeTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-lg font-bold text-[#151515]">Record Interview Outcome</h3>
            <p className="mt-0.5 text-xs text-[#5C6460]">
              {outcomeTarget.candidateId?.fullName} — {outcomeTarget.jobId?.title || outcomeTarget.requirementId?.title}
            </p>
            <form onSubmit={submitOutcome} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Outcome</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'proceed', label: 'Success (Select)', cls: 'border-emerald-300 bg-emerald-50 text-emerald-700' },
                    { value: 'hold', label: 'On Hold', cls: 'border-amber-300 bg-amber-50 text-amber-800' },
                    { value: 'reject', label: 'Failure (Reject)', cls: 'border-red-300 bg-red-50 text-red-700' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setOutcomeChoice(opt.value as any)}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition ${
                        outcomeChoice === opt.value
                          ? opt.cls
                          : 'border-[#E2E6E3] bg-white text-[#5C6460]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Rating (1–5)</label>
                <select
                  value={outcomeRating}
                  onChange={(e) => setOutcomeRating(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} / 5</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Outcome Notes *</label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={outcomeNotes}
                  onChange={(e) => setOutcomeNotes(e.target.value)}
                  placeholder="Summarize interview performance and reason for outcome..."
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOutcomeTarget(null)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 font-semibold text-[#5C6460]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOutcome}
                  className="rounded-xl bg-[#2C4364] px-4 py-2 font-semibold text-white hover:bg-[#1F3048] disabled:opacity-60"
                >
                  {savingOutcome ? 'Saving...' : 'Save Outcome'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue / Edit Offer Modal */}
      {showOfferModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setShowOfferModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-lg font-bold text-[#151515]">
              {editingOffer ? 'Edit Job Offer' : 'Issue Job Offer'}
            </h3>
            <p className="mt-0.5 text-xs text-[#5C6460]">
              {editingOffer
                ? `${editingOffer.candidateId?.fullName || 'Candidate'} — ${editingOffer.applicationId?.jobId?.title || 'Role'}`
                : 'Release a formal offer and automatically start onboarding placement tracking.'}
            </p>
            <form onSubmit={submitOfferForm} className="mt-4 space-y-3 text-xs">
              {!editingOffer && (
                <div>
                  <label className="mb-1 block font-semibold text-[#151515]">Candidate Application *</label>
                  {eligibleAppsForOffer.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                      No eligible applications without an active offer. Select or shortlist a candidate first.
                    </p>
                  ) : (
                    <select
                      required
                      value={offerForm.applicationId}
                      onChange={(e) => setOfferForm({ ...offerForm, applicationId: e.target.value })}
                      className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Select candidate...</option>
                      {eligibleAppsForOffer.map((a) => (
                        <option key={a._id} value={a._id}>
                          {a.candidateId?.fullName || 'Candidate'} — {a.jobId?.title || 'Role'} ({String(a.status).replace(/_/g, ' ')})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Offered Annual CTC (INR) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={offerForm.offeredCTCINR}
                  onChange={(e) => setOfferForm({ ...offerForm, offeredCTCINR: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Proposed Joining Date *</label>
                <input
                  type="date"
                  min={todayIst}
                  required
                  value={offerForm.joiningDate}
                  onChange={(e) => setOfferForm({ ...offerForm, joiningDate: e.target.value })}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Pre-joining Milestones (comma separated)</label>
                <input
                  value={offerForm.milestonesText}
                  onChange={(e) => setOfferForm({ ...offerForm, milestonesText: e.target.value })}
                  placeholder="Document Verification, Joining Confirmation"
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOfferModal(false)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 font-semibold text-[#5C6460]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOffer || (!editingOffer && eligibleAppsForOffer.length === 0)}
                  className="rounded-xl bg-[#2C4364] px-4 py-2 font-semibold text-white hover:bg-[#1F3048] disabled:opacity-60"
                >
                  {savingOffer ? 'Saving...' : editingOffer ? 'Save Changes' : 'Release Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offer Status Update Modal */}
      {offerStatusTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setOfferStatusTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-lg font-bold text-[#151515] capitalize">
              Mark Offer {offerStatusTarget.nextStatus}
            </h3>
            <p className="mt-0.5 text-xs text-[#5C6460]">
              {offerStatusTarget.offer.candidateId?.fullName || 'Candidate'} — {formatINR(offerStatusTarget.offer.offeredCTCINR)}
            </p>
            <form onSubmit={submitOfferStatusChange} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">Notes / Reason (optional)</label>
                <textarea
                  rows={3}
                  value={offerStatusNote}
                  onChange={(e) => setOfferStatusNote(e.target.value)}
                  placeholder={`Add details about marking this offer ${offerStatusTarget.nextStatus}...`}
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOfferStatusTarget(null)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 font-semibold text-[#5C6460]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOffer}
                  className="rounded-xl bg-[#2C4364] px-4 py-2 font-semibold text-white hover:bg-[#1F3048] disabled:opacity-60"
                >
                  {savingOffer ? 'Updating...' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offer Details Modal */}
      {detailOffer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setDetailOffer(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#E2E6E3] pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#151515]">Offer Details</h3>
                <p className="text-[#5C6460]">{detailOffer.candidateId?.fullName || 'Candidate'}</p>
              </div>
              <button type="button" onClick={() => setDetailOffer(null)} className="rounded px-2 py-1 text-[#5C6460] hover:bg-[#F7F8F6]">✕</button>
            </div>
            <div className="space-y-2">
              <p><strong>Role:</strong> {detailOffer.applicationId?.jobId?.title || '—'}</p>
              <p><strong>Email:</strong> {detailOffer.candidateId?.email || '—'}</p>
              <p><strong>Offered CTC:</strong> {formatINR(detailOffer.offeredCTCINR)}</p>
              <p><strong>Joining Date:</strong> {detailOffer.joiningDate ? String(detailOffer.joiningDate).slice(0, 10) : '—'}</p>
              <p><strong>Status:</strong> <span className="capitalize font-semibold">{detailOffer.status}</span></p>
              <p><strong>Milestones:</strong> {(detailOffer.preJoiningMilestones ?? []).join(', ') || '—'}</p>
              {detailOffer.candidateResponseNote && (
                <p><strong>Response Note:</strong> {detailOffer.candidateResponseNote}</p>
              )}
              {detailOffer.candidateRespondedAt && (
                <p><strong>Responded At:</strong> {formatDateTimeIST(detailOffer.candidateRespondedAt)}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Verify Joining Modal */}
      {verifyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setVerifyTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-lg font-bold text-[#151515]">Verify Candidate Joining</h3>
            <p className="mt-0.5 text-xs text-[#5C6460]">
              {verifyTarget.candidateId?.fullName || 'Candidate'} — {verifyTarget.applicationId?.jobId?.title || 'Role'}
            </p>
            <form onSubmit={submitVerifyJoining} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#151515]">HR Verification Evidence / Confirmation *</label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={verifyEvidence}
                  onChange={(e) => setVerifyEvidence(e.target.value)}
                  placeholder="e.g. Employee ID EMP-1042 issued, signed joining form verified by HR..."
                  className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="rounded-xl border border-[#E2E6E3] px-4 py-2 font-semibold text-[#5C6460]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlacement}
                  className="rounded-xl bg-[#2C4364] px-4 py-2 font-semibold text-white hover:bg-[#1F3048] disabled:opacity-60"
                >
                  {savingPlacement ? 'Saving...' : 'Save Verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Placement Details Modal */}
      {detailPlacement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setDetailPlacement(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#E2E6E3] pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#151515]">Placement Details</h3>
                <p className="text-[#5C6460]">{detailPlacement.candidateId?.fullName || 'Candidate'}</p>
              </div>
              <button type="button" onClick={() => setDetailPlacement(null)} className="rounded px-2 py-1 text-[#5C6460] hover:bg-[#F7F8F6]">✕</button>
            </div>
            <div className="space-y-2">
              <p><strong>Role:</strong> {detailPlacement.applicationId?.jobId?.title || '—'}</p>
              <p><strong>Status:</strong> <span className="capitalize font-semibold">{String(detailPlacement.status || '').replace(/_/g, ' ')}</span></p>
              <p><strong>Channel:</strong> <span className="capitalize">{detailPlacement.hiringChannel || 'direct'}</span></p>
              <p><strong>Offered CTC:</strong> {detailPlacement.offerId?.offeredCTCINR ? formatINR(detailPlacement.offerId.offeredCTCINR) : '—'}</p>
              <p><strong>Expected Joining:</strong> {detailPlacement.offerId?.joiningDate ? String(detailPlacement.offerId.joiningDate).slice(0, 10) : '—'}</p>
              <p><strong>Candidate Confirmed:</strong> {detailPlacement.joiningConfirmedByCandidate ? `Yes (${detailPlacement.joiningConfirmedAt ? formatDateTimeIST(detailPlacement.joiningConfirmedAt) : 'Recorded'})` : 'Pending'}</p>
              <p><strong>Employer Verified:</strong> {detailPlacement.employerVerifiedAt ? `Yes (${formatDateTimeIST(detailPlacement.employerVerifiedAt)})` : 'Pending'}</p>
              {detailPlacement.employerVerificationEvidence && (
                <p><strong>Verification Evidence:</strong> {detailPlacement.employerVerificationEvidence}</p>
              )}
              {detailPlacement.closedAt && (
                <p><strong>Closed At:</strong> {formatDateTimeIST(detailPlacement.closedAt)}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ManagedRequestsView() {
  const [requests, setRequests] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [form, setForm] = useState({
    jobTitle: '',
    headcount: 1,
    description: '',
    skillsText: '',
    qualifications: 'B.Tech',
    location: 'Bengaluru',
    workMode: 'On-site',
    priority: 'medium',
  });
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingJob, setEditingJob] = useState<any>(null);
  const [selectedJob, setSelectedJob] = useState<any>(null);

  const load = () => {
    Promise.all([
      employerApi.get('/companies/recruitment-requests'),
      employerApi.get('/companies/managed-submissions'),
    ])
      .then(([r, s]) => {
        setRequests(r.data?.data ?? []);
        setSubmissions(s.data?.data ?? []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await employerApi.post('/companies/recruitment-requests', {
        ...form,
        headcount: Number(form.headcount),
        skills: form.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setFeedback('Managed recruitment request submitted.');
      setForm({ ...form, jobTitle: '', description: '', skillsText: '' });
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to submit request.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold">Managed Recruitment Requests</h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          Request dedicated hiring support from Essprout&apos;s recruitment team (HR Managers &amp; recruiters) to source, screen, and submit qualified candidates for your job vacancies.
        </p>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {feedback && <div className="rounded-xl border border-[#2C4364]/30 bg-[#EAEFF5] p-3 text-xs text-[#1F3048]">{feedback}</div>}

      <form onSubmit={submitRequest} className="grid gap-3 rounded-2xl border border-[#E2E6E3] bg-white p-5 sm:grid-cols-3 sm:items-end">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5C6460]">Job Title *</label>
          <input required placeholder="Job Title" value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5C6460]">Number of Openings *</label>
          <input required type="number" min={1} placeholder="Headcount" value={form.headcount} onChange={(e) => setForm({ ...form, headcount: Number(e.target.value) })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5C6460]">Location *</label>
          <input required placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5C6460]">Required Skills *</label>
          <input required placeholder="Skills (comma separated)" value={form.skillsText} onChange={(e) => setForm({ ...form, skillsText: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5C6460]">Qualifications *</label>
          <input required placeholder="Qualifications" value={form.qualifications} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-[#5C6460]">Priority</label>
          <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm">
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <label className="block text-xs font-medium text-[#5C6460]">Requirement Description *</label>
          <textarea required rows={2} placeholder="Requirement description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="rounded-xl bg-[#2C4364] px-4 py-2.5 text-xs font-semibold text-white">Submit Request</button>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <h2 className="font-serif text-lg font-bold">My Requests ({requests.length})</h2>
          <p className="mt-0.5 text-[11px] text-[#5C6460]">
            Track hiring requests sent to Essprout&apos;s recruitment team and their invoice status.
          </p>
          <div className="mt-3 space-y-2 text-xs">
            {requests.length === 0 ? (
              <p className="rounded-xl bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                No managed requests submitted yet. Use the form above to request dedicated sourcing support.
              </p>
            ) : (
              requests.map((r) => (
                <div key={r._id} className="flex justify-between border-b border-[#E2E6E3] pb-1.5">
                  <span>{r.jobTitle} (x{r.headcount})</span>
                  <span className="capitalize font-semibold">{r.status.replace('_', ' ')} • Invoice: {r.invoiceStatus}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2E6E3] bg-white p-5">
          <h2 className="font-serif text-lg font-bold">Authorized Candidate Submissions ({submissions.length})</h2>
          <p className="mt-0.5 text-[11px] text-[#5C6460]">
            Pre-screened candidates shortlisted and submitted by Essprout for your approved requests.
          </p>
          <div className="mt-3 space-y-2 text-xs">
            {submissions.length === 0 ? (
              <p className="rounded-xl bg-[#F7F8F6] px-3 py-4 text-center text-[#5C6460]">
                No candidate submissions yet. Shortlisted candidates will appear here once Essprout shares them.
              </p>
            ) : (
              submissions.map((s) => (
                <div key={s._id} className="flex justify-between border-b border-[#E2E6E3] pb-1.5">
                  <span>{s.candidateId?.fullName} — {s.requirementId?.title}</span>
                  <span className="capitalize font-semibold text-[#1F3048]">{s.stage}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
