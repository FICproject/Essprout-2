import React, { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { adminApi } from '../lib/api';

interface LeadRow {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  qualification: string;
  skills: string[];
  experienceYears: number;
  category: string;
  location: string;
  source: string;
  resumeName?: string;
  isActive: boolean;
  isDeleted?: boolean;
  deletedAt?: string;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
}

export function CandidateLeadsView() {
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [deletedLeads, setDeletedLeads] = useState<LeadRow[]>([]);
  const [viewTab, setViewTab] = useState<'active' | 'deleted'>('active');
  const [analytics, setAnalytics] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    qualification: 'Graduate',
    skillsText: '',
    experienceYears: 0,
    category: 'IT & Software',
    location: 'Bengaluru',
    source: 'manual' as 'excel' | 'pdf' | 'resume' | 'manual',
    resumeName: '',
  });

  const load = () => {
    setLoading(true);
    setError('');
    const baseParams = search ? { q: search } : {};
    Promise.all([
      adminApi.get('/admin/leads', { params: baseParams }),
      adminApi.get('/admin/leads', { params: { ...baseParams, deleted: 'true' } }).catch(() => null),
      adminApi.get('/admin/leads/analytics').catch(() => null),
    ])
      .then(([leadsRes, deletedRes, analyticsRes]) => {
        setLeads(leadsRes.data?.data ?? []);
        setDeletedLeads(deletedRes?.data?.data ?? []);
        if (analyticsRes?.data?.data) setAnalytics(analyticsRes.data.data);
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load candidate leads.'))
      .finally(() => setLoading(false));
  };

  const handleApproval = async (lead: LeadRow, approvalStatus: 'approved' | 'rejected') => {
    const rejectionReason =
      approvalStatus === 'rejected'
        ? window.prompt(`Rejection reason for ${lead.fullName}:`) || 'Rejected by Admin'
        : undefined;
    try {
      await adminApi.patch(`/admin/leads/${lead._id}/approval`, { approvalStatus, rejectionReason });
      setFeedback(`Lead ${lead.fullName} marked as ${approvalStatus}.`);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update approval status.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await adminApi.post('/admin/leads', {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        qualification: form.qualification,
        skills: form.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        experienceYears: Number(form.experienceYears) || 0,
        category: form.category,
        location: form.location,
        source: form.source,
        resumeName: form.resumeName || undefined,
      });
      setFeedback(`Added candidate lead ${form.fullName}.`);
      setForm({
        fullName: '',
        email: '',
        phone: '',
        qualification: 'Graduate',
        skillsText: '',
        experienceYears: 0,
        category: 'IT & Software',
        location: 'Bengaluru',
        source: 'manual',
        resumeName: '',
      });
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to add candidate lead.');
    }
  };

  const parseCsvLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFeedback('');

    const ext = file.name.split('.').pop()?.toLowerCase();
    const source = ext === 'xlsx' || ext === 'xls' || ext === 'csv' ? 'excel' : ext === 'pdf' ? 'pdf' : 'resume';
    setForm((prev) => ({ ...prev, source, resumeName: file.name }));

    if (ext === 'csv' || ext === 'xlsx' || ext === 'xls') {
      try {
        let rows: Array<Record<string, unknown>> = [];
        if (ext === 'csv') {
          const text = await file.text();
          const wb = XLSX.read(text, { type: 'string' });
          const ws = wb.Sheets[wb.SheetNames[0]];
          rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        } else {
          const buffer = await file.arrayBuffer();
          const wb = XLSX.read(buffer, { type: 'array' });
          const ws = wb.Sheets[wb.SheetNames[0]];
          rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        }

        if (rows.length === 0) {
          setError(`"${file.name}" does not contain any candidate rows.`);
          e.target.value = '';
          return;
        }

        const getVal = (row: Record<string, unknown>, keys: string[]) => {
          for (const [k, v] of Object.entries(row)) {
            const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (keys.includes(norm) && v !== undefined && v !== null && String(v).trim() !== '') {
              return String(v).trim();
            }
          }
          return '';
        };

        let added = 0;
        let skipped = 0;
        let failed = 0;
        let lastError = '';

        for (let idx = 0; idx < rows.length; idx += 1) {
          const row = rows[idx];
          const rawCandidate = getVal(row, ['fullname', 'name', 'candidate', 'candidatename', 'studentname', 'applicantname']);
          let email = getVal(row, ['email', 'emailid', 'emailaddress', 'mail', 'mailid']);
          let phone = getVal(row, ['phone', 'phoneno', 'phonenumber', 'mobile', 'mobileno', 'mobilenumber', 'contact', 'contactno', 'contactnumber', 'whatsapp']);

          // If email/phone are embedded inside Candidate cell, extract them
          if (!email && rawCandidate) {
            const emailMatch = rawCandidate.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
            if (emailMatch) email = emailMatch[0];
          }
          if (!phone && rawCandidate) {
            const phoneMatch = rawCandidate.match(/(\+?\d[\d\s-]{8,14}\d)/);
            if (phoneMatch) phone = phoneMatch[0].replace(/\s+/g, '');
          }

          let fullName = rawCandidate;
          if (fullName) {
            fullName = fullName
              .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
              .replace(/(\+?\d[\d\s-]{8,14}\d)/g, '')
              .replace(/[•|,\-–—]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          }

          if (!fullName) {
            failed += 1;
            if (!lastError) {
              const found = Object.keys(row).filter(Boolean).join(', ');
              lastError = `Missing candidate name. Found columns: ${found}`;
            }
            continue;
          }

          if (!email) {
            const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'candidate';
            email = `${slug}.${idx + 1}@lead.essprout.local`;
          }
          if (!phone || phone.length < 6) {
            phone = '0000000000';
          }

          const skillsRaw = getVal(row, ['skills', 'skill', 'keyskills', 'technicalskills', 'skillset']);
          const expRaw = getVal(row, ['experience', 'experienceyears', 'exp', 'years', 'totalexperience', 'expyrs']);
          const rawSource = getVal(row, ['source']).toLowerCase();
          const source: 'excel' | 'pdf' | 'resume' | 'manual' =
            rawSource === 'pdf' ? 'pdf' : rawSource === 'resume' ? 'resume' : rawSource === 'manual' ? 'manual' : 'excel';

          const payload = {
            fullName,
            email,
            phone,
            qualification: getVal(row, ['qualification', 'education', 'degree', 'highestqualification']) || 'Graduate',
            skills: skillsRaw ? skillsRaw.split(/[;|,]/).map((s) => s.trim()).filter(Boolean) : [],
            experienceYears: Number.parseFloat(expRaw) || 0,
            category: getVal(row, ['category', 'domain', 'department', 'role', 'jobrole']) || 'IT & Software',
            location: getVal(row, ['location', 'city', 'address', 'currentlocation', 'preferredlocation']) || 'Bengaluru',
            source,
            resumeName: file.name,
          };

          try {
            await adminApi.post('/admin/leads', payload);
            added += 1;
          } catch (err: any) {
            if (err?.response?.status === 409) {
              skipped += 1;
            } else {
              failed += 1;
              if (!lastError) {
                lastError = err?.response?.data?.message || err?.message || 'Request failed';
              }
            }
          }
        }

        const parts = [`Uploaded "${file.name}": ${added} added`];
        if (skipped > 0) parts.push(`${skipped} duplicate(s) skipped`);
        if (failed > 0) parts.push(`${failed} invalid/failed`);
        if (added === 0 && lastError) {
          setError(`${parts.join(', ')}. Reason: ${lastError}`);
        } else {
          setFeedback(`${parts.join(', ')}.`);
        }
        load();
      } catch (err: any) {
        setError(err?.message || `Failed to read "${file.name}".`);
      } finally {
        e.target.value = '';
      }
      return;
    }

    setFeedback(`Attached "${file.name}". Automatic bulk import supports .xlsx, .xls, and .csv files — for PDF/DOC resumes, enter candidate details above and click + Add Lead.`);
  };

  const refreshAnalytics = () => {
    adminApi
      .get('/admin/leads/analytics')
      .then((res) => {
        if (res?.data?.data) setAnalytics(res.data.data);
      })
      .catch(() => {});
  };

  const handleToggle = async (lead: LeadRow) => {
    const nextActive = !lead.isActive;
    setError('');
    try {
      const { data } = await adminApi.patch(`/admin/leads/${lead._id}`, { isActive: nextActive });
      const updated = data?.data;
      setLeads((prev) =>
        prev.map((row) =>
          row._id === lead._id
            ? { ...row, isActive: typeof updated?.isActive === 'boolean' ? updated.isActive : nextActive }
            : row
        )
      );
      setFeedback(`${lead.fullName} ${nextActive ? 'activated' : 'deactivated'}.`);
      refreshAnalytics();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update lead.');
    }
  };

  const handleDelete = async (lead: LeadRow) => {
    setError('');
    try {
      const { data } = await adminApi.delete(`/admin/leads/${lead._id}`);
      const deletedRow: LeadRow = {
        ...lead,
        ...(data?.data || {}),
        isActive: false,
        isDeleted: true,
        deletedAt: data?.data?.deletedAt || new Date().toISOString(),
      };
      setLeads((prev) => prev.filter((row) => row._id !== lead._id));
      setDeletedLeads((prev) => [deletedRow, ...prev.filter((row) => row._id !== lead._id)]);
      setFeedback(`Moved ${lead.fullName} to Deleted Leads.`);
      refreshAnalytics();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to delete lead.');
    }
  };

  const handleRestore = async (lead: LeadRow) => {
    setError('');
    try {
      const { data } = await adminApi.patch(`/admin/leads/${lead._id}/restore`);
      const restoredRow: LeadRow = {
        ...lead,
        ...(data?.data || {}),
        isActive: true,
        isDeleted: false,
        deletedAt: undefined,
      };
      setDeletedLeads((prev) => prev.filter((row) => row._id !== lead._id));
      setLeads((prev) => [restoredRow, ...prev.filter((row) => row._id !== lead._id)]);
      setFeedback(`Restored candidate lead ${lead.fullName}.`);
      refreshAnalytics();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to restore lead.');
    }
  };

  const handlePermanentDelete = async (lead: LeadRow) => {
    if (!window.confirm(`Permanently delete ${lead.fullName}? This cannot be undone.`)) return;
    setError('');
    try {
      await adminApi.delete(`/admin/leads/${lead._id}/permanent`);
      setDeletedLeads((prev) => prev.filter((row) => row._id !== lead._id));
      setFeedback(`Permanently deleted ${lead.fullName}.`);
      refreshAnalytics();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to permanently delete lead.');
    }
  };

  const formatDeletedDate = (val?: string) => {
    if (!val) return '—';
    const dt = new Date(val);
    if (Number.isNaN(dt.getTime())) return '—';
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(dt);
  };

  const activeRows = viewTab === 'deleted' ? deletedLeads : leads;

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#151515] sm:text-3xl">Candidate Leads Management</h1>
        <p className="mt-1 text-xs text-[#5C6460] sm:text-sm">
          Upload candidate leads from Excel, PDF, or resumes and manage access for subscribed employers.
        </p>
      </div>

      {analytics && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-9">
          {[
            { label: 'Total', value: analytics.total ?? 0 },
            { label: 'Approved', value: analytics.approved ?? 0 },
            { label: 'Pending', value: analytics.pending ?? 0 },
            { label: 'Rejected', value: analytics.rejected ?? 0 },
            { label: 'Manual', value: analytics.manual ?? 0 },
            { label: 'Excel/CSV', value: analytics.excel ?? 0 },
            { label: 'PDF', value: analytics.pdf ?? 0 },
            { label: 'OCR/Img', value: analytics.ocr ?? 0 },
            { label: 'Deleted', value: analytics.deleted ?? deletedLeads.length, tone: 'danger' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setViewTab(item.label === 'Deleted' ? 'deleted' : 'active')}
              className={`min-w-0 rounded-xl border p-3 text-center transition ${
                item.tone === 'danger' && (analytics.deleted ?? deletedLeads.length) > 0
                  ? 'border-red-200 bg-red-50/60 hover:bg-red-50'
                  : 'border-[#E2E6E3] bg-white hover:border-[#1E354D]/40'
              }`}
            >
              <p className={`truncate text-[11px] font-medium ${item.tone === 'danger' ? 'text-red-700' : 'text-[#5C6460]'}`}>
                {item.label}
              </p>
              <p className={`mt-1 font-sans text-lg font-bold tabular-nums ${item.tone === 'danger' ? 'text-red-700' : 'text-[#151515]'}`}>
                {item.value}
              </p>
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleAdd} className="w-full min-w-0 space-y-3 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h2 className="font-serif text-base font-bold text-[#151515] sm:text-lg">Add / Upload Candidate Lead</h2>
          <div className="flex flex-wrap items-center gap-2">
            {form.resumeName && (
              <span className="inline-flex max-w-[200px] items-center gap-1.5 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-2.5 py-1 text-[11px] font-medium text-[#151515]">
                <span className="truncate">{form.resumeName}</span>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, resumeName: '' }))}
                  aria-label="Clear selected file"
                  className="shrink-0 text-[#5C6460] hover:text-red-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E6E3] bg-[#F7F8F6] px-3.5 py-1.5 text-xs font-semibold text-[#1E354D] transition hover:border-[#1E354D] hover:bg-[#FFF4DC]">
              <Upload className="h-3.5 w-3.5" />
              <span>Choose File</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.pdf,.doc,.docx"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>
          </div>
        </div>
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>}
        {feedback && <div className="rounded-xl border border-[#1E354D]/30 bg-[#FFF4DC] px-4 py-2.5 text-xs text-[#152638]">{feedback}</div>}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
          <input required placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input required placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input placeholder="Qualification" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input placeholder="Skills (comma separated)" value={form.skillsText} onChange={(e) => setForm({ ...form, skillsText: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input type="number" min={0} placeholder="Experience (yrs)" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: Number(e.target.value) })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
          <input placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full min-w-0 rounded-xl border border-[#E2E6E3] px-3 py-2 text-sm" />
        </div>
        <div className="flex justify-end">
          <button type="submit" className="w-full rounded-xl bg-[#1E354D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#152638] sm:w-auto sm:py-2">
            + Add Lead
          </button>
        </div>
      </form>

      <div className="w-full min-w-0 max-w-full space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6E3] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewTab('active')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                viewTab === 'active'
                  ? 'bg-[#1E354D] text-white'
                  : 'border border-[#E2E6E3] bg-[#F7F8F6] text-[#151515] hover:border-[#1E354D]'
              }`}
            >
              Active Leads ({leads.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('deleted')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                viewTab === 'deleted'
                  ? 'bg-red-600 text-white'
                  : 'border border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100'
              }`}
            >
              Deleted Leads ({analytics?.deleted ?? deletedLeads.length})
            </button>
          </div>
          {viewTab === 'deleted' && (
            <p className="text-[11px] text-[#5C6460]">
              Deleted profiles are kept here so you can restore or permanently remove them.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, skill, email, or location..."
            className="w-full min-w-0 flex-1 rounded-xl border border-[#E2E6E3] px-3.5 py-2 text-sm"
          />
          <button
            type="button"
            onClick={load}
            className="w-full shrink-0 rounded-xl border border-[#E2E6E3] px-4 py-2 text-xs font-semibold hover:bg-[#F7F8F6] sm:w-auto"
          >
            Search
          </button>
        </div>

        {/* Mobile card list */}
        <div className="space-y-3 md:hidden">
          {loading ? (
            <p className="py-4 text-center text-xs text-[#5C6460]">Loading leads...</p>
          ) : activeRows.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#5C6460]">
              {viewTab === 'deleted' ? 'No deleted candidate leads.' : 'No candidate leads uploaded yet.'}
            </p>
          ) : (
            activeRows.map((l) => (
              <div key={l._id} className="space-y-2.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#151515]">{l.fullName}</p>
                    <p className="break-all text-[11px] text-[#5C6460]">{l.email}</p>
                    <p className="text-[11px] text-[#5C6460]">{l.phone}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                      viewTab === 'deleted'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : l.isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-gray-200 bg-gray-100 text-gray-600'
                    }`}
                  >
                    {viewTab === 'deleted' ? 'Deleted' : l.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div className="min-w-0">
                    <span className="text-[#5C6460]">Qualification: </span>
                    <span className="font-medium text-[#151515]">
                      {l.qualification}
                      {l.experienceYears > 0 ? ` (${l.experienceYears} yrs)` : ''}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[#5C6460]">Location: </span>
                    <span className="font-medium text-[#151515]">{l.location}</span>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <span className="text-[#5C6460]">Skills: </span>
                    <span className="text-[#151515]">{(l.skills ?? []).join(', ') || '—'}</span>
                  </div>
                  <div className="col-span-2 flex min-w-0 items-center gap-1.5">
                    <span className="text-[#5C6460]">Source:</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#1E354D] border border-[#E2E6E3]">
                      {l.source}
                    </span>
                    {l.resumeName && (
                      <span className="min-w-0 truncate text-[10px] text-[#5C6460]" title={l.resumeName}>
                        {l.resumeName}
                      </span>
                    )}
                  </div>
                  {viewTab === 'deleted' && (
                    <div className="col-span-2 min-w-0">
                      <span className="text-[#5C6460]">Deleted: </span>
                      <span className="font-medium text-red-700">{formatDeletedDate(l.deletedAt)} IST</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  {viewTab === 'deleted' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRestore(l)}
                        className="flex-1 rounded-lg border border-[#1E354D] bg-white px-3 py-1.5 text-xs font-medium text-[#1E354D]"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePermanentDelete(l)}
                        className="flex-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Delete Permanently
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggle(l)}
                        className="flex-1 rounded-lg border border-[#E2E6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#151515]"
                      >
                        {l.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(l)}
                        className="flex-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E6E3] text-xs uppercase text-[#5C6460]">
                <th className="px-3 py-2">Candidate</th>
                <th className="px-3 py-2">Qualification</th>
                <th className="px-3 py-2">Skills</th>
                <th className="px-3 py-2">Location</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">{viewTab === 'deleted' ? 'Deleted At' : 'Status'}</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-3 py-4 text-xs text-[#5C6460]">Loading leads...</td></tr>
              ) : activeRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-xs text-[#5C6460]">
                    {viewTab === 'deleted' ? 'No deleted candidate leads.' : 'No candidate leads uploaded yet.'}
                  </td>
                </tr>
              ) : (
                activeRows.map((l) => (
                  <tr key={l._id} className="border-b border-[#E2E6E3] last:border-0">
                    <td className="px-3 py-2">
                      <p className="font-medium">{l.fullName}</p>
                      <p className="text-xs text-[#5C6460]">{l.email} • {l.phone}</p>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {l.qualification}
                      {l.experienceYears > 0 ? ` (${l.experienceYears} yrs)` : ''}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#5C6460]">{(l.skills ?? []).join(', ') || '—'}</td>
                    <td className="px-3 py-2 text-xs">{l.location}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className="uppercase">{l.source}</span>
                      {l.resumeName && <p className="max-w-[140px] truncate text-[11px] text-[#5C6460]" title={l.resumeName}>{l.resumeName}</p>}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {viewTab === 'deleted' ? (
                        <span className="whitespace-nowrap text-red-700">{formatDeletedDate(l.deletedAt)} IST</span>
                      ) : (
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            l.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-gray-200 bg-gray-100 text-gray-600'
                          }`}
                        >
                          {l.isActive ? 'Active' : 'Inactive'}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap space-x-1.5 px-3 py-2 text-xs">
                      {viewTab === 'deleted' ? (
                        <>
                          <button type="button" onClick={() => handleRestore(l)} className="rounded-lg border border-[#1E354D] px-2.5 py-1 font-medium text-[#1E354D] hover:bg-[#1E354D]/5">
                            Restore
                          </button>
                          <button type="button" onClick={() => handlePermanentDelete(l)} className="rounded-lg bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-700">
                            Delete Permanently
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => handleToggle(l)} className="rounded-lg border border-[#E2E6E3] px-2.5 py-1 hover:border-[#1E354D]">
                            {l.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button type="button" onClick={() => handleDelete(l)} className="rounded-lg border border-red-300 px-2.5 py-1 text-red-700 hover:bg-red-50">
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
