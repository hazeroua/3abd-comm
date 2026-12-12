// Petites aides HTTP partagées par les routes du dashboard.
export const security = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()', 'cross-origin-opener-policy': 'same-origin',
};

export function send(response, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  response.writeHead(status, { ...security, 'content-type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', ...headers });
  response.end(json ? JSON.stringify(body) : body);
}

export async function readJson(request, limit = 100_000) {
  let raw = '';
  for await (const chunk of request) { raw += chunk; if (raw.length > limit) throw Object.assign(new Error('Requête trop grande.'), { status: 413 }); }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Requête illisible.'), { status: 400 }); }
}

// Adresse du client : Railway place l'adresse réelle en tête de x-forwarded-for.
export function clientIp(request) {
  const forwarded = String(request.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || request.socket.remoteAddress || 'inconnue';
}

// Requête venant d'un autre site : refusée pour toute action qui modifie quelque chose.
export function crossSite(request) {
  const site = request.headers['sec-fetch-site'];
  if (site && !['same-origin', 'none'].includes(site)) return true;
  const origin = request.headers.origin;
  if (!origin) return false;
  try { return new URL(origin).host !== request.headers.host; } catch { return true; }
}

export function maskEmail(email) {
  const [local = '', domain = ''] = String(email || '').split('@');
  return `${local.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, local.length - 2)))}@${domain}`;
}
