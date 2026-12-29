import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let transporter = null;

function getTransporter() {
  if (!env.integrations.smtpConfigured) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

export function parseSenderAddress(rawFrom) {
  const value = String(rawFrom || env.EMAIL_FROM || env.SMTP_FROM || '').trim();
  const match = value.match(/^"?([^"<]+?)"?\s*<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim() || env.APP_NAME, email: match[2].trim() };
  }
  return { name: env.APP_NAME, email: value };
}

async function sendViaBrevo({ to, subject, html, text }) {
  const sender = parseSenderAddress(env.EMAIL_FROM || env.SMTP_FROM);
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Brevo API error (${res.status}): ${errText.slice(0, 300)}`);
  }
  const data = await res.json().catch(() => ({}));
  return { delivered: true, provider: 'brevo', messageId: data.messageId || '' };
}

async function sendViaResend({ to, subject, html, text }) {
  const from = (env.EMAIL_FROM || env.SMTP_FROM || '').trim();
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Resend API error (${res.status}): ${errText.slice(0, 300)}`);
  }
  const data = await res.json().catch(() => ({}));
  return { delivered: true, provider: 'resend', messageId: data.id || '' };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendEmail({ to, subject, html, text }) {
  // Prefer HTTPS email APIs (port 443) so delivery works on hosts that block SMTP ports (e.g. Render free tier).
  if (env.BREVO_API_KEY) {
    return sendViaBrevo({ to, subject, html, text });
  }
  if (env.RESEND_API_KEY) {
    return sendViaResend({ to, subject, html, text });
  }

  const client = getTransporter();
  if (!client) {
    logger.info('Email skipped (no email provider configured)', { to, subject });
    return { delivered: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }

  const info = await client.sendMail({
    from: env.EMAIL_FROM || env.SMTP_FROM,
    to,
    subject,
    html,
    text,
  });
  return { delivered: true, provider: 'smtp', messageId: info.messageId };
}

export async function sendSplitNotificationEmail({
  email,
  name = 'there',
  title,
  message,
  ctaLabel = 'View Split',
  ctaPath = '/my-splits',
  details = [],
}) {
  const baseUrl = env.ALLOWED_ORIGINS[0] || 'http://localhost:5173';
  const safePath = String(ctaPath || '/my-splits').startsWith('/') ? ctaPath : `/${ctaPath}`;
  const actionUrl = `${baseUrl}${safePath}`;

  const cleanDetails = Array.isArray(details)
    ? details.filter((d) => d && d.label && d.value !== undefined && d.value !== '')
    : [];

  const textDetails =
    cleanDetails.length > 0
      ? `\n\n${cleanDetails.map((d) => `${d.label}: ${d.value}`).join('\n')}`
      : '';

  const htmlDetails =
    cleanDetails.length > 0
      ? `<table style="width:100%;border-collapse:collapse;margin:16px 0;background:#f8fafc;border-radius:10px;overflow:hidden;">${cleanDetails
          .map(
            (d) =>
              `<tr><td style="padding:8px 12px;font-size:13px;color:#475569;border-bottom:1px solid #e2e8f0;">${escapeHtml(
                d.label
              )}</td><td style="padding:8px 12px;font-size:13px;font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(
                d.value
              )}</td></tr>`
          )
          .join('')}</table>`
      : '';

  const text = `Hi ${name},\n\n${title}\n${message}${textDetails}\n\n${ctaLabel}: ${actionUrl}\n\n— ${env.APP_NAME}`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;">
      <p style="margin:0 0 12px;font-size:14px;color:#6366f1;font-weight:700;">${escapeHtml(env.APP_NAME)}</p>
      <h2 style="margin:0 0 8px;font-size:20px;line-height:1.3;">${escapeHtml(title)}</h2>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">Hi ${escapeHtml(name)},</p>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(message)}</p>
      ${htmlDetails}
      <p style="margin:20px 0 0;">
        <a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px;font-weight:600;">
          ${escapeHtml(ctaLabel)}
        </a>
      </p>
      <p style="margin:24px 0 0;font-size:12px;color:#94a3b8;">You received this because you are part of a split on ${escapeHtml(env.APP_NAME)}.</p>
    </div>
  `.trim();

  return sendEmail({
    to: email,
    subject: `${title} — ${env.APP_NAME}`,
    text,
    html,
  });
}

export async function sendVerificationEmail({ email, name, token }) {
  const baseUrl = env.ALLOWED_ORIGINS[0] || 'http://localhost:5173';
  const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: email,
    subject: `Verify your ${env.APP_NAME} email`,
    text: `Hi ${name},\n\nVerify your ${env.APP_NAME} email address by visiting:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
    html: `<p>Hi ${name},</p><p>Verify your <strong>${env.APP_NAME}</strong> email address:</p><p><a href="${verifyUrl}">Verify Email</a></p><p>This link expires in 24 hours.</p>`,
  });
}

export async function sendPasswordResetEmail({ email, name, token }) {
  const baseUrl = env.ALLOWED_ORIGINS[0] || 'http://localhost:5173';
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
  return sendEmail({
    to: email,
    subject: `Reset your ${env.APP_NAME} password`,
    text: `Hi ${name},\n\nReset your ${env.APP_NAME} password by visiting:\n${resetUrl}\n\nThis link expires in 30 minutes. If you did not request this, ignore this email.`,
    html: `<p>Hi ${name},</p><p>Click below to reset your <strong>${env.APP_NAME}</strong> password:</p><p><a href="${resetUrl}">Reset Password</a></p><p>This link expires in 30 minutes. If you did not request this, you can safely ignore this email.</p>`,
  });
}
