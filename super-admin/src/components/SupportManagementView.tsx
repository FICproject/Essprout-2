import React, { useEffect, useState } from 'react';
import { Download, Eye, X } from 'lucide-react';
import { adminApi } from '../lib/api';
import {
  downloadDocFile,
  getPreviewBlobUrl,
  isImageDocUrl,
  isPdfDocUrl,
  revokePreviewUrl,
  type PreviewUrlResult,
} from '../lib/docPreview';

const STATUS_BADGE: Record<string, string> = {
  open: 'bg-blue-50 text-blue-700 border border-blue-200',
  in_progress: 'bg-amber-50 text-amber-800 border border-amber-200',
  awaiting_user_response: 'bg-purple-50 text-purple-700 border border-purple-200',
  resolved: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  closed: 'bg-gray-100 text-gray-600',
  reopened: 'bg-orange-50 text-orange-700 border border-orange-200',
};

export function SupportManagementView() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [selected, setSelected] = useState<any | null>(null);
  const [replyText, setReplyText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    rawUrl: string;
    preview: PreviewUrlResult;
  } | null>(null);

  const closePreview = () => {
    setPreviewDoc((prev) => {
      if (prev) revokePreviewUrl(prev.preview);
      return null;
    });
  };

  useEffect(() => {
    return () => {
      setPreviewDoc((prev) => {
        if (prev) revokePreviewUrl(prev.preview);
        return null;
      });
    };
  }, []);

  const openAttachmentPreview = (rawUrl: string, fileName?: string) => {
    const label = fileName || 'Ticket Attachment';
    const preview = getPreviewBlobUrl(rawUrl);
    setPreviewDoc((prev) => {
      if (prev) revokePreviewUrl(prev.preview);
      return { name: label, rawUrl, preview };
    });
  };

  const load = () => {
    setLoading(true);
    setError('');
    const params: Record<string, string> = {};
    if (statusFilter) params.status = statusFilter;
    if (priorityFilter) params.priority = priorityFilter;
    if (roleFilter) params.role = roleFilter;
    adminApi
      .get('/notifications/support-tickets', { params })
      .then((res) => {
        const list = res.data?.data ?? [];
        setTickets(list);
        if (selected) {
          const updated = list.find((t: any) => t._id === selected._id);
          if (updated) setSelected(updated);
        }
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load tickets.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [statusFilter, priorityFilter, roleFilter]);

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    setError('');
    setFeedback('');
    try {
      await adminApi.post(`/notifications/support-tickets/${selected._id}/reply`, {
        message: replyText.trim(),
        isInternal: false,
      });
      setReplyText('');
      setFeedback('Reply sent to user.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to send reply.');
    }
  };

  const handleUpdateMeta = async (
    ticketId: string,
    patch: { status?: string; priority?: string }
  ) => {
    setError('');
    setFeedback('');
    try {
      await adminApi.patch(`/notifications/support-tickets/${ticketId}/status`, patch);
      setFeedback('Ticket updated.');
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update ticket.');
    }
  };

  const filtered = tickets.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(t.ticketId || '').toLowerCase().includes(q) ||
      String(t.subject || '').toLowerCase().includes(q) ||
      String(t.userId?.fullName || '').toLowerCase().includes(q) ||
      String(t.userId?.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#151515]">Support Management</h1>
        <p className="mt-1 text-sm text-[#5C6460]">
          Review, reply to, and manage support tickets submitted by candidates, employers, and HR users.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
          {feedback}
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-[#E2E6E3] bg-white p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto] lg:items-center">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Ticket ID, subject, name, or email..."
            className="h-9 w-full rounded-xl border border-[#E2E6E3] px-3.5 text-sm sm:col-span-2 lg:col-span-1"
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 w-full rounded-xl border border-[#E2E6E3] bg-white px-3 text-xs font-medium text-[#151515] lg:w-auto"
          >
            <option value="">All Roles</option>
            <option value="candidate">Candidate</option>
            <option value="company_owner">Company Owner</option>
            <option value="employer_hr">HR Employee</option>
            <option value="recruitment_manager">HR Manager</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 w-full rounded-xl border border-[#E2E6E3] bg-white px-3 text-xs font-medium text-[#151515] lg:w-auto"
          >
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-full rounded-xl border border-[#E2E6E3] bg-white px-3 text-xs font-medium text-[#151515] sm:col-span-2 lg:col-span-1 lg:w-auto"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="awaiting_user_response">Awaiting User Response</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
            <option value="reopened">Reopened</option>
          </select>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-[#5C6460]">Loading support tickets...</p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#5C6460]">No support tickets found.</p>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="space-y-3 md:hidden">
              {filtered.map((t) => (
                <div
                  key={t._id}
                  className="space-y-2.5 rounded-xl border border-[#E2E6E3] bg-[#F7F8F6]/60 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11px] font-semibold text-[#5C6460]">
                        {t.ticketId || t._id.slice(-6)}
                      </p>
                      <p className="mt-0.5 font-semibold text-[#151515]">{t.subject}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        STATUS_BADGE[t.status] || 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {String(t.status || 'open').replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="space-y-0.5 border-t border-[#E2E6E3] pt-2 text-[11px]">
                    <p className="font-semibold text-[#151515]">{t.userId?.fullName || '—'}</p>
                    {t.userId?.email && (
                      <p className="break-all text-[#5C6460]">{t.userId.email}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[#5C6460]">
                      <span className="capitalize">
                        Role: {String(t.userRole || t.userId?.role || '—').replace(/_/g, ' ')}
                      </span>
                      <span className="capitalize">Priority: {t.priority || 'medium'}</span>
                    </div>
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setSelected(t)}
                      className="rounded-lg bg-[#1E354D] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#152638]"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto rounded-xl border border-[#E2E6E3] md:block">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-[#E2E6E3] bg-[#F7F8F6] text-[#5C6460]">
                  <tr className="uppercase">
                    <th className="px-3 py-2.5 font-semibold">Ticket ID</th>
                    <th className="px-3 py-2.5 font-semibold">User</th>
                    <th className="px-3 py-2.5 font-semibold">Role</th>
                    <th className="px-3 py-2.5 font-semibold">Subject</th>
                    <th className="px-3 py-2.5 font-semibold">Priority</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((t) => (
                    <tr key={t._id} className="border-b border-[#E2E6E3] last:border-0 hover:bg-[#F7F8F6]/50">
                      <td className="px-3 py-2.5 font-mono font-semibold">
                        {t.ticketId || t._id.slice(-6)}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-[#151515]">{t.userId?.fullName || '—'}</p>
                        <p className="text-[11px] text-[#5C6460]">{t.userId?.email || ''}</p>
                      </td>
                      <td className="px-3 py-2.5 capitalize text-[#5C6460]">
                        {String(t.userRole || t.userId?.role || '—').replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#151515]">{t.subject}</td>
                      <td className="px-3 py-2.5 capitalize">{t.priority || 'medium'}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            STATUS_BADGE[t.status] || 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {String(t.status || 'open').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelected(t)}
                          className="rounded-lg bg-[#1E354D] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#152638]"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-[#E2E6E3] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E6E3] pb-3">
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#5C6460]">
                  {selected.ticketId || selected._id}
                </p>
                <h2 className="font-serif text-lg font-bold text-[#151515]">
                  {selected.subject}
                </h2>
                <p className="text-xs text-[#5C6460]">
                  {selected.userId?.fullName} ({selected.userId?.email}) •{' '}
                  <span className="capitalize">
                    {String(selected.userRole || '').replace(/_/g, ' ')}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg px-2 py-1 text-xs text-[#5C6460] hover:bg-[#F7F8F6]"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <select
                value={selected.status || 'open'}
                onChange={(e) => handleUpdateMeta(selected._id, { status: e.target.value })}
                className="rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="awaiting_user_response">Awaiting User Response</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
                <option value="reopened">Reopened</option>
              </select>
              <select
                value={selected.priority || 'medium'}
                onChange={(e) => handleUpdateMeta(selected._id, { priority: e.target.value })}
                className="rounded-lg border border-[#E2E6E3] bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="low">Priority: Low</option>
                <option value="medium">Priority: Medium</option>
                <option value="high">Priority: High</option>
                <option value="urgent">Priority: Urgent</option>
              </select>
            </div>

            <div className="my-4 flex-1 space-y-3 overflow-y-auto px-1 text-xs">
              {(selected.messages || []).map((m: any, idx: number) => {
                const isAdmin = ['admin', 'super_admin'].includes(m.senderRole);
                const roleLabel = isAdmin
                  ? 'Admin'
                  : String(m.senderRole || 'User').replace(/_/g, ' ');
                const attachmentName =
                  m.attachmentName ||
                  (typeof m.attachmentUrl === 'string' && !m.attachmentUrl.startsWith('data:')
                    ? m.attachmentUrl.split('?')[0].split('/').pop()
                    : '') ||
                  `ticket-attachment-${idx + 1}`;
                return (
                  <div
                    key={idx}
                    className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 sm:max-w-[78%] ${
                        m.isInternal
                          ? 'rounded-br-sm border border-amber-200 bg-amber-50'
                          : isAdmin
                          ? 'rounded-br-sm bg-[#1E354D] text-white'
                          : 'rounded-bl-sm border border-[#E2E6E3] bg-[#F7F8F6] text-[#151515]'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between gap-3 text-[10px] font-semibold ${
                          isAdmin && !m.isInternal ? 'text-white/75' : 'text-[#5C6460]'
                        }`}
                      >
                        <span className="capitalize">
                          {roleLabel}
                          {m.isInternal ? ' • Internal Note' : ''}
                        </span>
                        <span className="shrink-0">
                          {m.createdAt ? new Date(m.createdAt).toLocaleString('en-IN') : ''}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line break-words">{m.message}</p>
                      {m.attachmentUrl && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openAttachmentPreview(m.attachmentUrl, attachmentName)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              isAdmin && !m.isInternal
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'border border-[#E2E6E3] bg-white text-[#1E354D] hover:bg-[#EAEFF5]'
                            }`}
                          >
                            <Eye className="h-3 w-3" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadDocFile(m.attachmentUrl, attachmentName)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              isAdmin && !m.isInternal
                                ? 'bg-white text-[#1E354D] hover:bg-white/90'
                                : 'bg-[#1E354D] text-white hover:bg-[#152638]'
                            }`}
                          >
                            <Download className="h-3 w-3" />
                            Download
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleReply} className="border-t border-[#E2E6E3] pt-3">
              <div className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Reply to user..."
                  className="flex-1 rounded-xl border border-[#E2E6E3] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#1E354D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#152638]"
                >
                  Send Reply
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewDoc && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={closePreview}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2E6E3] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E6E3] px-5 py-3">
              <h3 className="truncate text-sm font-semibold text-[#151515]">{previewDoc.name}</h3>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadDocFile(previewDoc.rawUrl, previewDoc.name)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E354D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#152638]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  className="rounded-lg p-1.5 text-[#5C6460] hover:bg-[#F7F8F6] hover:text-[#151515]"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex min-h-[320px] flex-1 items-center justify-center overflow-auto bg-[#F7F8F6] p-4">
              {isImageDocUrl(previewDoc.rawUrl, previewDoc.name) ? (
                <img
                  src={previewDoc.preview.url}
                  alt={previewDoc.name}
                  className="max-h-[72vh] max-w-full rounded-lg object-contain"
                />
              ) : isPdfDocUrl(previewDoc.rawUrl, previewDoc.name) ? (
                <iframe
                  src={previewDoc.preview.url}
                  title={previewDoc.name}
                  className="h-[72vh] w-full rounded-lg border border-[#E2E6E3] bg-white"
                />
              ) : (
                <div className="space-y-3 text-center text-xs text-[#5C6460]">
                  <p>Inline preview is not available for this file type.</p>
                  <button
                    type="button"
                    onClick={() => downloadDocFile(previewDoc.rawUrl, previewDoc.name)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E354D] px-4 py-2 font-semibold text-white hover:bg-[#152638]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Attachment
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
