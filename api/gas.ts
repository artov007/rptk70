/**
 * Server-side bridge for a GitHub Pages frontend. Configure GAS_URL and
 * ALLOWED_ORIGIN in Vercel; the browser never chooses the upstream URL.
 */

const POST_ACTIONS = new Set([
  'verifyPin', 'updatePin', 'getTemplates', 'saveTemplate', 'deleteTemplate',
  'createSession', 'getSessionLive', 'getSessions', 'joinSession',
  'submitResponse', 'closeSession', 'reopenSession', 'pauseSession',
  'extendSession', 'toggleResponseCheck',
]);
const MAX_BODY_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 25_000;

function configuredGasUrl(): URL | null {
  try {
    const url = new URL((process.env.GAS_URL ?? '').trim());
    if (url.protocol !== 'https:' || url.hostname !== 'script.google.com' ||
        url.username || url.password || url.search || url.hash ||
        !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/.test(url.pathname)) return null;
    return url;
  } catch {
    return null;
  }
}

function allowedOrigin(request: Request): string | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  let ownOrigin: string;
  try { ownOrigin = new URL(request.url).origin; }
  catch { return null; }
  if (origin === ownOrigin) return origin;
  const siteOrigin = (process.env.ALLOWED_ORIGIN ?? '').trim();
  try {
    const allowed = new URL(siteOrigin);
    if (allowed.protocol === 'https:' && allowed.origin === siteOrigin && origin === siteOrigin) return origin;
  } catch { /* An unset or malformed value permits no cross-origin clients. */ }
  return null;
}

function headers(origin: string | null): Headers {
  const result = new Headers({
    'Cache-Control': 'no-store, max-age=0',
    'Content-Type': 'application/json; charset=utf-8',
    'Vary': 'Origin',
  });
  if (origin) {
    result.set('Access-Control-Allow-Origin', origin);
    result.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    result.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  return result;
}

function json(data: Record<string, unknown>, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}

function fail(code: string, message: string, status: number, origin: string | null): Response {
  return json({ ok: false, code, message }, status, origin);
}

async function fetchGoogle(url: URL, method: 'GET' | 'POST', body?: string): Promise<Response> {
  const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  let current = url;
  let currentMethod = method;
  let currentBody = body;
  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(current, {
      method: currentMethod,
      body: currentBody,
      headers: currentBody === undefined ? undefined : { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'manual',
      cache: 'no-store',
      signal,
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get('location');
    if (!location) throw new Error('missing_redirect');
    const next = new URL(location, current);
    // ContentService redirects to a one-time URL on this exact Google host.
    if (next.protocol !== 'https:' || next.hostname !== 'script.googleusercontent.com' ||
        next.username || next.password) throw new Error('unexpected_redirect');
    current = next;
    if (response.status === 301 || response.status === 302 || response.status === 303) {
      currentMethod = 'GET';
      currentBody = undefined;
    }
  }
  throw new Error('too_many_redirects');
}

async function forward(url: URL, method: 'GET' | 'POST', origin: string | null, body?: string): Promise<Response> {
  try {
    const upstream = await fetchGoogle(url, method, body);
    if (!upstream.ok) {
      return fail('upstream_http', 'Google Apps Script недоступен. Проверьте публикацию веб-приложения и доступ для всех.', 502, origin);
    }
    const raw = await upstream.text();
    let value: unknown;
    try { value = JSON.parse(raw); }
    catch { return fail('upstream_response', 'Google Apps Script вернул неожиданный ответ. Проверьте адрес и права доступа.', 502, origin); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return fail('upstream_response', 'Google Apps Script вернул неожиданный формат данных.', 502, origin);
    }
    return json(value as Record<string, unknown>, 200, origin);
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return fail('upstream_timeout', 'Google Apps Script слишком долго отвечает. Попробуйте ещё раз.', 504, origin);
    }
    return fail('upstream_network', 'Не удалось связаться с Google Apps Script. Проверьте настройки публикации.', 502, origin);
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const originHeader = request.headers.get('origin');
    const origin = allowedOrigin(request);
    if (originHeader && !origin) {
      return fail('origin_denied', 'Этот сайт не может обращаться к серверу.', 403, null);
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: headers(origin) });
    }
    if (request.method !== 'GET' && request.method !== 'POST') {
      const response = fail('method_not_allowed', 'Метод не поддерживается.', 405, origin);
      response.headers.set('Allow', 'GET, POST, OPTIONS');
      return response;
    }
    const gasUrl = configuredGasUrl();
    if (!gasUrl) {
      return fail('not_configured', 'Адрес Google Apps Script ещё не настроен на сервере.', 503, origin);
    }
    if (request.method === 'GET') {
      const incoming = new URL(request.url);
      const action = incoming.searchParams.get('action') ?? 'ping';
      if (action !== 'ping' && action !== 'getSession') {
        return fail('unknown_action', 'Неизвестное действие.', 400, origin);
      }
      gasUrl.searchParams.set('action', action);
      if (action === 'getSession') {
        const sessionId = incoming.searchParams.get('session_id') ?? '';
        if (!sessionId || sessionId.length > 40) {
          return fail('invalid_session', 'Неверный код сессии.', 400, origin);
        }
        gasUrl.searchParams.set('session_id', sessionId);
      }
      return forward(gasUrl, 'GET', origin);
    }
    const contentType = request.headers.get('content-type') ?? '';
    if (!/^(text\/plain|application\/json)(;|$)/i.test(contentType)) {
      return fail('unsupported_media_type', 'Ожидается JSON-запрос.', 415, origin);
    }
    const reportedLength = Number(request.headers.get('content-length'));
    if (Number.isFinite(reportedLength) && reportedLength > MAX_BODY_BYTES) {
      return fail('payload_too_large', 'Запрос слишком большой.', 413, origin);
    }
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return fail('payload_too_large', 'Запрос слишком большой.', 413, origin);
    }
    let payload: unknown;
    try { payload = JSON.parse(raw); }
    catch { return fail('invalid_json', 'Неверный формат запроса.', 400, origin); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
        !POST_ACTIONS.has((payload as { action?: string }).action ?? '')) {
      return fail('unknown_action', 'Неизвестное действие.', 400, origin);
    }
    return forward(gasUrl, 'POST', origin, raw);
  },
};
