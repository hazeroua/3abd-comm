// Stockage des dossiers dans un fichier JSON sur le volume, avec écriture atomique.
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function createStore(dataDir) {
  mkdirSync(join(dataDir, 'captures'), { recursive: true });
  const file = join(dataDir, 'dossiers.json');
  let state = { applications: [] };
  if (existsSync(file)) {
    try { state = JSON.parse(readFileSync(file, 'utf8')); } catch { /* fichier illisible : on repart d'un état vide */ }
  }
  if (!Array.isArray(state.applications)) state.applications = [];

  function persist() {
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(state, null, 1));
    renameSync(temp, file);
  }

  return {
    all: () => state.applications,
    get: id => state.applications.find(item => item.id === id) || null,
    findByUrl: canonicalUrl => state.applications.find(item => item.canonicalUrl === canonicalUrl) || null,
    add(item) { state.applications.push(item); persist(); return item; },
    save: persist,
    saveCapture(id, label, base64) {
      const name = `${id}-${Date.now()}-${label}.png`;
      writeFileSync(join(dataDir, 'captures', name), Buffer.from(base64, 'base64'));
      return name;
    },
    capturePath: name => join(dataDir, 'captures', name.replace(/[^\w.-]/g, '')),
  };
}

export function canonicalUrl(raw) {
  const url = new URL(raw);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/.test(key)) url.searchParams.delete(key);
  return `${url.origin}${url.pathname.replace(/\/$/, '')}${url.search}`;
}
