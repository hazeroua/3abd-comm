import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { getDomain } from 'tldts';

const cleanHost = value => {
  const host = new URL(value).hostname.toLowerCase();
  const domain = getDomain(host, { extractHostname: false, allowPrivateDomains: true });
  if (!domain) throw new Error('Domaine du portail invalide.');
  return domain;
};

export function createPortalAccounts({ dir, sealer }) {
  const file = join(dir, 'portal-accounts.json');
  let items = [];
  if (existsSync(file)) items = JSON.parse(readFileSync(file, 'utf8'));
  const save = () => { writeFileSync(`${file}.tmp`, JSON.stringify(items)); renameSync(`${file}.tmp`, file); };
  const publicItem = item => ({ id: item.id, host: item.host, email: item.email, status: item.status, createdAt: item.createdAt, updatedAt: item.updatedAt });
  return {
    list: () => items.map(publicItem),
    get: id => items.find(x => x.id === id) || null,
    forPage: (pageUrl, email) => items.find(x => x.host === cleanHost(pageUrl) && x.email === email) || null,
    prepare(pageUrl, email) {
      const host = cleanHost(pageUrl);
      const existing = items.find(x => x.host === host && x.email === email);
      if (existing) return publicItem(existing);
      const at = new Date().toISOString();
      const item = { id: randomUUID(), host, email, passwordEnc: sealer.seal(`aA1!${randomBytes(12).toString('base64url')}`), status: 'prepared', createdAt: at, updatedAt: at };
      items.push(item); save(); return publicItem(item);
    },
    password(id) { const item = items.find(x => x.id === id); if (!item) throw new Error('Compte portail introuvable.'); return sealer.open(item.passwordEnc); },
    mark(id, status) {
      if (!['prepared', 'registered', 'confirmed'].includes(status)) throw new Error('Statut de compte invalide.');
      const item = items.find(x => x.id === id); if (!item) throw new Error('Compte portail introuvable.');
      item.status = status; item.updatedAt = new Date().toISOString(); save(); return publicItem(item);
    },
    remove(id) { const before = items.length; items = items.filter(x => x.id !== id); if (items.length !== before) save(); return items.length !== before; },
    removeAll() { items = []; if (existsSync(file)) unlinkSync(file); },
  };
}
