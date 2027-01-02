import React, { useEffect, useState } from 'react';
import { formatDateTimeIST } from '@essprout/utils';
import { COMPANY_VERIFICATION_TRANSITIONS } from '@essprout/constants';
import type { CompanyVerificationStatus } from '@essprout/types';
import { Building2, MapPin, Users, Briefcase, CheckCircle2, X, Search, FileText, Download, Eye, RefreshCw } from 'lucide-react';
import { adminApi } from '../lib/api';
import {
  downloadDocFile,
  getPreviewBlobUrl,
  isImageDocUrl,
  isPdfDocUrl,
  revokePreviewUrl,
  type PreviewUrlResult,
} from '../lib/docPreview';

interface CompanyRow {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  logoUrl?: string;
  logo?: string;
  companyLogo?: string;
  industry: string;
  location: string;
  verificationStatus: string;
  ownerId?: { fullName: string; email: string };
  hrManagersCount?: number;
  hrEmployeesCount?: number;
  jobsCount?: number;
  applicationsCount?: number;
  selectedCount?: number;
  createdAt: string;
}

export function EmployersView() {
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchField, setSearchField] = useState<'all' | 'company' | 'owner' | 'email'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);
  const [detail, setDetail] = useState<any>(null);
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string } | null>(null);
  const [previewResolved, setPreviewResolved] = useState<PreviewUrlResult | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!previewDoc?.url) {
      setPreviewResolved(null);
      return;
    }
    const next = getPreviewBlobUrl(previewDoc.url);
    setPreviewResolved(next);
    return () => revokePreviewUrl(next);
  }, [previewDoc?.url]);

  const loadCompanies = (showToast = false) => {
    setLoading(true);
    setError('');
    const params: Record<string, string | number> = { _t: Date.now() };
    if (statusFilter) params.status = statusFilter;
    adminApi
      .get('/admin/companies', { params })
      .then((res) => {
        setCompanies(res.data?.data ?? []);
        if (showToast) setFeedback('Employer list refreshed.');
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load companies.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCompanies();
  }, [statusFilter]);

  useEffect(() => {
    if (!detail?.company) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [detail?.company]);

  const openVerification = async (id: string) => {
    setError('');
    try {
      const { data } = await adminApi.get(`/admin/companies/${id}/verification`);
      setDetail(data.data);
      setReason('');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to fetch verification details.');
    }
  };

  const handleDecision = async (
    companyId: string,
    status: CompanyVerificationStatus
  ): Promise<boolean> => {
    const decisionReason = reason.trim() || `Marked as ${status.replace('_', ' ')} by Admin`;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await adminApi.patch(`/companies/${companyId}/verify`, { status, reason: decisionReason });
      setFeedback(`Company status updated to ${status.replace('_', ' ')}.`);
      await openVerification(companyId);
      loadCompanies();
      return true;
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update company verification status.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 overflow-x-clip sm:space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#151515] sm:text-3xl">Employer Management</h1>
        <p className="mt-1 text-xs text-[#5C6460] sm:text-sm">
          Review company registrations, verification documents, authorised company users, and approval history.
        </p>
      </div>

      {error && !detail?.company && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}
      {feedback && !detail?.company && (
        <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] px-4 py-3 text-xs text-[#152638]">
          {feedback}
        </div>
      )}

      <div className="w-full min-w-0 sm:rounded-2xl sm:border sm:border-[#E2E6E3] sm:bg-white sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#E2E6E3] bg-white p-3 sm:gap-3 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-2 sm:max-w-xl sm:flex-row sm:items-center">
            <select
              aria-label="Search field"
              value={searchField}
              onChange={(e) => setSearchField(e.target.value as 'all' | 'company' | 'owner' | 'email')}
              className="w-full shrink-0 rounded-xl border border-[#E2E6E3] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#1E354D] focus:outline-none sm:w-40"
            >
              <option value="all">All Fields</option>
              <option value="company">Company</option>
              <option value="owner">Owner</option>
              <option value="email">Email</option>
            </select>
            <div className="relative w-full min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C6460]" />
              <input
                type="text"
                placeholder={
                  searchField === 'company'
                    ? 'Search company name...'
                    : searchField === 'owner'
                    ? 'Search owner name...'
                    : searchField === 'email'
                    ? 'Search email address...'
                    : 'Search...'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-[#E2E6E3] py-2 pl-9 pr-3.5 text-sm focus:border-[#1E354D] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm sm:flex-none sm:px-3.5"
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="docs_requested">Docs Requested</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>
            <button
              type="button"
              onClick={() => loadCompanies(true)}
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E2E6E3] px-4 py-2 text-sm font-medium hover:border-[#1E354D] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-56 animate-pulse rounded-2xl border border-[#E2E6E3] bg-[#F7F8F6]" />
              ))}
            </div>
          ) : companies.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E6E3] bg-[#F7F8F6] p-10 text-center sm:p-12">
              <Building2 className="mx-auto h-10 w-10 text-[#5C6460]/40" />
              <p className="mt-2 text-sm font-semibold text-[#151515]">No companies found.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {companies
                .filter((c) => {
                  const q = search.trim().toLowerCase();
                  if (!q) return true;
                  const companyName = (c.name || '').toLowerCase();
                  const ownerName = (c.ownerId?.fullName || '').toLowerCase();
                  const ownerEmail = (c.ownerId?.email || '').toLowerCase();
                  const companyEmail = (c.email || '').toLowerCase();
                  if (searchField === 'company') return companyName.includes(q);
                  if (searchField === 'owner') return ownerName.includes(q);
                  if (searchField === 'email') return ownerEmail.includes(q) || companyEmail.includes(q);
                  return (
                    companyName.includes(q) ||
                    ownerName.includes(q) ||
                    ownerEmail.includes(q) ||
                    companyEmail.includes(q) ||
                    (c.location || '').toLowerCase().includes(q)
                  );
                })
                .map((c) => {
                const statusColor =
                  c.verificationStatus === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : c.verificationStatus === 'rejected' || c.verificationStatus === 'suspended'
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200';
                return (
                  <div
                    key={c._id}
                    onClick={() => openVerification(c._id)}
                    className="flex h-full w-full min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#1E354D]/50 hover:shadow-md sm:p-5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] text-sm font-bold text-[#1E354D] sm:h-12 sm:w-12 sm:text-base">
                            {c.logoUrl || c.logo || c.companyLogo ? (
                              <img
                                src={c.logoUrl || c.logo || c.companyLogo}
                                alt={c.name}
                                className="h-full w-full object-contain p-1"
                              />
                            ) : (
                              (c.name || 'C').charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-sm font-bold text-[#151515] sm:text-base">{c.name}</h3>
                            <p className="flex min-w-0 items-center gap-1 truncate text-xs text-[#5C6460]">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate">{c.industry} • {c.location}</span>
                            </p>
                          </div>
                        </div>
                        <span
                          className={`max-w-[100px] shrink-0 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize sm:max-w-none sm:px-2.5 ${statusColor}`}
                        >
                          {c.verificationStatus.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F7F8F6] p-3 text-center">
                        <div>
                          <p className="text-sm font-bold text-[#151515]">{c.hrManagersCount ?? '—'}</p>
                          <p className="text-[10px] text-[#5C6460]">HR Mgrs</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[#151515]">{c.jobsCount ?? '—'}</p>
                          <p className="text-[10px] text-[#5C6460]">Jobs</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[#1E354D]">{c.selectedCount ?? '—'}</p>
                          <p className="text-[10px] text-[#5C6460]">Selected</p>
                        </div>
                      </div>

                      <p className="mt-3 truncate text-xs text-[#5C6460]">
                        Owner: <span className="font-medium text-[#151515]">{c.ownerId?.fullName || '—'}</span> ({c.ownerId?.email || c.email})
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openVerification(c._id);
                      }}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#152638]"
                    >
                      View Details
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {detail?.company && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2.5 backdrop-blur-sm sm:p-4"
          onClick={() => setDetail(null)}
        >
          <div
            className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed compact header */}
            <div className="shrink-0 border-b border-[#E2E6E3] bg-white px-3.5 py-3 sm:px-5 sm:py-3.5">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] text-sm font-bold text-[#1E354D] sm:h-11 sm:w-11">
                    {detail.company.logoUrl ? (
                      <img
                        src={detail.company.logoUrl}
                        alt={detail.company.name}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      (detail.company.name || 'C').charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="truncate font-serif text-base font-bold text-[#151515] sm:text-xl">
                        {detail.company.name}
                      </h2>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${
                          detail.company.verificationStatus === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : detail.company.verificationStatus === 'rejected' ||
                              detail.company.verificationStatus === 'suspended'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {String(detail.company.verificationStatus || '').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[#5C6460]">
                      {detail.company.email} • {detail.company.phone || '—'} • {detail.company.location || '—'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Close details"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#5C6460] hover:bg-[#F7F8F6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:space-y-5 sm:p-5">
              <div className="grid gap-3.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] p-3.5 text-xs sm:grid-cols-2 sm:gap-4 sm:p-4">
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-4">
                  <h3 className="mb-3 border-b border-[#E2E6E3] pb-2 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Basic Info</h3>
                  <div className="space-y-2 leading-relaxed">
                    <p><span className="font-semibold text-[#151515]">Legal Name:</span> <span className="text-[#5C6460]">{detail.company.legalName || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Display Name:</span> <span className="text-[#5C6460]">{detail.company.displayName || detail.company.name || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Industry:</span> <span className="text-[#5C6460]">{detail.company.industry || '—'}</span></p>
                    <p className="break-words"><span className="font-semibold text-[#151515]">Website:</span> <span className="text-[#5C6460]">{detail.company.website || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Profile Status:</span> <span className="capitalize font-semibold text-[#151515]">{detail.company.profileStatus || 'incomplete'}</span> <span className="text-[#5C6460]">({detail.company.profileCompletionPercent ?? 0}%)</span></p>
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-4">
                  <h3 className="mb-3 border-b border-[#E2E6E3] pb-2 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Address</h3>
                  <div className="space-y-2 leading-relaxed">
                    <p><span className="font-semibold text-[#151515]">Country:</span> <span className="text-[#5C6460]">{detail.company.country || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">State / District:</span> <span className="text-[#5C6460]">{[detail.company.state, detail.company.district].filter(Boolean).join(', ') || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">City / Pincode:</span> <span className="text-[#5C6460]">{[detail.company.city, detail.company.pinCode].filter(Boolean).join(' - ') || '—'}</span></p>
                    <p className="break-words"><span className="font-semibold text-[#151515]">Area / Address:</span> <span className="text-[#5C6460]">{[detail.company.areaStreet, detail.company.address].filter(Boolean).join(', ') || '—'}</span></p>
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-4">
                  <h3 className="mb-3 border-b border-[#E2E6E3] pb-2 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Business Info</h3>
                  <div className="space-y-2 leading-relaxed">
                    <p><span className="font-semibold text-[#151515]">Company Type:</span> <span className="text-[#5C6460]">{detail.company.businessType || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Established:</span> <span className="text-[#5C6460]">{detail.company.yearOfEstablishment || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Company Size:</span> <span className="text-[#5C6460]">{detail.company.size || '—'}</span></p>
                    <p className="break-all"><span className="font-semibold text-[#151515]">LinkedIn:</span> <span className="text-[#5C6460]">{detail.company.linkedinUrl || '—'}</span></p>
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-4">
                  <h3 className="mb-3 border-b border-[#E2E6E3] pb-2 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Legal &amp; Registration</h3>
                  <div className="space-y-2 leading-relaxed">
                    <p><span className="font-semibold text-[#151515]">PAN:</span> <span className="font-mono text-[#5C6460]">{detail.company.pan || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Aadhaar:</span> <span className="font-mono text-[#5C6460]">{detail.company.aadhaarNumber ? String(detail.company.aadhaarNumber).replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1-').slice(0, 14) : '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">CIN / LLPIN:</span> <span className="font-mono text-[#5C6460]">{detail.company.cinOrLlpin || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">GSTIN:</span> <span className="font-mono text-[#5C6460]">{detail.company.gstin || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">TAN:</span> <span className="font-mono text-[#5C6460]">{detail.company.tan || '—'}</span></p>
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-4 sm:col-span-2">
                  <h3 className="mb-3 border-b border-[#E2E6E3] pb-2 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Contact Person</h3>
                  <div className="grid gap-x-6 gap-y-2 leading-relaxed sm:grid-cols-2">
                    <p><span className="font-semibold text-[#151515]">Name:</span> <span className="text-[#5C6460]">{detail.company.contactPersonName || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Designation:</span> <span className="text-[#5C6460]">{detail.company.contactPersonDesignation || '—'}</span></p>
                    <p className="break-words"><span className="font-semibold text-[#151515]">Email:</span> <span className="text-[#5C6460]">{detail.company.contactPersonEmail || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Phone:</span> <span className="text-[#5C6460]">{detail.company.contactPersonPhone || '—'}{detail.company.contactPersonAltPhone ? ` / ${detail.company.contactPersonAltPhone}` : ''}</span></p>
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E6E3] bg-white p-4 sm:col-span-2">
                  <h3 className="mb-3 border-b border-[#E2E6E3] pb-2 text-[11px] font-bold uppercase tracking-wide text-[#5C6460]">Branding</h3>
                  <div className="space-y-2.5 leading-relaxed">
                    <p><span className="font-semibold text-[#151515]">Workplace:</span> <span className="text-[#5C6460]">{detail.company.workplaceType || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">About:</span> <span className="text-[#5C6460]">{detail.company.aboutCompany || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Mission:</span> <span className="text-[#5C6460]">{detail.company.mission || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Vision:</span> <span className="text-[#5C6460]">{detail.company.vision || '—'}</span></p>
                    <p><span className="font-semibold text-[#151515]">Benefits:</span> <span className="text-[#5C6460]">{detail.company.benefits || '—'}</span></p>
                  </div>
                </div>
              </div>

          <div>
            <h3 className="text-xs font-semibold uppercase text-[#5C6460]">Verification Documents</h3>
            {(() => {
              const seenUrls = new Set<string>();
              const allDocs = [
                ...(detail.company?.documents ?? [])
                  .filter((d: any) => d?.url || d?.s3Key)
                  .map((d: any, idx: number) => ({
                    id: `${d.fileName || 'doc'}-${idx}`,
                    label: `${d.docType ? String(d.docType).toUpperCase() + ': ' : ''}${d.fileName || 'Document'}`,
                    url: String(d.url || d.s3Key || '').trim(),
                  })),
                ...(detail.signedDocuments ?? []).map((d: any) => ({
                  id: d.key,
                  label: d.fileName || d.key,
                  url: String(d.url || '').trim(),
                })),
              ].filter((d) => {
                if (!d.url || seenUrls.has(d.url)) return false;
                seenUrls.add(d.url);
                return true;
              });
              if (allDocs.length === 0) {
                return <p className="mt-1 text-xs text-[#5C6460]">No documents uploaded.</p>;
              }
              return (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {allDocs.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2 font-medium text-[#151515]">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[#1E354D]" />
                        <span className="truncate">{d.label}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const raw = String(d.url || '').trim();
                            if (!raw) return;
                            setPreviewDoc({ label: d.label, url: raw });
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1E354D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#152638]"
                        >
                          <Eye className="h-3 w-3" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const raw = String(d.url || '').trim();
                            if (!raw) return;
                            downloadDocFile(
                              raw,
                              d.label.replace(/^[A-Z]+:\s*/i, '').replace(/[^\w.-]+/g, '_') || 'document'
                            );
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E354D] hover:border-[#1E354D]"
                        >
                          <Download className="h-3 w-3" /> Download
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase text-[#5C6460]">
              HR &amp; Recruitment Managers ({(detail.authorisedUsers ?? []).length})
            </h3>
            <div className="mt-1 space-y-1 text-xs">
              {(detail.authorisedUsers ?? []).map((u: any) => (
                <div key={u._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6E3] py-1.5">
                  <div className="min-w-0 break-all">
                    <span className="font-medium text-[#151515]">{u.fullName}</span>
                    <span className="ml-1.5 text-[#5C6460]">({u.email})</span>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#FFF4DC] px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#152638]">
                    {u.role.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F7F8F6] p-3 text-center sm:grid-cols-5">
              <div>
                <p className="text-base font-bold text-[#151515]">
                  {detail.summary?.branchesCount ?? (detail.branches ?? []).length}
                </p>
                <p className="text-[10px] text-[#5C6460]">Branches</p>
              </div>
              <div>
                <p className="text-base font-bold text-[#151515]">
                  {detail.summary?.jobsCount ?? (detail.jobs ?? []).length}
                </p>
                <p className="text-[10px] text-[#5C6460]">Jobs</p>
              </div>
              <div>
                <p className="text-base font-bold text-[#151515]">
                  {detail.summary?.totalApplied ?? 0}
                </p>
                <p className="text-[10px] text-[#5C6460]">Applied</p>
              </div>
              <div>
                <p className="text-base font-bold text-[#1E354D]">
                  {detail.summary?.totalSelected ?? 0}
                </p>
                <p className="text-[10px] text-[#5C6460]">Selected</p>
              </div>
              <div>
                <p className="text-base font-bold text-[#152638]">
                  {detail.summary?.totalJoined ?? 0}
                </p>
                <p className="text-[10px] text-[#5C6460]">Joined</p>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase text-[#5C6460]">
              Company Branches ({(detail.branches ?? []).length})
            </h3>
            {(detail.branches ?? []).length === 0 ? (
              <p className="mt-1 text-xs text-[#5C6460]">No branches created yet.</p>
            ) : (
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {(detail.branches ?? []).map((b: any) => (
                  <div
                    key={b._id}
                    className="flex items-center justify-between rounded-xl border border-[#E2E6E3] bg-[#F7F8F6] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#151515]">{b.name}</p>
                      <p className="text-[11px] text-[#5C6460]">
                        {b.code} • {b.location}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        b.isActive === false
                          ? 'bg-red-50 text-red-700'
                          : 'bg-[#FFF4DC] text-[#152638]'
                      }`}
                    >
                      {b.isActive === false ? 'Suspended' : 'Active'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase text-[#5C6460]">
                Posted Jobs &amp; Hiring Funnel ({(detail.jobs ?? []).length})
              </h3>
            </div>
            {(detail.jobs ?? []).length === 0 ? (
              <p className="mt-1 text-xs text-[#5C6460]">No jobs posted yet.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-[#E2E6E3]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F8F6] text-[10px] uppercase text-[#5C6460]">
                    <tr>
                      <th className="px-3 py-2">Job Title</th>
                      <th className="px-3 py-2">Posted By</th>
                      <th className="px-3 py-2 text-center">Applied</th>
                      <th className="px-3 py-2 text-center">Selected</th>
                      <th className="px-3 py-2 text-center">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6E3]">
                    {(detail.jobs ?? []).map((j: any) => (
                      <tr key={j._id}>
                        <td className="px-3 py-2 font-medium text-[#151515]">{j.title}</td>
                        <td className="px-3 py-2 text-[#5C6460]">{j.postedBy || 'HR Team'}</td>
                        <td className="px-3 py-2 text-center font-semibold">{j.appliedCount ?? 0}</td>
                        <td className="px-3 py-2 text-center font-semibold text-[#1E354D]">
                          {j.selectedCount ?? 0}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold text-[#152638]">
                          {j.joinedCount ?? 0}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase text-[#5C6460]">Verification History</h3>
            <div className="mt-1 space-y-1 text-xs">
              {(detail.company.verificationHistory ?? []).map((h: any, idx: number) => (
                <div key={idx} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-b border-[#E2E6E3] pb-1.5">
                  <span className="min-w-0 break-words">{h.status} — {h.reason}</span>
                  <span className="shrink-0 text-[#5C6460]">{formatDateTimeIST(h.reviewedAt)}</span>
                </div>
              ))}
            </div>
          </div>

            </div>

            {/* Sticky compact footer actions */}
            <div className="shrink-0 space-y-2.5 border-t border-[#E2E6E3] bg-white px-3.5 py-3 sm:px-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}
              {feedback && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                    /reject|suspend/i.test(feedback)
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : /approved/i.test(feedback)
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {feedback}
                </div>
              )}
              {(() => {
                const currentStatus = detail.company.verificationStatus as CompanyVerificationStatus;
                const allowed = COMPANY_VERIFICATION_TRANSITIONS[currentStatus] ?? [];
                return (
                  <>
                    {currentStatus === 'rejected' && (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-800">
                        This employer registration is <span className="font-semibold">rejected</span>. You can approve it directly or reopen it for review to reconsider their documents.
                      </div>
                    )}
                    <input
                      type="text"
                      placeholder="Reviewer notes / reason..."
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      disabled={submitting}
                      className="w-full rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs disabled:opacity-60 sm:text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      {allowed.includes('approved') && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision(detail.company._id, 'approved')}
                          className="rounded-xl bg-[#1E354D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#152638] disabled:opacity-50"
                        >
                          {currentStatus === 'suspended' ? 'Unblock' : 'Approve'}
                        </button>
                      )}
                      {allowed.includes('docs_requested') && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision(detail.company._id, 'docs_requested')}
                          className="rounded-xl border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                        >
                          Request More Info
                        </button>
                      )}
                      {allowed.includes('rejected') && currentStatus !== 'approved' && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={async () => {
                            if (!window.confirm('Reject this company registration? If eligible, a refund will also be initiated.')) return;
                            const ok = await handleDecision(detail.company._id, 'rejected');
                            if (!ok) return;
                            try {
                              const { data } = await adminApi.post(`/payments/company/${detail.company._id}/refund`, {
                                reason: reason.trim() || 'Company verification rejected by Admin',
                              });
                              setFeedback(
                                data?.message && !/approved/i.test(data.message)
                                  ? data.message
                                  : 'Company rejected and refund initiated.'
                              );
                            } catch {
                              setFeedback('Company status updated to rejected.');
                            }
                          }}
                          className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      )}
                      {allowed.includes('suspended') && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision(detail.company._id, 'suspended')}
                          className="rounded-xl border border-red-500 px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
                        >
                          Suspend
                        </button>
                      )}
                      {allowed.includes('pending') && currentStatus === 'rejected' && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision(detail.company._id, 'pending')}
                          className="rounded-xl bg-[#1E354D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#152638] disabled:opacity-50"
                        >
                          Reopen for Review
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {previewDoc && (() => {
        const raw = previewDoc.url.trim();
        const isDataUrl = raw.startsWith('data:');
        const isHttpUrl = /^https?:\/\//i.test(raw) || raw.startsWith('/');
        const isImage = isImageDocUrl(raw, previewDoc.label);
        const isPdf = isPdfDocUrl(raw, previewDoc.label);
        const canRender = isDataUrl || isHttpUrl;
        const safeName =
          previewDoc.label.replace(/^[A-Z]+:\s*/i, '').replace(/[^\w.-]+/g, '_') || 'document';
        const previewSrc = previewResolved?.url || '';

        return (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
            onClick={() => setPreviewDoc(null)}
          >
            <div
              className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E2E6E3] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-[#1E354D]" />
                  <h3 className="truncate text-sm font-bold text-[#151515]">{previewDoc.label}</h3>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {canRender && (
                    <button
                      type="button"
                      onClick={() => downloadDocFile(raw, safeName)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E3] px-3 py-1.5 text-xs font-semibold text-[#1E354D] hover:border-[#1E354D]"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    aria-label="Close document preview"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#5C6460] hover:bg-[#F7F8F6]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="flex flex-1 items-center justify-center overflow-auto bg-[#F7F8F6] p-4">
                {!canRender ? (
                  <div className="max-w-md rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-900">
                    This document reference (<span className="font-mono break-all">{raw}</span>) is stored as a key without a direct preview URL.
                  </div>
                ) : !previewSrc ? (
                  <p className="text-xs text-[#5C6460]">Preparing preview...</p>
                ) : isImage ? (
                  <img
                    src={previewSrc}
                    alt={previewDoc.label}
                    className="max-h-[75dvh] max-w-full rounded-lg border border-[#E2E6E3] bg-white object-contain shadow-sm"
                  />
                ) : isPdf ? (
                  <iframe
                    src={previewSrc}
                    title={previewDoc.label}
                    className="h-[75dvh] w-full rounded-lg border border-[#E2E6E3] bg-white"
                  />
                ) : (
                  <div className="max-w-md space-y-3 rounded-xl border border-[#E2E6E3] bg-white p-6 text-center text-xs text-[#5C6460]">
                    <p>Inline preview is not available for this file type. Use the Download button above to inspect the file.</p>
                    <button
                      type="button"
                      onClick={() => downloadDocFile(raw, safeName)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E354D] px-4 py-2 font-semibold text-white hover:bg-[#152638]"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Document
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
