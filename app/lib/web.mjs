// Accès au web pour l'agent conseiller (jalon 5, ticket J5-05) : recherche (outil de recherche de Claude)
// et lecture de pages publiques. Le serveur ne joint jamais une adresse interne (réseau privé Railway,
// machines des étudiants, base de données) : chaque connexion vérifie l'adresse IP réellement contactée.
import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import { Agent } from 'undici';

const MAX_BYTES = 1_500_000;
const MAX_TEXT = 20_000;

export function isPrivateAddress(ip) {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const lower = ip.toLowerCase();
  return lower === '::' || lower === '::1' || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith('ff');
}
export function isBlockedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return !host || host === 'localhost' || /\.(?:internal|local|localhost|lan|home|corp)$/.test(host) || (isIP(host) && isPrivateAddress(host));
}
// Résolution DNS filtrée : la connexion échoue si l'une des adresses est privée (pas de contournement par DNS).
function safeLookup(hostname, options, callback) {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: options.family || 4 }];
    if (!list.length || list.some(a => isPrivateAddress(a.address))) return callback(Object.assign(new Error('Adresse interne refusée.'), { code: 'EBLOCKED' }));
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}
const publicAgent = new Agent({ connect: { lookup: safeLookup, timeout: 10_000 }, headersTimeout: 15_000, bodyTimeout: 15_000 });

export function domainOf(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}
export const matchesDomain = (url, domain) => { const host = domainOf(url); const d = String(domain || '').toLowerCase().replace(/^www\./, ''); return Boolean(d) && (host === d || host.endsWith(`.${d}`)); };

// Texte lisible et liens d'une page HTML, sans dépendance : suffisant pour lire une offre ou une liste d'offres.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ocirc: 'ô', ecirc: 'ê', icirc: 'î', ucirc: 'û', rsquo: '’', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—' };
const decode = text => text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, code) => code[0] === '#' ? String.fromCodePoint(parseInt(code.slice(code[1] === 'x' || code[1] === 'X' ? 2 : 1), code[1] === 'x' || code[1] === 'X' ? 16 : 10) || 32) : (ENTITIES[code.toLowerCase()] ?? m));
// Données structurées des offres (schema.org JobPosting) : souvent plus fiables que le texte affiché.
export function parseJobPostings(blocks) {
  const jobs = [];
  for (const block of blocks) {
    try {
      const data = JSON.parse(String(block).trim());
      for (const node of [data, ...(data?.['@graph'] || [])].flat()) if (node?.['@type'] === 'JobPosting') {
        const place = [node.jobLocation].flat()[0]?.address;
        jobs.push({ titre: node.title || '', entreprise: node.hiringOrganization?.name || '', lieu: place?.addressLocality || '', contrat: [node.employmentType].flat().filter(Boolean).join(', '), publieLe: node.datePosted || '', limite: node.validThrough || '' });
      }
    } catch { /* bloc illisible */ }
  }
  return jobs.slice(0, 20);
}

export function htmlToPage(html, baseUrl) {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 300);
  const jobs = parseJobPostings([...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]));
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const url = new URL(decode(m[1]), baseUrl).href;
      if (!/^https?:/.test(url)) continue;
      const text = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 120);
      if (text && !links.some(l => l.url === url)) links.push({ texte: text, url });
    } catch { /* lien invalide */ }
    if (links.length >= 150) break;
  }
  const text = decode(html
    .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|header|footer|br)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { titre: title, texte: text.slice(0, MAX_TEXT), tronque: text.length > MAX_TEXT, liens: links, offresStructurees: jobs };
}

