'use strict';

const {
  envInt,
  handlePreflight,
  sendJson,
  sendError,
  getClientIp,
  checkRateLimit,
  requireServerConfig,
  timingSafeEqualString,
  signToken,
  requireAuth,
  readJsonBody
} = require('./_lib/security');

module.exports = async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (!requireServerConfig(res, { requireGemini: false })) return;

  if (req.method === 'GET') {
    const session = requireAuth(req, res);
    if (!session) return;
    return sendJson(res, 200, {
      authenticated: true,
      user: session.sub,
      expiresAt: session.exp * 1000
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return sendError(res, 405, 'Method not allowed.');
  }

  const ip = getClientIp(req);
  const authLimit = envInt('MOCHI_AUTH_RATE_LIMIT', 10, 1, 100);
  const limit = checkRateLimit('auth:' + ip, authLimit, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return sendError(res, 429, 'Too many sign-in attempts. Please wait and try again.');
  }

  const accessCode = process.env.MOCHI_ACCESS_CODE;
  if (!accessCode) {
    return sendError(res, 503, 'Server is missing MOCHI_ACCESS_CODE configuration.');
  }

  let body;
  try {
    body = await readJsonBody(req, 16 * 1024);
  } catch (err) {
    return sendError(res, err.statusCode || 400, err.message);
  }

  const supplied = typeof body?.passcode === 'string' ? body.passcode.trim() : '';
  if (!supplied || !timingSafeEqualString(supplied, accessCode)) {
    return sendError(res, 401, 'Invalid access code.');
  }

  const rawUser = typeof body?.user === 'string' ? body.user.trim() : '';
  const subject = (rawUser || 'member').replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 40) || 'member';
  const issued = signToken(subject);

  return sendJson(res, 200, {
    token: issued.token,
    user: subject,
    expiresAt: issued.expiresAt
  });
};
