import { env } from '../config/env.js';

export const ACCESS_COOKIE_NAME = 'cobuy_access_token';
export const REFRESH_COOKIE_NAME = 'cobuy_refresh_token';

function baseCookieOptions() {
  const secure = env.COOKIE_SECURE || env.isProd || env.COOKIE_SAMESITE === 'none';
  const options = {
    httpOnly: true,
    sameSite: env.COOKIE_SAMESITE || (env.isProd ? 'none' : 'lax'),
    secure,
    path: '/',
  };
  if (env.COOKIE_DOMAIN && env.COOKIE_DOMAIN !== 'localhost') {
    options.domain = env.COOKIE_DOMAIN;
  }
  return options;
}

export function setAuthCookies(res, { accessToken, refreshToken, accessMaxAgeMs, refreshMaxAgeMs }) {
  const base = baseCookieOptions();
  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...base,
    maxAge: accessMaxAgeMs,
  });
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...base,
    maxAge: refreshMaxAgeMs,
    path: '/api/v1/auth',
  });
}

export function clearAuthCookies(res) {
  const base = baseCookieOptions();
  res.clearCookie(ACCESS_COOKIE_NAME, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE_NAME, { ...base, path: '/api/v1/auth' });
}
