import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import type { IExecutiveHiringRequest } from '../database/models/ExecutiveHiring.js';

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export interface SendEmailResult {
  sent: boolean;
  recipients: string[];
  messageId?: string;
  reason?: string;
}

let cachedTransporter: Transporter | null = null;
let cachedKey = '';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatINR(amount?: number): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function isEmailConfigured(): boolean {
  const host = env.EMAIL_HOST.trim().toLowerCase();
  const user = env.EMAIL_USER.trim();
  const pass = env.EMAIL_PASSWORD.trim();
  if (!host || host === 'smtp.example.com') return false;
  if (!user || !pass || pass === 'your-email-password') return false;
  return true;
}

function getTransporter(): Transporter {
  const key = `${env.EMAIL_HOST}:${env.EMAIL_PORT}:${env.EMAIL_SECURE}:${env.EMAIL_USER}`;
  if (cachedTransporter && cachedKey === key) {
    return cachedTransporter;
  }
  cachedTransporter = nodemailer.createTransport({
    host: env.EMAIL_HOST,
    port: env.EMAIL_PORT,
    secure: env.EMAIL_SECURE || env.EMAIL_PORT === 465,
    auth: {
      user: env.EMAIL_USER,
      pass: env.EMAIL_PASSWORD,
    },
  });
  cachedKey = key;
  return cachedTransporter;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const rawList = Array.isArray(input.to) ? input.to : [input.to];
  const seen = new Set<string>();
  const recipients: string[] = [];
  for (const addr of rawList) {
    const trimmed = String(addr ?? '').trim();
    const lower = trimmed.toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || seen.has(lower)) continue;
    seen.add(lower);
    recipients.push(trimmed);
  }

  if (recipients.length === 0) {
    return { sent: false, recipients: [], reason: 'no_valid_recipients' };
  }

  if (!isEmailConfigured()) {
    console.warn(
      `[email] SMTP is not configured. Skipped sending "${input.subject}" to ${recipients.join(', ')}.`
    );
    return { sent: false, recipients, reason: 'smtp_not_configured' };
  }

  try {
    const transporter = getTransporter();
    const info = await transporter.sendMail({
      from: env.EMAIL_FROM,
      to: recipients.join(', '),
      replyTo: input.replyTo,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return {
      sent: true,
      recipients,
      messageId: info.messageId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[email] Failed sending "${input.subject}":`, message);
    return { sent: false, recipients, reason: message };
  }
}

export interface ExecutiveBriefEmailContext {
  mandate: IExecutiveHiringRequest;
  recipients: string[];
  company?: {
    name?: string;
    displayName?: string;
    email?: string;
    phone?: string;
  } | null;
  requester?: {
    fullName?: string;
    email?: string;
    phone?: string;
  } | null;
}

export async function sendExecutiveHiringBriefEmail(
  ctx: ExecutiveBriefEmailContext
): Promise<SendEmailResult> {
  const { mandate, recipients, company, requester } = ctx;
  const companyName = company?.displayName || company?.name || 'Employer';
  const feeLow = Math.round((mandate.minAnnualCTCINR * mandate.feePercentMin) / 100);
  const feeHigh = Math.round((mandate.maxAnnualCTCINR * mandate.feePercentMax) / 100);
  const gstMultiplier = 1 + (mandate.gstPercent ?? 18) / 100;
  const totalLow = Math.round(feeLow * gstMultiplier);
  const totalHigh = Math.round(feeHigh * gstMultiplier);

  const ageText =
    mandate.ageRangeMin || mandate.ageRangeMax
      ? `${mandate.ageRangeMin ?? 'Any'} – ${mandate.ageRangeMax ?? 'Any'} yrs`
      : 'No preference';

  const genderLabelMap: Record<string, string> = {
    any: 'No preference',
    male: 'Male',
    female: 'Female',
    other: 'Other',
  };
  const genderText =
    genderLabelMap[mandate.genderPreference] || mandate.genderPreference || 'No preference';

  const rows: Array<[string, string]> = [
    ['Reference Code', mandate.referenceCode],
    ['Confidential Search', mandate.isConfidential ? 'Yes (Confidential)' : 'No'],
    ['Company', companyName],
    ['Company Email', company?.email || '—'],
    ['Company Phone', company?.phone || '—'],
    ['Submitted By', requester?.fullName || 'Employer'],
    ['Submitter Email', requester?.email || '—'],
    ['Role Title', mandate.roleTitle],
    ['Department', mandate.department || '—'],
    ['Seniority Level', mandate.seniorityLevel],
    ['Openings', String(mandate.openings)],
    ['Work Location', mandate.workLocation],
    ['Work Mode', mandate.workMode],
    ['Relocation Allowed', mandate.relocationAllowed ? 'Yes' : 'No'],
    ['Expected Joining', mandate.expectedJoiningTimeline || '—'],
    ['Total Experience', `${mandate.minTotalExpYears} – ${mandate.maxTotalExpYears} years`],
    [
      'Leadership Experience',
      mandate.minLeadershipExpYears !== undefined ? `${mandate.minLeadershipExpYears}+ years` : '—',
    ],
    ['Team Size Managed', mandate.teamSizeManaged || '—'],
    ['P&L Responsibility', mandate.pnlResponsibility || '—'],
    ['Current Designation Level', mandate.currentDesignationLevel || '—'],
    [
      'Preferred Industries',
      mandate.preferredIndustries?.length ? mandate.preferredIndustries.join(', ') : '—',
    ],
    [
      'Annual CTC Range',
      `${formatINR(mandate.minAnnualCTCINR)} – ${formatINR(mandate.maxAnnualCTCINR)}`,
    ],
    ['Variable / Equity Notes', mandate.variableOrEquityNotes || '—'],
    [
      `Est. Fee (${mandate.feePercentMin}–${mandate.feePercentMax}% + ${mandate.gstPercent}% GST)`,
      `${formatINR(feeLow)} – ${formatINR(feeHigh)} (Total incl. GST: ${formatINR(totalLow)} – ${formatINR(totalHigh)})`,
    ],
    ['Qualifications', mandate.qualifications || '—'],
    ['Certifications', mandate.certifications || '—'],
    ['Notice Period Preference', mandate.noticePeriodPreference || '—'],
    ['Languages', mandate.languages?.length ? mandate.languages.join(', ') : '—'],
    [
      'Gender Preference',
      mandate.genderPreferenceNote ? `${genderText} (${mandate.genderPreferenceNote})` : genderText,
    ],
    ['Age Range', ageText],
    ['JD Attachment', mandate.jdDocument?.fileName || 'None'],
    ['Additional Remarks', mandate.additionalRemarks || '—'],
  ];

  const achievements = mandate.mustHaveAchievements ?? [];
  const competencies = mandate.leadershipCompetencies ?? [];

  const textLines: string[] = [
    `New Executive / Leadership Hiring Brief Submitted`,
    `================================================`,
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    'Must-Have Achievements:',
    ...(achievements.length ? achievements.map((a, i) => `  ${i + 1}. ${a}`) : ['  —']),
    '',
    'Leadership Competencies:',
    competencies.length ? `  ${competencies.join(', ')}` : '  —',
  ];

  const tableRowsHtml = rows
    .map(
      ([label, value]) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#374151;width:36%;vertical-align:top;">${escapeHtml(label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;vertical-align:top;">${escapeHtml(value)}</td>
      </tr>`
    )
    .join('');

  const achievementsHtml = achievements.length
    ? `<ul style="margin:6px 0 0;padding-left:20px;color:#111827;">${achievements
        .map((a) => `<li style="margin-bottom:4px;">${escapeHtml(a)}</li>`)
        .join('')}</ul>`
    : '<p style="margin:6px 0 0;color:#6b7280;">None specified</p>';

  const competenciesHtml = competencies.length
    ? `<p style="margin:6px 0 0;color:#111827;">${escapeHtml(competencies.join(', '))}</p>`
    : '<p style="margin:6px 0 0;color:#6b7280;">None specified</p>';

  const subject = `[Executive Hiring] ${mandate.referenceCode} — ${mandate.roleTitle} (${companyName})${
    mandate.isConfidential ? ' [Confidential]' : ''
  }`;

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:720px;margin:0 auto;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
    <div style="background:#2C4364;color:#ffffff;padding:20px 24px;">
      <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;">ESSPROUT Executive Hiring Brief</p>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;">${escapeHtml(mandate.roleTitle)}</h1>
      <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${escapeHtml(mandate.referenceCode)} &bull; ${escapeHtml(companyName)}${
        mandate.isConfidential ? ' &bull; CONFIDENTIAL' : ''
      }</p>
    </div>
    <div style="padding:20px 24px;">
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        ${tableRowsHtml}
      </table>
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e5e7eb;">
        <h3 style="margin:0;font-size:14px;color:#2C4364;">Must-Have Achievements</h3>
        ${achievementsHtml}
      </div>
      <div style="margin-top:16px;padding-top:16px;border-top:1px solid #e5e7eb;">
        <h3 style="margin:0;font-size:14px;color:#2C4364;">Leadership Competencies</h3>
        ${competenciesHtml}
      </div>
      <p style="margin-top:24px;font-size:12px;color:#6b7280;">
        Review and curate executive CVs in the Super Admin Console under Executive Hiring.
      </p>
    </div>
  </div>`;

  return sendEmail({
    to: recipients,
    subject,
    text: textLines.join('\n'),
    html,
    replyTo: requester?.email || company?.email || undefined,
  });
}