export async function fetchPublicPage(url, { fetchImpl = fetch, dispatcher = publicAgent } = {}) {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    let parsed;
    try { parsed = new URL(current); } catch { throw Object.assign(new Error('Lien invalide.'), { code: 'INVALID' }); }
    if (!/^https?:$/.test(parsed.protocol) || isBlockedHostname(parsed.hostname) || (parsed.port && !['80', '443'].includes(parsed.port))) throw Object.assign(new Error('Adresse non autorisée (réseau interne ou port inhabituel).'), { code: 'FORBIDDEN' });
    let response;
    try {
      response = await fetchImpl(parsed.href, { redirect: 'manual', dispatcher, signal: AbortSignal.timeout(20_000),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; 3abd-agent/1.0; +https://3abd.app)', accept: 'text/html,application/xhtml+xml,text/plain;q=0.9', 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.6' } });
    } catch (error) {
      const blocked = error.cause?.code === 'EBLOCKED' || error.code === 'EBLOCKED';
      throw Object.assign(new Error(blocked ? 'Adresse interne refusée.' : `Page injoignable (${error.cause?.code || error.message}).`), { code: blocked ? 'FORBIDDEN' : 'UNREACHABLE' });
    }
    if ([301, 302, 303, 307, 308].includes(response.status) && response.headers.get('location')) { current = new URL(response.headers.get('location'), parsed).href; continue; }
    if (response.status === 401 || response.status === 403 || response.status === 429) throw Object.assign(new Error(`Le site bloque la lecture automatique (HTTP ${response.status}). Essaie le mode navigateur ou une autre piste.`), { code: 'BLOCKED' });
    if (!response.ok) throw Object.assign(new Error(`Page indisponible (HTTP ${response.status}).`), { code: 'UNREACHABLE' });
    const type = response.headers.get('content-type') || '';
    if (!/text\/html|application\/xhtml|text\/plain/.test(type)) throw Object.assign(new Error(`Type de contenu non lu : ${type.split(';')[0] || 'inconnu'}.`), { code: 'UNSUPPORTED' });
    const reader = response.body.getReader(); const chunks = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BYTES) { reader.cancel().catch(() => {}); break; } chunks.push(value); }
    const raw = Buffer.concat(chunks).toString('utf8');
    const page = /text\/plain/.test(type) ? { titre: '', texte: raw.slice(0, MAX_TEXT), tronque: raw.length > MAX_TEXT, liens: [], offresStructurees: [] } : htmlToPage(raw, parsed.href);
    return { url: parsed.href, ...page };
  }
  throw Object.assign(new Error('Trop de redirections.'), { code: 'UNREACHABLE' });
}

// Recherche web via l'outil de recherche de Claude : on garde les résultats bruts (titre, lien, âge de la page).
export function createWebSearch({ apiKey, baseUrl = 'https://api.anthropic.com', model = 'claude-sonnet-5-5', fetchImpl = fetch, onUsage = null }) {
  const enabled = Boolean(apiKey);
  async function search(query, { blockedDomains = [], country = 'FR' } = {}) {
    if (!enabled) throw Object.assign(new Error('Recherche web indisponible (clé Anthropic absente).'), { code: 'CONFLICT' });
    const tool = { type: 'web_search_20250305', name: 'web_search', max_uses: 1, user_location: { type: 'approximate', country } };
    const blocked = [...new Set(blockedDomains.filter(Boolean))].slice(0, 50);
    if (blocked.length) tool.blocked_domains = blocked;
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/messages`, {
      method: 'POST', signal: AbortSignal.timeout(60_000),
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 300, tools: [tool],
        system: 'Lance exactement une recherche web avec la requête fournie, telle quelle, puis réponds « ok ». Ne résume rien.',
        messages: [{ role: 'user', content: `Requête : ${query}` }] }),
    });
    const data = await response.json().catch(() => ({}));
    onUsage?.({ id: data.id, model: data.model || model, usage: data.usage || null, source: 'anthropic-web-search' });
    if (!response.ok) throw Object.assign(new Error(`Recherche web : HTTP ${response.status} ${data?.error?.message || ''}`.trim()), { code: response.status === 400 ? 'CONFLICT' : 'UNREACHABLE' });
    const block = (data.content || []).find(b => b.type === 'web_search_tool_result');
    if (!block) return [];
    if (!Array.isArray(block.content)) throw Object.assign(new Error(`Recherche web : ${block.content?.error_code || 'erreur'}.`), { code: 'UNREACHABLE' });
    return block.content.filter(r => r.type === 'web_search_result').map(r => ({ titre: r.title, url: r.url, age: r.page_age || null }));
  }
  return { enabled, search };
}
