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
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

export async function sendEmail({ to, subject, html, text }) {
  const client = getTransporter();
  if (!client) {
    logger.info('Email skipped (SMTP not configured)', { to, subject });
    return { delivered: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  const info = await client.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    html,
    text,
  });
  return { delivered: true, messageId: info.messageId };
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
