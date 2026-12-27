'use strict';

const {
  ALLOWED_MEDIA_MIMES,
  envInt,
  handlePreflight,
  sendError,
  getClientIp,
  checkRateLimit,
  requireServerConfig,
  requireAuth,
  readJsonBody,
  isSafeGeminiModel
} = require('./_lib/security');

function validateChatPayload(body) {
  const maxMessages = envInt('MOCHI_MAX_MESSAGES', 60, 1, 200);
  const maxTotalChars = envInt('MOCHI_MAX_TOTAL_CHARS', 120000, 1000, 500000);
  const maxSystemChars = envInt('MOCHI_MAX_SYSTEM_CHARS', 16000, 500, 64000);
  const maxAttachments = envInt('MOCHI_MAX_ATTACHMENTS', 6, 0, 20);
  const maxOutputTokens = envInt('MOCHI_MAX_OUTPUT_TOKENS', 4096, 128, 8192);

  const model = typeof body?.model === 'string' && body.model.trim()
    ? body.model.trim()
    : (process.env.MOCHI_DEFAULT_MODEL || 'models/gemini-2.5-flash');

  if (!isSafeGeminiModel(model)) {
    throw Object.assign(new Error('Selected model is not allowed by this server.'), { statusCode: 400 });
  }

  if (!Array.isArray(body?.contents) || body.contents.length === 0) {
    throw Object.assign(new Error('Conversation contents are required.'), { statusCode: 400 });
  }
  if (body.contents.length > maxMessages) {
    throw Object.assign(new Error('This conversation exceeds the maximum message limit. Start a new chat.'), { statusCode: 413 });
  }

  let totalChars = 0;
  let attachmentCount = 0;
  const sanitizedContents = [];

  for (const turn of body.contents) {
    const role = turn?.role === 'model' ? 'model' : 'user';
    if (!Array.isArray(turn?.parts) || turn.parts.length === 0) {
      throw Object.assign(new Error('Invalid message parts.'), { statusCode: 400 });
    }
    const parts = [];
    for (const part of turn.parts) {
      if (typeof part?.text === 'string') {
        totalChars += part.text.length;
        if (totalChars > maxTotalChars) {
          throw Object.assign(new Error('This message exceeds the server text limit.'), { statusCode: 413 });
        }
        parts.push({ text: part.text });
        continue;
      }

      const inline = part?.inline_data || part?.inlineData;
      if (inline && typeof inline === 'object') {
        attachmentCount += 1;
        if (attachmentCount > maxAttachments) {
          throw Object.assign(new Error('Too many attachments in one request. Start a new chat with fewer files.'), { statusCode: 413 });
        }
        const mime = inline.mime_type || inline.mimeType;
        const data = inline.data;
        if (!ALLOWED_MEDIA_MIMES.has(mime) || typeof data !== 'string' || !data.length) {
          throw Object.assign(new Error('Unsupported or invalid attachment format.'), { statusCode: 400 });
        }
        parts.push({ inline_data: { mime_type: mime, data } });
        continue;
      }

      throw Object.assign(new Error('Unsupported content part type.'), { statusCode: 400 });
    }
    sanitizedContents.push({ role, parts });
  }

  const payload = {
    contents: sanitizedContents,
    generationConfig: {
      maxOutputTokens
    }
  };

  if (body?.systemInstruction?.parts && Array.isArray(body.systemInstruction.parts)) {
    const sysText = body.systemInstruction.parts
      .filter(p => typeof p?.text === 'string')
      .map(p => p.text)
      .join('\n')
      .slice(0, maxSystemChars);
    if (sysText.trim()) {
      payload.systemInstruction = { parts: [{ text: sysText }] };
    }
  }

  return { model, payload };
}

module.exports = async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return sendError(res, 405, 'Method not allowed.');
  }

  if (!requireServerConfig(res, { requireGemini: true })) return;

  const session = await requireAuth(req, res, { requireVerifiedEmail: true });
  if (!session) return;

  const ip = getClientIp(req);
  const perMin = envInt('MOCHI_RATE_LIMIT_PER_MIN', 20, 1, 200);
  const perDay = envInt('MOCHI_DAILY_LIMIT', 200, 1, 10000);

  const userMinRate = checkRateLimit('chat:min:uid:' + session.uid, perMin, 60 * 1000);
  if (!userMinRate.allowed) {
    res.setHeader('Retry-After', String(userMinRate.retryAfterSec));
    return sendError(res, 429, 'Rate limit exceeded. Please wait a moment and try again.');
  }

  const ipMinRate = checkRateLimit('chat:min:ip:' + ip, perMin * 2, 60 * 1000);
  if (!ipMinRate.allowed) {
    res.setHeader('Retry-After', String(ipMinRate.retryAfterSec));
    return sendError(res, 429, 'Too many requests from this network. Please wait a moment.');
  }

  const dailyRate = checkRateLimit('chat:day:uid:' + session.uid, perDay, 24 * 60 * 60 * 1000);
  if (!dailyRate.allowed) {
    res.setHeader('Retry-After', String(dailyRate.retryAfterSec));
    return sendError(res, 429, 'Daily message quota reached for this account.');
  }

  const maxBodyBytes = envInt('MOCHI_MAX_BODY_BYTES', 16 * 1024 * 1024, 16 * 1024, 20 * 1024 * 1024);
  let body;
  try {
    body = await readJsonBody(req, maxBodyBytes);
  } catch (err) {
    return sendError(res, err.statusCode || 400, err.message);
  }

  let validated;
  try {
    validated = validateChatPayload(body);
  } catch (err) {
    return sendError(res, err.statusCode || 400, err.message);
  }

  const abortController = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/' + validated.model;
  const upstreamInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env.GEMINI_API_KEY
    },
    body: JSON.stringify(validated.payload),
    signal: abortController.signal
  };

  try {
    let upstream = await fetch(endpoint + ':streamGenerateContent?alt=sse', upstreamInit);
    if (upstream.status === 404 || upstream.status === 405) {
      upstream = await fetch(endpoint + ':generateContent', upstreamInit);
    }

    if (!upstream.ok) {
      let msg = 'Gemini API returned ' + upstream.status;
      try {
        const errData = await upstream.json();
        msg = errData?.error?.message || msg;
      } catch {}
      return sendError(res, upstream.status, msg);
    }

    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    if (contentType.includes('text/event-stream')) {
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
    }

    if (!upstream.body) {
      const text = await upstream.text();
      res.end(text);
      return;
    }

    const reader = upstream.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
      res.end();
    } finally {
      try { await reader.cancel(); } catch {}
      reader.releaseLock();
    }
  } catch (err) {
    if (abortController.signal.aborted) {
      if (!res.writableEnded) res.end();
      return;
    }
    if (!res.headersSent) {
      return sendError(res, 502, 'Could not reach Gemini API from server.');
    }
    if (!res.writableEnded) res.end();
  }
};
