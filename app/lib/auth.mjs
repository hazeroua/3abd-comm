// Briques de sécurité des comptes : mots de passe (Argon2id), jetons, limitation des tentatives,
// double authentification TOTP (RFC 6238) et chiffrement des secrets au repos (AES-256-GCM).
import { createHash, createHmac, randomBytes, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';

// Argon2id avec les paramètres minimaux recommandés par l'OWASP (m = 19 Mio, t = 2, p = 1).
// Les paramètres sont inscrits dans l'empreinte : ils sont versionnés avec elle.
const ARGON = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 };
export const hashPassword = password => argonHash(password, ARGON);
export async function verifyPassword(hash, password) {
  try { return await argonVerify(hash, password); } catch { return false; }
}
// Empreinte factice : vérifier quand même un mot de passe si le compte n'existe pas (temps constant).
let dummyHash = null;
export async function verifyAgainstDummy(password) { dummyHash = dummyHash || await hashPassword(randomBytes(16).toString('hex')); await verifyPassword(dummyHash, password); return false; }

export function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

// Connexion par identifiant court (« etudiant1 », « admin ») : il désigne l'adresse <identifiant>@<domaine>.
export function normalizeLogin(raw, domain = '3abd.app') {
  const value = String(raw || '').trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9._-]{1,39}$/.test(value)) return `${value}@${domain}`;
  return normalizeEmail(value);
}

// Liste locale de mots de passe très courants (complétée par la vérification des fuites connues).
const COMMON = new Set(['motdepasse123456', 'azertyuiopqsdfgh', 'password12345678', '123456789012345', 'qwertyuiopasdfgh', 'azertyazertyazerty', 'motdepassemotdepasse', 'iloveyouiloveyou', 'passwordpassword', 'soleil123456789', 'bonjour123456789', 'abcdefghijklmnop']);

// Politique NIST : longueur, pas de règles arbitraires, refus des mots de passe courants ou divulgués.
export async function checkPassword(password, { minLength = 15, email = '', fetchImpl = fetch } = {}) {
  const pw = String(password || '');
  if (pw.length < minLength) return `Choisis une phrase de passe d’au moins ${minLength} caractères (par exemple trois ou quatre mots).`;
  if (pw.length > 128) return 'Mot de passe trop long (128 caractères maximum).';
  const lower = pw.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(pw) || /^(0123456789|1234567890|abcdefghij)/.test(lower)) return 'Ce mot de passe est trop courant. Choisis une phrase de passe plus personnelle.';
  const local = email.split('@')[0];
  if (local && local.length >= 4 && lower.includes(local)) return 'Ton mot de passe ne doit pas contenir ton adresse e-mail.';
  // Fuites connues (Have I Been Pwned, k-anonymat : seuls 5 caractères de l'empreinte SHA-1 partent).
  try {
    const sha1 = createHash('sha1').update(pw).digest('hex').toUpperCase();
    const response = await fetchImpl(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`, { headers: { 'add-padding': 'true' }, signal: AbortSignal.timeout(3000) });
    if (response.ok) {
      const suffix = sha1.slice(5);
      const found = (await response.text()).split('\n').some(line => { const [s, n] = line.trim().split(':'); return s === suffix && Number(n) > 0; });
      if (found) return 'Ce mot de passe apparaît dans des fuites de données connues. Choisis-en un autre.';
    }
  } catch { /* service indisponible : la vérification locale reste appliquée */ }
  return null;
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const tokenHash = token => createHash('sha256').update(String(token)).digest('hex');
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// Limitation des tentatives : fenêtre glissante avec délai progressif, jamais de blocage définitif.
export function createRateLimiter({ limit, windowMs }) {
  const hits = new Map();
  setInterval(() => { const cut = Date.now() - windowMs; for (const [k, list] of hits) { const kept = list.filter(t => t > cut); kept.length ? hits.set(k, kept) : hits.delete(k); } }, windowMs).unref();
  return {
    check(key) {
      const cut = Date.now() - windowMs;
      const list = (hits.get(key) || []).filter(t => t > cut);
      if (list.length >= limit) return { allowed: false, retryAfterMs: list[0] + windowMs - Date.now() };
      return { allowed: true };
    },
    hit(key) { const list = hits.get(key) || []; list.push(Date.now()); hits.set(key, list); },
    reset(key) { hits.delete(key); },
  };
}

// ——— TOTP (RFC 6238), compatible avec les applications d'authentification courantes ———
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buffer) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buffer) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(text) {
  let bits = 0; let value = 0; const out = [];
  for (const char of String(text).replace(/=+$/, '').toUpperCase().replace(/\s/g, '')) {
    const index = B32.indexOf(char); if (index < 0) continue;
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export const newTotpSecret = () => base32Encode(randomBytes(20));
export function totpCode(secret, step) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String(((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
// Accepte le pas courant ± 1 (décalage d'horloge) ; refuse la réutilisation d'un code déjà accepté.
const usedSteps = new Map();
export function verifyTotp(secret, code, replayKey, now = Date.now()) {
  const clean = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(now / 30000);
  for (const candidate of [step - 1, step, step + 1]) {
    if (safeEqual(totpCode(secret, candidate), clean)) {
      if (replayKey && (usedSteps.get(replayKey) ?? -1) >= candidate) return false;
      if (replayKey) usedSteps.set(replayKey, candidate);
      return true;
    }
  }
  return false;
}
export const otpauthUri = (secret, account, issuer = '3abd admin') => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// ——— Chiffrement des secrets au repos ———
export function createSealer(keyMaterial) {
  const key = createHash('sha256').update(`3abd-secrets:${keyMaterial}`).digest();
  return {
    seal(plain) {
      const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
      return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${data.toString('base64url')}`;
    },
    open(sealed) {
      const [version, iv, tag, data] = String(sealed || '').split('.');
      if (version !== 'v1') throw new Error('Secret chiffré illisible.');
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
    },
  };
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('='); if (index < 0) continue;
    out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}
