import { OFFICIAL_SUBDIVISION_PORTAL_URL, statusLabel } from '../data/defaults';
import type { RegistrationStatus } from '../types/sports';

export interface EmailPdfAttachment {
  pdfBase64: string;
  filename: string;
}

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
  extraAttachments?: EmailPdfAttachment[];
  isConvenorSubmission?: boolean;
}

export function buildSchoolEmailDraft(payload: SchoolEmailPayload) {
  const hasMultiplePdfs = Boolean(payload.extraAttachments && payload.extraAttachments.length > 0);

  if (payload.isConvenorSubmission) {
    const subject = `[North 24 Parganas 42nd Annual Sports 2026] Participants List & Individual Forms — ${payload.panchayatName} (${payload.refCode})`;
    const convenorLabel = payload.coordinatorName?.trim() || 'Host Circle Co-Ordinator / SI of Schools';
    const lines = [
      `Dear ${convenorLabel} (${payload.panchayatName} Sub-Division),`,
      '',
      'Thank you for submitting the participant registration list for the North 24 Parganas 42nd Annual Sports 2026 (North 24 Parganas District Primary School Council, West Bengal).',
      hasMultiplePdfs
        ? 'Two official PDF documents are attached together in this single email:'
        : 'An official PDF copy of your complete submission is attached to this email.',
      ...(hasMultiplePdfs
        ? [
            '  1. Complete List of Participants PDF (all submitted participants with photos, school, circle, PEN ID & events)',
            '  2. Individual Participant Registration Forms PDF (one full-page form per participant with uploaded photo for signing & 23/12/2026 verification)',
          ]
        : []),
      '',
      `Sub-Division: ${payload.panchayatName}`,
      `Host Circle / Batch: ${payload.schoolName}`,
      `Host Circle Co-Ordinator: ${convenorLabel}`,
      `Reference Number: ${payload.refCode}`,
      `Current Stage: ${statusLabel(payload.status)}`,
      `Total Registered Participants: ${payload.studentCount}`,
      '',
      'You can track live District Sports Committee approval and chest number allotment anytime using your Reference Number on the Track Status page.',
      'Please print and retain signed copies of both the complete participant list and individual participant forms along with student birth certificates and Banglarshiksha ID verification on 23/12/2026 reporting day.',
      '',
      'Regards,',
      'North 24 Parganas DPSC Sports Committee (42nd Annual Sports 2026)',
    ];
    return { subject, textBody: lines.join('\n') };
  }

  const subject = `[North 24 Parganas 42nd Annual Sports 2026] ${payload.stageTitle} — ${payload.schoolName} (${payload.refCode})`;
  const lines = [
    `Dear ${payload.coordinatorName?.trim() ? `${payload.coordinatorName.trim()} / ` : ''}Host Circle Co-Ordinator (${payload.schoolName}),`,
    '',
    'This is an official update from the North 24 Parganas District Primary School Council (DPSC) 42nd Annual Sports 2026 Committee.',
    hasMultiplePdfs
      ? 'Both the Complete List of Participants PDF and Individual Participant Registration Forms PDF (with Photos) are attached to this email.'
      : 'An updated PDF copy of the participant list is attached to this email.',
    '',
    `Sub-Division: ${payload.panchayatName}`,
    `Reference Number: ${payload.refCode}`,
    `Current Stage: ${statusLabel(payload.status)}`,
    `Registered Competitors: ${payload.studentCount}`,
  ];
  if (payload.adminRemarks && payload.adminRemarks.trim()) {
    lines.push(`District Committee Remarks: ${payload.adminRemarks.trim()}`);
  }
  lines.push(
    '',
    'Please retain signed and sealed copies of the complete participant list and individual forms along with student birth certificates and Banglarshiksha ID verification on 23/12/2026 reporting day.',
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

  const combinedAttachments: EmailPdfAttachment[] = [];
  if (payload.pdfBase64 && payload.pdfBase64.length > 0) {
    combinedAttachments.push({
      pdfBase64: payload.pdfBase64,
      filename: payload.filename || `Participants-List-${payload.refCode}.pdf`,
    });
  }
  if (Array.isArray(payload.extraAttachments)) {
    for (const att of payload.extraAttachments) {
      if (att?.pdfBase64 && att.pdfBase64.length > 0) {
        combinedAttachments.push(att);
      }
    }
  }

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
        pdfBase64: combinedAttachments[0]?.pdfBase64,
        filename: combinedAttachments[0]?.filename,
        attachments: combinedAttachments,
      }),
    });
    const text = await res.text();
    let parsed: { sent?: boolean; configured?: boolean; error?: string; attachmentCount?: number } | null = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        sent: false,
        configured: false,
        message: `Email server returned an unexpected response (HTTP ${res.status}). Download the PDFs or use Open Email Draft.`,
        mailtoHref,
      };
    }

    if (res.ok && parsed?.sent) {
      const count = parsed.attachmentCount ?? combinedAttachments.length;
      return {
        sent: true,
        configured: true,
        message:
          count > 1
            ? `Single email sent automatically to ${payload.toEmail} with ${count} PDFs (Complete Participants List + Individual Participant Forms with Photos).`
            : `PDF copy emailed automatically to ${payload.toEmail}.`,
        mailtoHref,
      };
    }
    if (parsed?.configured === false) {
      return {
        sent: false,
        configured: false,
        message: `Both PDFs generated for ${payload.toEmail}, but automatic SMTP mail is not configured yet (set SMTP_HOST, SMTP_USER, SMTP_PASS in Secrets). You can download both PDFs below.`,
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
      message: `Email service unavailable${err instanceof Error ? ` (${err.message})` : ''}. Download both PDFs below or use Open Email Draft.`,
      mailtoHref,
    };
  }
}

