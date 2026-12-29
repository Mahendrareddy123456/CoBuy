import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';

let oauthClient = null;

export function isGoogleOAuthConfigured() {
  return Boolean(env.GOOGLE_CLIENT_ID);
}

function getClient() {
  if (!oauthClient) {
    oauthClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  }
  return oauthClient;
}

/**
 * Cryptographically verifies a Google Identity Services ID Token server-side
 * against Google's JWKS, audience (GOOGLE_CLIENT_ID), issuer, and expiry.
 */
export async function verifyGoogleIdToken(idToken) {
  if (!env.GOOGLE_CLIENT_ID) {
    const err = new Error('Google OAuth is not configured on this server');
    err.code = 'GOOGLE_AUTH_NOT_CONFIGURED';
    throw err;
  }

  const ticket = await getClient().verifyIdToken({
    idToken,
    audience: env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  if (!payload) {
    throw new Error('Empty Google token payload');
  }

  return {
    googleId: payload.sub,
    email: payload.email ? payload.email.toLowerCase() : '',
    emailVerified: Boolean(payload.email_verified),
    name: payload.name || payload.given_name || 'Customer',
    avatarUrl: payload.picture || '',
  };
}
