import { statusLabel } from '../data/defaults';
import type { RegistrationStatus } from '../types/sports';

export interface SchoolEmailPayload {
  toEmail: string;
  schoolName: string;
  panchayatName: string;
  coordinatorName?: string;
  refCode: string;
  stageTitle: string;
  status: RegistrationStatus;
  studentCount: number;
  adminRemarks?: string;
  pdfBase64?: string;
  filename?: string;
  isConvenorSubmission?: boolean;
}

export function buildSchoolEmailDraft(payload: SchoolEmailPayload) {
  if (payload.isConvenorSubmission) {
    const subject = `[North 24 Parganas 42nd Annual Sports 2026] Submission Copy — ${payload.panchayatName} Circle (${payload.refCode})`;
    const convenorLabel = payload.coordinatorName?.trim() || 'Circle Convenor / SI of Schools';
    const lines = [
      `Dear ${convenorLabel} (${payload.panchayatName} Circle),`,
      '',
      'Thank you for submitting your Circle participant list for the North 24 Parganas 42nd Annual Sports 2026 (North 24 Parganas District Primary School Council, West Bengal).',
      'An official PDF copy of your complete submission (including each participant’s School Name, Class, Banglarshiksha ID, and registered events) is attached to this email.',
      '',
      `Participating Circle: ${payload.panchayatName}`,
      `Team / Unit: ${payload.schoolName}`,
      `Circle Convenor / Official: ${convenorLabel}`,
      `Reference Number: ${payload.refCode}`,
      `Current Stage: ${statusLabel(payload.status)}`,
      `Total Registered Participants: ${payload.studentCount}`,
      '',
      'You can track live District Sports Committee approval and chest number allotment anytime using your Reference Number on the Track Status page.',
      'Please retain a signed copy of the attached PDF along with student birth certificates and Banglarshiksha ID verification on sports day.',
      '',
      'Regards,',
      'North 24 Parganas DPSC Sports Committee (42nd Annual Sports 2026)',
    ];
    return { subject, textBody: lines.join('\n') };
  }

  const subject = `[North 24 Parganas 42nd Annual Sports 2026] ${payload.stageTitle} — ${payload.schoolName} (${payload.refCode})`;
  const lines = [
    `Dear ${payload.coordinatorName?.trim() ? `${payload.coordinatorName.trim()} / ` : ''}Circle Convenor / SI of Schools (${payload.schoolName}),`,
    '',
    'This is an official update from the North 24 Parganas District Primary School Council (DPSC) 42nd Annual Sports 2026 Committee.',
    '',
    `Participating Circle: ${payload.panchayatName}`,
    `Reference Number: ${payload.refCode}`,
    `Current Stage: ${statusLabel(payload.status)}`,
    `Registered Competitors: ${payload.studentCount}`,
  ];
  if (payload.adminRemarks && payload.adminRemarks.trim()) {
    lines.push(`District Committee Remarks: ${payload.adminRemarks.trim()}`);
  }
  lines.push(
    '',
    'Please retain a signed and sealed copy of your admit slip along with student birth certificates and Banglarshiksha ID verification on sports day.',
    '',
    'Regards,',
    'North 24 Parganas DPSC Sports Committee (42nd Annual Sports 2026)'
  );
  return { subject, textBody: lines.join('\n') };
}

export function buildMailtoHref(toEmail: string, subject: string, body: string): string {
  const params = new URLSearchParams({ subject, body });
  return `mailto:${encodeURIComponent(toEmail.trim())}?${params.toString().replace(/\+/g, '%20')}`;
}

export async function checkEmailServerStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/email/status', { credentials: 'include' });
    if (!res.ok) return false;
    const data = (await res.json()) as { configured?: boolean };
    return Boolean(data.configured);
  } catch {
    return false;
  }
}

export async function dispatchSchoolPdfEmail(payload: SchoolEmailPayload): Promise<{
  sent: boolean;
  configured: boolean;
  message: string;
  mailtoHref: string;
}> {
  const { subject, textBody } = buildSchoolEmailDraft(payload);
  const mailtoHref = buildMailtoHref(payload.toEmail, subject, textBody);
  try {
    const res = await fetch('/api/email/send-school-update', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        toEmail: payload.toEmail,
        subject,
        textBody,
        pdfBase64: payload.pdfBase64,
        filename: payload.filename,
      }),
    });
    const text = await res.text();
    let parsed: { sent?: boolean; configured?: boolean; error?: string } | null = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        sent: false,
        configured: false,
        message: `Email server returned an unexpected response (HTTP ${res.status}). Download the PDF or use Open Email Draft.`,
        mailtoHref,
      };
    }

    if (res.ok && parsed?.sent) {
      return {
        sent: true,
        configured: true,
        message: `PDF copy emailed automatically to ${payload.toEmail}.`,
        mailtoHref,
      };
    }
    if (parsed?.configured === false) {
      return {
        sent: false,
        configured: false,
        message: `PDF copy generated for ${payload.toEmail}, but automatic SMTP mail is not configured yet (set SMTP_HOST, SMTP_USER, SMTP_PASS in Secrets). You can download the PDF below.`,
        mailtoHref,
      };
    }
    return {
      sent: false,
      configured: Boolean(parsed?.configured),
      message: parsed?.error || `Unable to send email automatically (HTTP ${res.status}).`,
      mailtoHref,
    };
  } catch (err) {
    return {
      sent: false,
      configured: false,
      message: `Email service unavailable${err instanceof Error ? ` (${err.message})` : ''}. Download the PDF or use Open Email Draft.`,
      mailtoHref,
    };
  }
}

export function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