export interface SubdivisionCredentialsEmailPayload {
  toEmail: string;
  subdivisionName: string;
  coordinatorName?: string;
  userId: string;
  password: string;
  portalUrl?: string;
  isReset?: boolean;
}

export function buildSubdivisionCredentialsEmailDraft(payload: SubdivisionCredentialsEmailPayload) {
  const portalUrl = (payload.portalUrl || OFFICIAL_SUBDIVISION_PORTAL_URL).trim() || OFFICIAL_SUBDIVISION_PORTAL_URL;
  const coordLabel =
    payload.coordinatorName?.trim() || `Host Circle Co-Ordinator (${payload.subdivisionName} Sub-Division)`;
  const subject = `[North 24 Parganas 42nd Annual Sports 2026] ${
    payload.isReset ? 'Updated ' : ''
  }Host Circle Login Credentials — ${payload.subdivisionName} Sub-Division`;
  const lines = [
    `Dear ${coordLabel},`,
    '',
    `The North 24 Parganas DPSC District Sports Committee has issued your official Host Circle login credentials for ${payload.subdivisionName} Sub-Division participant entry:`,
    '',
    `Sub-Division: ${payload.subdivisionName} Sub-Division`,
    `Participant Submission Login Portal: ${portalUrl}`,
    `User ID (No @ needed): ${payload.userId}`,
    `Password: ${payload.password}`,
    '',
    'Instructions:',
    `1. Open the Participant Submission Login Portal (${portalUrl}) and sign in with User ID and Password only.`,
    '2. Add, edit, or delete participants individually as Draft entries across the 32 events (max 2 per event = 64 slots, compulsory 14-digit Banglar Shiksha Student Code / BSP ID).',
    '3. Review and click "Final Submit All to DPSC" to lock the roster and generate official printable PDFs.',
    '',
    'Regards,',
    'North 24 Parganas DPSC Sports Committee (42nd Annual Sports 2026)',
  ];
  return { subject, textBody: lines.join('\n') };
}

export async function dispatchSubdivisionCredentialsEmail(
  payload: SubdivisionCredentialsEmailPayload,
  idToken: string
): Promise<{
  sent: boolean;
  configured: boolean;
  message: string;
  mailtoHref: string;
}> {
  const normalizedPayload: SubdivisionCredentialsEmailPayload = {
    ...payload,
    portalUrl: (payload.portalUrl || OFFICIAL_SUBDIVISION_PORTAL_URL).trim() || OFFICIAL_SUBDIVISION_PORTAL_URL,
  };
  const { subject, textBody } = buildSubdivisionCredentialsEmailDraft(normalizedPayload);
  const mailtoHref = buildMailtoHref(normalizedPayload.toEmail, subject, textBody);

  try {
    const res = await fetch('/api/email/send-subdivision-credentials', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(normalizedPayload),
    });

    const text = await res.text();
    let parsed: { sent?: boolean; configured?: boolean; error?: string; toEmail?: string } | null = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        sent: false,
        configured: false,
        message: `Email server returned an unexpected response (HTTP ${res.status}). Use Copy Login Details or Open Email Draft.`,
        mailtoHref,
      };
    }

    if (res.ok && parsed?.sent) {
      return {
        sent: true,
        configured: true,
        message: `User ID & Password sent instantly to ${parsed.toEmail || payload.toEmail}.`,
        mailtoHref,
      };
    }

    if (parsed?.configured === false) {
      return {
        sent: false,
        configured: false,
        message: `Account created, but automatic SMTP email is not configured on the server yet (set SMTP_HOST, SMTP_USER, SMTP_PASS in Secrets). Click "Open Email Draft" or "Copy Login Details" to send to ${payload.toEmail}.`,
        mailtoHref,
      };
    }

    return {
      sent: false,
      configured: Boolean(parsed?.configured),
      message: parsed?.error || `Unable to send credential email automatically (HTTP ${res.status}).`,
      mailtoHref,
    };
  } catch (err) {
    return {
      sent: false,
      configured: false,
      message: `Email service unavailable${err instanceof Error ? ` (${err.message})` : ''}. Use Open Email Draft or Copy Login Details.`,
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
