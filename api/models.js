'use strict';

const {
  envInt,
  handlePreflight,
  sendJson,
  sendError,
  checkRateLimit,
  requireServerConfig,
  requireAuth,
  isSafeGeminiModel
} = require('./_lib/security');

module.exports = async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return sendError(res, 405, 'Method not allowed.');
  }

  if (!requireServerConfig(res, { requireGemini: true })) return;

  const session = await requireAuth(req, res, { requireVerifiedEmail: true });
  if (!session) return;

  const rate = checkRateLimit(
    'models:uid:' + session.uid,
    envInt('MOCHI_MODELS_RATE_LIMIT_PER_MIN', 30, 1, 300),
    60 * 1000
  );
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    return sendError(res, 429, 'Too many model refresh requests. Please slow down.');
  }

  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return sendError(res, response.status, data?.error?.message || 'Unable to load Gemini models.');
    }

    const models = (data.models || [])
      .filter(m =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        isSafeGeminiModel(m.name)
      )
      .map(m => ({
        name: m.name,
        displayName: m.displayName || m.name
      }));

    if (!models.length) {
      return sendError(res, 502, 'No compatible Gemini text models are available.');
    }

    return sendJson(res, 200, { models });
  } catch (err) {
    return sendError(res, 502, 'Could not reach Gemini API from server.');
  }
};
