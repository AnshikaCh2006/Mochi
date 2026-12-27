'use strict';

const crypto = require('crypto');

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'mochi-2f764';
const FIREBASE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const ALLOWED_MEDIA_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf'
]);

const DEFAULT_ORIGINS = [
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
  'https://mochi-brown-two.vercel.app'
];

// Cached Google public x509 certs for Firebase ID token RS256 verification.
let cachedCerts = null;
let certsExpiresAt = 0;

// In-memory sliding-window buckets (per warm serverless instance).
const rateBuckets = new Map();
const MAX_BUCKETS = 10000;

function envInt(name, fallback, min = 1, max = 1000000) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(raw)));
}

function getAllowedOrigins() {
  const configured = (process.env.MOCHI_ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return configured.length ? configured : DEFAULT_ORIGINS;
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  const allowed = getAllowedOrigins();
  if (origin && (allowed.includes('*') || allowed.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

function handlePreflight(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: { message: String(message || 'Request failed.') } });
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function pruneBuckets(now) {
  if (rateBuckets.size <= MAX_BUCKETS) return;
  for (const [key, entry] of rateBuckets.entries()) {
    if (entry.resetAt <= now) rateBuckets.delete(key);
  }
  if (rateBuckets.size > MAX_BUCKETS) {
    rateBuckets.clear();
  }
}

function checkRateLimit(bucketKey, limit, windowMs) {
  const now = Date.now();
  pruneBuckets(now);
  let entry = rateBuckets.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(bucketKey, entry);
  }
  entry.count += 1;
  const remaining = Math.max(0, limit - entry.count);
  const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  return {
    allowed: entry.count <= limit,
    remaining,
    retryAfterSec,
    resetAt: entry.resetAt
  };
}

function requireServerConfig(res, { requireGemini = true } = {}) {
  if (requireGemini && !process.env.GEMINI_API_KEY) {
    sendError(res, 503, 'Server is missing GEMINI_API_KEY configuration.');
    return false;
  }
  return true;
}

function base64UrlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url');
}

async function getFirebasePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }
  const response = await fetch(FIREBASE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Unable to fetch Firebase public signing certificates.');
  }
  const certs = await response.json();
  const cacheControl = response.headers.get('cache-control') || '';
  const match = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = match ? Math.max(60, Math.min(86400, Number(match[1]))) : 3600;
  cachedCerts = certs;
  certsExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

/**
 * Verifies a Firebase Authentication ID token (RS256 JWT) against Google's
 * public x509 certificates and validates all required claims.
 */
async function verifyFirebaseIdToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch {
    return null;
  }

  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  let certs = await getFirebasePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await getFirebasePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(headerB64 + '.' + payloadB64);
  verifier.end();
  const signature = base64UrlDecode(sigB64);
  if (!verifier.verify(cert, signature)) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = 'https://securetoken.google.com/' + FIREBASE_PROJECT_ID;
  if (!payload || typeof payload !== 'object') return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) return null;
  if (!Number.isFinite(payload.exp) || payload.exp <= nowSec) return null;
  if (!Number.isFinite(payload.iat) || payload.iat > nowSec + 300) return null;
  if (Number.isFinite(payload.auth_time) && payload.auth_time > nowSec + 300) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name: typeof payload.name === 'string' ? payload.name : '',
    emailVerified: payload.email_verified === true,
    provider: payload.firebase?.sign_in_provider || 'unknown',
    exp: payload.exp
  };
}

async function requireAuth(req, res, { requireVerifiedEmail = true } = {}) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    sendError(res, 401, 'Please sign in to continue.');
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    sendError(res, 401, 'Please sign in to continue.');
    return null;
  }

  let session;
  try {
    session = await verifyFirebaseIdToken(token);
  } catch {
    sendError(res, 503, 'Could not verify authentication right now. Please retry.');
    return null;
  }

  if (!session) {
    sendError(res, 401, 'Your session expired or is invalid. Please sign in again.');
    return null;
  }

  if (requireVerifiedEmail && !session.emailVerified && process.env.MOCHI_ALLOW_UNVERIFIED_EMAIL !== 'true') {
    sendError(res, 403, 'Please verify your email address before using Mochi AI.');
    return null;
  }

  return session;
}

async function readJsonBody(req, maxBytes) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const size = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (size > maxBytes) {
      const err = new Error('Request payload exceeds the maximum allowed size.');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      const err = new Error('Request payload exceeds the maximum allowed size.');
      err.statusCode = 413;
      throw err;
    }
    try {
      return JSON.parse(req.body);
    } catch {
      const err = new Error('Invalid JSON body.');
      err.statusCode = 400;
      throw err;
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', chunk => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Request payload exceeds the maximum allowed size.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function getAllowedModelSet() {
  const raw = (process.env.MOCHI_ALLOWED_MODELS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return raw.length ? new Set(raw) : null;
}

function isSafeGeminiModel(name) {
  if (typeof name !== 'string') return false;
  if (!/^models\/gemini-[a-z0-9._-]+$/i.test(name)) return false;
  if (/image|audio|tts|embedding|robotics|live/i.test(name)) return false;
  const allowlist = getAllowedModelSet();
  if (allowlist && !allowlist.has(name)) return false;
  return true;
}

module.exports = {
  FIREBASE_PROJECT_ID,
  ALLOWED_MEDIA_MIMES,
  envInt,
  applyCors,
  handlePreflight,
  sendJson,
  sendError,
  getClientIp,
  checkRateLimit,
  requireServerConfig,
  verifyFirebaseIdToken,
  requireAuth,
  readJsonBody,
  isSafeGeminiModel
};
