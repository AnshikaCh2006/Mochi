'use strict';

const {
  handlePreflight,
  sendJson,
  sendError,
  requireAuth
} = require('./_lib/security');

/**
 * Verifies the caller's Firebase ID token. Access-code authentication has been
 * replaced by Firebase Authentication (Email/Password and Google Sign-In).
 */
module.exports = async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return sendError(res, 405, 'Method not allowed. Sign in with Firebase Authentication.');
  }

  const session = await requireAuth(req, res, { requireVerifiedEmail: false });
  if (!session) return;

  return sendJson(res, 200, {
    authenticated: true,
    uid: session.uid,
    email: session.email,
    name: session.name,
    emailVerified: session.emailVerified,
    provider: session.provider,
    expiresAt: session.exp * 1000
  });
};
