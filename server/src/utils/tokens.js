import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const BCRYPT_ROUNDS = env.isTest ? 4 : 12;

export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

export async function verifyPassword(plainPassword, passwordHash) {
  if (!plainPassword || !passwordHash) return false;
  return bcrypt.compare(plainPassword, passwordHash);
}

export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function getAccessSecret() {
  if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be configured with at least 32 characters');
  }
  return env.JWT_ACCESS_SECRET;
}

function getRefreshSecret() {
  if (!env.JWT_REFRESH_SECRET || env.JWT_REFRESH_SECRET.length < 32) {
    throw new Error('JWT_REFRESH_SECRET must be configured with at least 32 characters');
  }
  return env.JWT_REFRESH_SECRET;
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      permissions: user.permissions ?? [],
      typ: 'access',
    },
    getAccessSecret(),
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, getAccessSecret());
  if (payload.typ !== 'access') {
    throw new Error('Invalid token type');
  }
  return payload;
}

export function signRefreshToken({ userId, familyId, jti }) {
  return jwt.sign(
    {
      sub: String(userId),
      fid: familyId,
      jti,
      typ: 'refresh',
    },
    getRefreshSecret(),
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
  );
}

export function verifyRefreshToken(token) {
  const payload = jwt.verify(token, getRefreshSecret());
  if (payload.typ !== 'refresh') {
    throw new Error('Invalid token type');
  }
  return payload;
}

export function parseDurationMs(duration, fallbackMs = 7 * 24 * 60 * 60 * 1000) {
  if (typeof duration !== 'string') return fallbackMs;
  const match = /^(\d+)([smhd])$/i.exec(duration.trim());
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const mult = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
  return amount * mult;
}
