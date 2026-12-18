import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const EMAIL_RATE_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_RATE_MAX_REQUESTS = 25;
const MAX_PDF_BASE64_LENGTH = 10_000_000; // ~7.5 MB per decoded PDF
const MAX_TOTAL_PDF_BASE64_LENGTH = 20_000_000; // ~15 MB combined decoded PDFs
const MAX_PDF_ATTACHMENTS = 5;
const emailRateLimiter = new Map<string, { count: number; resetAt: number }>();

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const SI_OFFICIAL_EMAILS = new Set(['admindpsc@n24pdpsc.org', 'adminsi@gaighataeastcircle.org']);
const PRIMARY_GOOGLE_ADMIN_EMAILS = new Set(['subhajitnandan2@gmail.com']);
const OFFICIAL_SUBDIVISION_PORTAL_URL = 'https://www.n24pgsdpsc.in/#register';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null | undefined;
function getFirebaseAppletConfig(): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig !== undefined) return cachedFirebaseConfig;
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseAppletConfig>;
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        cachedFirebaseConfig = {
          projectId: parsed.projectId.trim(),
          firestoreDatabaseId:
            typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
              ? parsed.firestoreDatabaseId.trim()
              : '(default)',
        };
        return cachedFirebaseConfig;
      }
    }
  } catch {
    // Ignore read error
  }
  cachedFirebaseConfig = null;
  return null;
}

