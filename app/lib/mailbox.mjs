import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { getDomain } from 'tldts';

const scope = 'https://www.googleapis.com/auth/gmail.readonly';
const challenge = verifier => createHash('sha256').update(verifier).digest('base64url');
const samePortal = (host, portal) => getDomain(host, { extractHostname: false, allowPrivateDomains: true }) === portal;
const textOf = part => {
  if (!part) return '';
  const own = part.body?.data ? Buffer.from(part.body.data, 'base64url').toString('utf8') : '';
  return own + (part.parts || []).map(textOf).join('\n');
};

export function createMailbox({ dir, sealer, clientId, clientSecret, redirectUri, fetchImpl = fetch,
  authUrl = 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl = 'https://oauth2.googleapis.com/token', apiUrl = 'https://gmail.googleapis.com/gmail/v1' }) {
  const file = join(dir, 'gmail-connection.json');
  const configured = Boolean(clientId && clientSecret && redirectUri);
  let pending = null;
  let access = null;
  const stored = () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const save = state => { writeFileSync(`${file}.tmp`, JSON.stringify(state)); renameSync(`${file}.tmp`, file); };
  const json = async (url, options = {}) => {
    const response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(15000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Google a refusé la requête (${response.status}).`);
    return data;
  };
  const token = async body => json(tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  async function accessToken() {
    if (access && Date.now() < access.expiresAt) return access.value;
    const state = stored();
    if (!state?.refreshTokenEnc) throw new Error('Connecte Gmail dans 3abd avant de créer un compte portail.');
    if (state.expiredAt) throw new Error('L’accès Gmail a expiré : reconnecte Gmail dans « E-mail et accès ».');
    let refreshed;
    try { refreshed = await token({ client_id: clientId, client_secret: clientSecret, refresh_token: sealer.open(state.refreshTokenEnc), grant_type: 'refresh_token' }); }
    catch (error) {
      // Accès révoqué ou expiré (7 jours en mode Test chez Google) : on le dit au lieu d'échouer en boucle.
      if (/\(400\)|\(401\)/.test(error.message)) { save({ ...state, expiredAt: new Date().toISOString() }); throw new Error('L’accès Gmail a expiré : reconnecte Gmail dans « E-mail et accès ».'); }
      throw error;
    }
    if (!refreshed.access_token) throw new Error('Google n’a pas renouvelé l’accès à Gmail.');
    access = { value: refreshed.access_token, expiresAt: Date.now() + Math.max(60, Number(refreshed.expires_in || 3600) - 60) * 1000 };
    return access.value;
  }
  async function gmail(path, params = {}) {
    const url = new URL(`${apiUrl}/users/me/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return json(url, { headers: { authorization: `Bearer ${await accessToken()}` } });
  }
  return {
    status() { const state = stored(); return { configured, connected: Boolean(state?.refreshTokenEnc && !state.expiredAt), expired: Boolean(state?.expiredAt), email: state?.email || null, connectedAt: state?.connectedAt || null }; },
    begin() {
      if (!configured) throw new Error('Connexion Gmail non configurée sur 3abd.');
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      pending = { state, verifier, expiresAt: Date.now() + 10 * 60_000 };
      const url = new URL(authUrl);
      for (const [key, value] of Object.entries({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope, access_type: 'offline', prompt: 'consent', state, code_challenge: challenge(verifier), code_challenge_method: 'S256' })) url.searchParams.set(key, value);
      return url.toString();
    },
    async complete(state, code) {
      const active = pending; pending = null;
      if (!active || active.state !== state || Date.now() > active.expiresAt || !code) throw new Error('Connexion Google expirée. Recommence depuis 3abd.');
      const granted = await token({ client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code, code_verifier: active.verifier, grant_type: 'authorization_code' });
      if (!granted.access_token || !granted.refresh_token || !String(granted.scope || '').split(' ').includes(scope)) throw new Error('Google n’a pas accordé l’accès nécessaire à Gmail.');
      const profile = await json(`${apiUrl}/users/me/profile`, { headers: { authorization: `Bearer ${granted.access_token}` } });
      if (!profile.emailAddress) throw new Error('Adresse Gmail introuvable.');
      save({ email: profile.emailAddress.toLowerCase(), refreshTokenEnc: sealer.seal(granted.refresh_token), connectedAt: new Date().toISOString() });
      access = { value: granted.access_token, expiresAt: Date.now() + Math.max(60, Number(granted.expires_in || 3600) - 60) * 1000 };
      return this.status();
    },
    disconnect() { pending = null; access = null; if (existsSync(file)) unlinkSync(file); },
    async findVerification({ portalHost, since }) {
      const state = stored();
      if (!state) throw new Error('Gmail n’est pas connecté.');
      const listed = await gmail('messages', { q: `to:${state.email} newer_than:1d`, maxResults: '20' });
      for (const row of listed.messages || []) {
        const message = await gmail(`messages/${encodeURIComponent(row.id)}`, { format: 'full' });
        if (Number(message.internalDate || 0) < Date.parse(since) - 60_000) continue;
        const headers = Object.fromEntries((message.payload?.headers || []).map(x => [x.name.toLowerCase(), x.value]));
        if (!String(headers.to || '').toLowerCase().includes(state.email)) continue;
        const body = textOf(message.payload).replace(/&amp;/g, '&');
        const links = [...body.matchAll(/https:\/\/[^\s"'<>]+/g)].map(x => x[0].replace(/[).,;]+$/, ''));
        const fromDomain = (String(headers.from || '').match(/@([a-z0-9.-]+)/i) || [])[1]?.toLowerCase();
        const trustedSender = fromDomain && samePortal(fromDomain, portalHost);
        if (!trustedSender) continue;
        const link = links.find(raw => { try { return samePortal(new URL(raw).hostname.toLowerCase(), portalHost); } catch { return false; } });
        const code = (body.match(/(?:code|verification|vérification|confirmer)[^\d]{0,80}(\d{6})/i) || [])[1];
        if (link || code) return { found: true, link: link || null, code: code || null, subject: String(headers.subject || '').slice(0, 120) };
      }
      return { found: false };
    },
  };
}
