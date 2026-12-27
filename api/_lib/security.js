'use strict';

const crypto = require('crypto');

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
  'ionic://localhost'
];

// In-memory sliding-window buckets (best-effort per warm serverless instance).
// For strict global limits across multiple serverless regions, back this with
// a shared Redis/KV store in your deployment environment.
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
  if (!process.env.MOCHI_AUTH_SECRET) {
    sendError(res, 503, 'Server is missing MOCHI_AUTH_SECRET configuration.');
    return false;
  }
  return true;
}

function timingSafeEqualString(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a || '')).digest();
  const hashB = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url').toString('utf8');
}

function signToken(subject) {
  const secret = process.env.MOCHI_AUTH_SECRET;
  const ttlHours = envInt('MOCHI_TOKEN_TTL_HOURS', 24 * 30, 1, 24 * 90);
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    sub: String(subject || 'member').slice(0, 64),
    iat: nowSec,
    exp: nowSec + ttlHours * 3600
  }));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(header + '.' + payload)
    .digest('base64url');
  return {
    token: header + '.' + payload + '.' + signature,
    expiresAt: (nowSec + ttlHours * 3600) * 1000
  };
}

function verifyToken(token) {
  const secret = process.env.MOCHI_AUTH_SECRET;
  if (!secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(header + '.' + payload)
    .digest('base64url');
  if (!timingSafeEqualString(signature, expected)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(payload));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.sub !== 'string' || !Number.isFinite(parsed.exp)) return null;
    if (parsed.exp <= nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

function requireAuth(req, res) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    sendError(res, 401, 'Sign in required. Please connect in Settings.');
    return null;
  }
  const token = authHeader.slice(7).trim();
  const session = verifyToken(token);
  if (!session) {
    sendError(res, 401, 'Your session expired or is invalid. Please sign in again.');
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
  ALLOWED_MEDIA_MIMES,
  envInt,
  applyCors,
  handlePreflight,
  sendJson,
  sendError,
  getClientIp,
  checkRateLimit,
  requireServerConfig,
  timingSafeEqualString,
  signToken,
  verifyToken,
  requireAuth,
  readJsonBody,
  isSafeGeminiModel
};