let firebaseCertCache: { certs: Record<string, string>; expiresAt: number; fetchedAt: number } = {
  certs: {},
  expiresAt: 0,
  fetchedAt: 0,
};

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && firebaseCertCache.expiresAt > now && Object.keys(firebaseCertCache.certs).length > 0) {
    return firebaseCertCache.certs;
  }
  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public certificates (HTTP ${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  firebaseCertCache = {
    certs,
    fetchedAt: now,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

interface VerifiedFirebaseAdmin {
  uid: string;
  email: string;
}

async function verifyAdminIdToken(authHeader: string | undefined): Promise<{
  ok: true;
  admin: VerifiedFirebaseAdmin;
} | {
  ok: false;
  status: 401 | 403 | 500;
  error: string;
}> {
  const firebaseCfg = getFirebaseAppletConfig();
  if (!firebaseCfg) {
    return { ok: false, status: 500, error: 'Firebase configuration missing on server.' };
  }
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Admin sign-in token is required.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Invalid authentication token format.' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    firebase?: { sign_in_provider?: string };
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, status: 401, error: 'Malformed authentication token.' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { ok: false, status: 401, error: 'Unsupported token signature algorithm.' };
  }

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem && Date.now() - firebaseCertCache.fetchedAt > 60_000) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    return { ok: false, status: 401, error: 'Token signing key not recognized.' };
  }

  const signatureValid = crypto
    .createVerify('RSA-SHA256')
    .update(`${headerB64}.${payloadB64}`)
    .verify(certPem, signatureB64, 'base64url');
  if (!signatureValid) {
    return { ok: false, status: 401, error: 'Invalid authentication token signature.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseCfg.projectId}`;
  if (
    payload.aud !== firebaseCfg.projectId ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    return { ok: false, status: 401, error: 'Authentication token expired or invalid for this project.' };
  }

  const emailLower = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const signInProvider = payload.firebase?.sign_in_provider || '';
  const isInternalNonAdmin =
    emailLower.endsWith('@judges.n24pdpsc.internal') ||
    emailLower.endsWith('@reporting.n24pdpsc.internal') ||
    emailLower.endsWith('@n24pgsdpsc.local');

  if (isInternalNonAdmin) {
    return { ok: false, status: 403, error: 'Only District Admin or DPSC Officials may send Sub-Division logins.' };
  }

  const isSiOfficial = SI_OFFICIAL_EMAILS.has(emailLower);
  const isPasswordAdmin = signInProvider === 'password' && emailLower.length > 0;
  const isPrimaryGoogleAdmin =
    signInProvider === 'google.com' &&
    payload.email_verified === true &&
    PRIMARY_GOOGLE_ADMIN_EMAILS.has(emailLower);

  let isCoAdmin = false;
  if (!isSiOfficial && !isPasswordAdmin && !isPrimaryGoogleAdmin && signInProvider === 'google.com' && payload.email_verified === true) {
    try {
      const dbId = firebaseCfg.firestoreDatabaseId || '(default)';
      const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseCfg.projectId
      )}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(payload.sub)}`;
      const adminRes = await fetch(adminDocUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      isCoAdmin = adminRes.ok;
    } catch {
      isCoAdmin = false;
    }
  }

  if (!isSiOfficial && !isPasswordAdmin && !isPrimaryGoogleAdmin && !isCoAdmin) {
    return { ok: false, status: 403, error: 'District Admin authorization required.' };
  }

  return {
    ok: true,
    admin: {
      uid: payload.sub,
      email: emailLower,
    },
  };
}

function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function checkEmailRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (emailRateLimiter.size > 200) {
    for (const [key, entry] of emailRateLimiter.entries()) {
      if (entry.resetAt <= now) emailRateLimiter.delete(key);
    }
  }
  const existing = emailRateLimiter.get(ip);
  if (!existing || existing.resetAt <= now) {
    emailRateLimiter.set(ip, { count: 1, resetAt: now + EMAIL_RATE_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= EMAIL_RATE_MAX_REQUESTS) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOfficialHtmlEmail(subject: string, textBody: string, attachmentNames: string[] = []): string {
  const paragraphs = textBody
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `<p style="margin:0 0 8px 0;line-height:1.55;">${escapeHtml(line)}</p>` : '<div style="height:8px;"></div>'))
    .join('');

  const attachmentSummary =
    attachmentNames.length > 1
      ? `Attached PDFs (${attachmentNames.length}): ${attachmentNames.map(escapeHtml).join('  •  ')}`
      : attachmentNames.length === 1
        ? `Attached PDF: ${escapeHtml(attachmentNames[0])}`
        : 'The official submission PDF is attached to this email.';

  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;border:1px solid #f0d7bf;border-radius:10px;overflow:hidden;background:#ffffff;color:#291507;">',
    '<div style="background:#b84208;color:#ffffff;padding:16px 20px;border-bottom:4px solid #ea580c;">',
    '<div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">North 24 Parganas District Primary School Council · West Bengal</div>',
    '<div style="font-size:18px;font-weight:700;margin-top:4px;">North 24 Parganas 42nd Annual Sports 2026</div>',
    `<div style="font-size:12px;margin-top:4px;opacity:0.95;">${escapeHtml(subject)}</div>`,
    '</div>',
    `<div style="padding:20px;font-size:14px;">${paragraphs}</div>`,
    '<div style="background:#fff7ed;border-top:1px solid #f0d7bf;padding:12px 20px;font-size:12px;color:#7a563a;">',
    `Official automated copy generated by North 24 Parganas DPSC 42nd Annual Sports 2026 Portal. ${attachmentSummary}`,
    '</div>',
    '</div>',
  ].join('');
}

function sanitizeHttpUrl(rawUrl: unknown, fallbackOrigin?: string): string {
  const candidates = [typeof rawUrl === 'string' ? rawUrl.trim() : '', fallbackOrigin || ''];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Ignore invalid URL candidate
    }
  }
  return '';
}

function buildSubdivisionCredentialHtmlEmail(params: {
  subdivisionName: string;
  coordinatorName: string;
  userId: string;
  password: string;
  portalUrl: string;
  isReset: boolean;
}): string {
  const greetingName = params.coordinatorName || `Host Circle Co-Ordinator (${params.subdivisionName} Sub-Division)`;
  const badgeText = params.isReset ? 'UPDATED LOGIN CREDENTIALS' : 'OFFICIAL SUB-DIVISION LOGIN ISSUED';

  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;border:1px solid #f0d7bf;border-radius:12px;overflow:hidden;background:#ffffff;color:#291507;">',
    '<div style="background:#b84208;color:#ffffff;padding:18px 22px;border-bottom:4px solid #ea580c;">',
    '<div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">North 24 Parganas District Primary School Council · West Bengal</div>',
    '<div style="font-size:19px;font-weight:700;margin-top:4px;">North 24 Parganas 42nd Annual Sports 2026</div>',
    `<div style="display:inline-block;margin-top:8px;padding:3px 10px;border-radius:999px;background:#fff7ed;color:#9a3412;font-size:11px;font-weight:700;">${badgeText}</div>`,
    '</div>',
    '<div style="padding:22px;font-size:14px;line-height:1.6;">',
    `<p style="margin:0 0 12px 0;">Dear <strong>${escapeHtml(greetingName)}</strong>,</p>`,
    `<p style="margin:0 0 16px 0;">The District Sports Committee has issued your official Host Circle portal login credentials for <strong>${escapeHtml(params.subdivisionName)} Sub-Division</strong> participant entry (64 qualifier slots across 32 events).</p>`,
    '<div style="background:#fff7ed;border:1px solid #fdba74;border-radius:10px;padding:16px 18px;margin:0 0 18px 0;">',
    '<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#9a3412;margin-bottom:10px;">Sub-Division Login Details (No @ Email Needed)</div>',
    '<table style="width:100%;border-collapse:collapse;font-size:14px;">',
    `<tr><td style="padding:6px 0;color:#7a563a;width:155px;">Sub-Division:</td><td style="padding:6px 0;font-weight:700;color:#291507;">${escapeHtml(params.subdivisionName)} Sub-Division</td></tr>`,
    `<tr><td style="padding:6px 0;color:#7a563a;">User ID:</td><td style="padding:6px 0;font-family:Consolas,Monaco,monospace;font-size:16px;font-weight:700;color:#b84208;">${escapeHtml(params.userId)}</td></tr>`,
    `<tr><td style="padding:6px 0;color:#7a563a;">Password:</td><td style="padding:6px 0;font-family:Consolas,Monaco,monospace;font-size:16px;font-weight:700;color:#b84208;">${escapeHtml(params.password)}</td></tr>`,
    ...(params.portalUrl
      ? [
          `<tr><td style="padding:6px 0;color:#7a563a;">Participant Submission Login Portal:</td><td style="padding:6px 0;"><a href="${escapeHtml(params.portalUrl)}" style="color:#b84208;font-weight:700;text-decoration:underline;">${escapeHtml(params.portalUrl)}</a></td></tr>`,
        ]
      : []),
    '</table>',
    ...(params.portalUrl
      ? [
          `<div style="margin-top:12px;"><a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background:#b84208;color:#ffffff;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:700;text-decoration:none;">Open Participant Submission Portal</a></div>`,
        ]
      : []),
    '</div>',
    '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:13px;color:#334155;">',
    '<strong>How to Submit Entries:</strong>',
    '<ol style="margin:6px 0 0 18px;padding:0;">',
    '<li>Open the <strong>Participant Entry</strong> portal link above and sign in with your <strong>User ID</strong> and <strong>Password</strong> only.</li>',
    '<li>Add, edit, or delete participants individually as <strong>Draft</strong> entries across the 32 events (maximum 2 qualifiers per event = 64 total slots, using 14-digit Banglar Shiksha Student Code / BSP ID).</li>',
    '<li>Review all entries and click <strong>Final Submit All to DPSC</strong> to lock your Sub-Division roster and generate printable PDFs.</li>',
    '</ol>',
    '</div>',
    '</div>',
    '<div style="background:#fff7ed;border-top:1px solid #f0d7bf;padding:12px 22px;font-size:12px;color:#7a563a;">',
    'Keep these credentials confidential for authorized Host Circle operators only. Generated automatically by North 24 Parganas DPSC 42nd Annual Sports 2026 Portal.',
    '</div>',
    '</div>',
  ].join('');
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'north-24-parganas-42nd-annual-sports-2026' });
  });

  app.get('/api/email/status', (_req, res) => {
    res.json({ configured: isSmtpConfigured() });
  });

  app.post('/api/email/send-school-update', async (req, res) => {
    try {
      if (req.get('x-requested-with') !== 'XMLHttpRequest') {
        res.status(403).json({ sent: false, configured: isSmtpConfigured(), error: 'Invalid request origin.' });
        return;
      }

      if (!isSmtpConfigured()) {
        res.status(200).json({
          sent: false,
          configured: false,
          error: 'Automatic SMTP email is not configured on the server yet. Download the PDF or open your email draft.',
        });
        return;
      }

      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const limitCheck = checkEmailRateLimit(clientIp);
      if (!limitCheck.allowed) {
        res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
        res.status(429).json({
          sent: false,
          configured: true,
          error: 'Too many email requests from this device. Please wait a few minutes before retrying.',
        });
        return;
      }

      const { toEmail, subject, textBody, pdfBase64, filename, attachments: rawAttachments } = req.body ?? {};
      const cleanEmail = typeof toEmail === 'string' ? toEmail.trim().toLowerCase() : '';
      const cleanSubject = typeof subject === 'string' ? subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 200) : '';
      const cleanBody = typeof textBody === 'string' ? textBody.trim().slice(0, 8000) : '';

      if (
        cleanEmail.length < 5 ||
        cleanEmail.length > 160 ||
        /[\r\n]/.test(cleanEmail) ||
        !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleanEmail) ||
        cleanSubject.length < 3 ||
        cleanBody.length < 10
      ) {
        res.status(400).json({ sent: false, configured: true, error: 'Invalid email address or message payload.' });
        return;
      }

      const incomingPdfItems: Array<{ pdfBase64: string; filename?: string }> = [];
      if (Array.isArray(rawAttachments) && rawAttachments.length > 0) {
        if (rawAttachments.length > MAX_PDF_ATTACHMENTS) {
          res.status(400).json({ sent: false, configured: true, error: `Maximum ${MAX_PDF_ATTACHMENTS} PDF attachments allowed per email.` });
          return;
        }
        for (const item of rawAttachments) {
          if (item && typeof item === 'object' && typeof item.pdfBase64 === 'string' && item.pdfBase64.length > 0) {
            incomingPdfItems.push({
              pdfBase64: item.pdfBase64,
              filename: typeof item.filename === 'string' ? item.filename : undefined,
            });
          }
        }
      } else if (typeof pdfBase64 === 'string' && pdfBase64.length > 0) {
        incomingPdfItems.push({
          pdfBase64,
          filename: typeof filename === 'string' ? filename : undefined,
        });
      }

      const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
      let totalBase64Length = 0;
      for (let i = 0; i < incomingPdfItems.length; i += 1) {
        const item = incomingPdfItems[i];
        totalBase64Length += item.pdfBase64.length;
        if (item.pdfBase64.length > MAX_PDF_BASE64_LENGTH || totalBase64Length > MAX_TOTAL_PDF_BASE64_LENGTH) {
          res.status(400).json({ sent: false, configured: true, error: 'Combined PDF attachments exceed maximum allowed email size.' });
          return;
        }
        const pdfBuffer = Buffer.from(item.pdfBase64, 'base64');
        if (pdfBuffer.length < 5 || pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
          res.status(400).json({ sent: false, configured: true, error: 'Invalid PDF attachment data.' });
          return;
        }
        const rawFilename = typeof item.filename === 'string' ? item.filename.trim() : '';
        const safeFilename = /^[a-zA-Z0-9._\-]{1,120}\.pdf$/.test(rawFilename)
          ? rawFilename
          : `North-24-Parganas-42nd-Annual-Sports-2026-${i + 1}.pdf`;
        attachments.push({
          filename: safeFilename,
          content: pdfBuffer,
          contentType: 'application/pdf',
        });
      }

      const smtpPort = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: cleanEmail,
        subject: cleanSubject,
        text: cleanBody,
        html: buildOfficialHtmlEmail(
          cleanSubject,
          cleanBody,
          attachments.map((a) => a.filename)
        ),
        attachments,
      });

      res.json({ sent: true, configured: true, attachmentCount: attachments.length });
    } catch (err) {
      console.error('Email dispatch failed:', err instanceof Error ? err.message : err);
      res.status(500).json({
        sent: false,
        configured: isSmtpConfigured(),
        error: 'Unable to send email through the configured mail server. Please verify SMTP settings or download the PDF.',
      });
    }
  });

  app.post('/api/email/send-subdivision-credentials', async (req, res) => {
    try {
      if (req.get('x-requested-with') !== 'XMLHttpRequest') {
        res.status(403).json({ sent: false, configured: isSmtpConfigured(), error: 'Invalid request origin.' });
        return;
      }

      const authCheck = await verifyAdminIdToken(req.get('authorization'));
      if (!authCheck.ok) {
        res.status(authCheck.status).json({
          sent: false,
          configured: isSmtpConfigured(),
          error: authCheck.error,
        });
        return;
      }

      if (!isSmtpConfigured()) {
        res.status(200).json({
          sent: false,
          configured: false,
          error:
            'Automatic SMTP email is not configured on the server yet (set SMTP_HOST, SMTP_USER, SMTP_PASS in Secrets). Use Copy Login Details or Open Email Draft.',
        });
        return;
      }

      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const limitCheck = checkEmailRateLimit(clientIp);
      if (!limitCheck.allowed) {
        res.setHeader('Retry-After', String(limitCheck.retryAfterSec));
        res.status(429).json({
          sent: false,
          configured: true,
          error: 'Too many email requests from this device. Please wait a few minutes before retrying.',
        });
        return;
      }

      const {
        toEmail,
        subdivisionName,
        coordinatorName,
        userId,
        password,
        portalUrl,
        isReset,
      } = req.body ?? {};

      const cleanEmail = typeof toEmail === 'string' ? toEmail.trim().toLowerCase() : '';
      const cleanSubName =
        typeof subdivisionName === 'string' ? subdivisionName.replace(/[\r\n]+/g, ' ').trim().slice(0, 100) : '';
      const cleanCoordName =
        typeof coordinatorName === 'string' ? coordinatorName.replace(/[\r\n]+/g, ' ').trim().slice(0, 120) : '';
      const cleanUserId = typeof userId === 'string' ? userId.trim().toLowerCase() : '';
      const cleanPassword = typeof password === 'string' ? password : '';
      const safePortalUrl =
        sanitizeHttpUrl(portalUrl, OFFICIAL_SUBDIVISION_PORTAL_URL) || OFFICIAL_SUBDIVISION_PORTAL_URL;
      const cleanIsReset = Boolean(isReset);

      if (
        cleanEmail.length < 5 ||
        cleanEmail.length > 160 ||
        /[\r\n]/.test(cleanEmail) ||
        !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleanEmail) ||
        cleanSubName.length < 2 ||
        !/^[a-z0-9][a-z0-9._\-]{2,31}$/.test(cleanUserId) ||
        cleanPassword.length < 6 ||
        cleanPassword.length > 128 ||
        /[\r\n]/.test(cleanPassword)
      ) {
        res.status(400).json({
          sent: false,
          configured: true,
          error: 'Invalid Host Circle email, Sub-Division name, User ID, or password.',
        });
        return;
      }

      const subject = `[North 24 Parganas 42nd Annual Sports 2026] ${
        cleanIsReset ? 'Updated ' : ''
      }Host Circle Login Credentials — ${cleanSubName} Sub-Division`;

      const textLines = [
        `Dear ${cleanCoordName || `Host Circle Co-Ordinator (${cleanSubName} Sub-Division)`},`,
        '',
        `The North 24 Parganas DPSC District Sports Committee has issued your official Host Circle portal login credentials for ${cleanSubName} Sub-Division:`,
        '',
        `Sub-Division: ${cleanSubName} Sub-Division`,
        `Participant Submission Login Portal: ${safePortalUrl}`,
        `User ID (No @ needed): ${cleanUserId}`,
        `Password: ${cleanPassword}`,
        '',
        'Instructions:',
        `1. Open the Participant Submission Login Portal (${safePortalUrl}) and sign in using your User ID and Password only.`,
        '2. Add, edit, or delete participants one by one as Drafts across the 32 events (maximum 2 qualifiers per event = 64 total slots, with compulsory 14-digit Banglar Shiksha Student Code / BSP ID).',
        '3. Click "Final Submit All to DPSC" once ready to lock your Sub-Division roster and generate official printable PDFs.',
        '',
        'Regards,',
        'North 24 Parganas DPSC Sports Committee (42nd Annual Sports 2026)',
      ];
      const textBody = textLines.join('\n');

      const smtpPort = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: cleanEmail,
        subject,
        text: textBody,
        html: buildSubdivisionCredentialHtmlEmail({
          subdivisionName: cleanSubName,
          coordinatorName: cleanCoordName,
          userId: cleanUserId,
          password: cleanPassword,
          portalUrl: safePortalUrl,
          isReset: cleanIsReset,
        }),
      });

      res.json({ sent: true, configured: true, toEmail: cleanEmail });
    } catch (err) {
      console.error('Subdivision credential email dispatch failed:', err instanceof Error ? err.message : err);
      res.status(500).json({
        sent: false,
        configured: isSmtpConfigured(),
        error: 'Unable to send credential email through the configured mail server. Please verify SMTP settings or copy/draft manually.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`North 24 Parganas 42nd Annual Sports 2026 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
