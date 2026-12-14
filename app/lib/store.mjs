// Stockage des dossiers dans un fichier JSON sur le volume, avec écriture atomique.
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

export function createStore(dataDir) {
  for (const dir of ['captures', 'cvs', 'cv-figes']) mkdirSync(join(dataDir, dir), { recursive: true });
  const file = join(dataDir, 'dossiers.json');
  let state = { applications: [] };
  if (existsSync(file)) {
    try { state = JSON.parse(readFileSync(file, 'utf8')); }
    catch (error) { throw new Error(`Le fichier de données est illisible : arrêt pour éviter de perdre les dossiers et crédits (${error.message}).`); }
  }
  if (!Array.isArray(state.applications)) state.applications = [];
  if (!Array.isArray(state.cvs)) state.cvs = [];
  if (!Array.isArray(state.letterExamples)) state.letterExamples = [];
  if (!Array.isArray(state.letters)) state.letters = [];
  if (!Array.isArray(state.letterPromptVersions)) state.letterPromptVersions = [];
  if (!state.credit || typeof state.credit !== 'object') state.credit = {};
  if (!Array.isArray(state.credit.entries)) state.credit.entries = [];
  if (!Array.isArray(state.credit.reservations)) state.credit.reservations = [];
  if (!Array.isArray(state.credit.usage)) state.credit.usage = [];
  if (!Array.isArray(state.toolCalls)) state.toolCalls = [];
  if (!state.searchProfile || !Array.isArray(state.searchProfile.versions)) state.searchProfile = { versions: [] };
  if (!Array.isArray(state.offers)) state.offers = [];
  if (!state.advisor || typeof state.advisor !== 'object') state.advisor = {};
  for (const [key, empty] of [['messages', []], ['files', []], ['runs', []], ['notified', {}], ['conversations', []]]) if (!state.advisor[key] || typeof state.advisor[key] !== 'object') state.advisor[key] = empty;
  if (!Array.isArray(state.pistes)) state.pistes = [];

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
    // Bibliothèque de CV : un PDF par CV, fiche dans l'état.
    cvs: () => state.cvs,
    cv: id => state.cvs.find(cv => cv.id === id) || null,
    addCv(cv, buffer) { writeFileSync(join(dataDir, 'cvs', `${cv.id}.pdf`), buffer); state.cvs.push(cv); persist(); return cv; },
    removeCv(id) { state.cvs = state.cvs.filter(cv => cv.id !== id); persist(); },
    cvPath: id => join(dataDir, 'cvs', `${String(id).replace(/[^\w-]/g, '')}.pdf`),
    // Copie figée du CV d'un dossier : ce qui est envoyé ne change plus.
    freezeCv(appId, cvId) { const target = join(dataDir, 'cv-figes', `${appId}.pdf`); copyFileSync(join(dataDir, 'cvs', `${cvId}.pdf`), target); return target; },
    frozenCvPath: appId => join(dataDir, 'cv-figes', `${String(appId).replace(/[^\w-]/g, '')}.pdf`),
    letterExamples: () => state.letterExamples,
    letters: () => state.letters,
    letterPromptVersions: () => state.letterPromptVersions,
    addLetterExample(item) { state.letterExamples.push(item); persist(); return item; },
    removeLetterExample(id) { state.letterExamples = state.letterExamples.filter(item => item.id !== id); persist(); },
    addLetter(item) { state.letters.push(item); persist(); return item; },
    addLetterPromptVersion(item) { state.letterPromptVersions.push(item); persist(); return item; },
    credit: () => state.credit,
    // Journal des appels d'outils (agent, dashboard, Telegram) : les 500 derniers.
    logTool(entry) { state.toolCalls.push(entry); if (state.toolCalls.length > 500) state.toolCalls.splice(0, state.toolCalls.length - 500); persist(); },
    toolCalls: () => state.toolCalls,
    searchProfileState: () => state.searchProfile,
    offers: () => state.offers,
    advisorState: () => state.advisor,
    pistes: () => state.pistes,
  };
}

export function canonicalUrl(raw) {
  const url = new URL(raw);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/.test(key)) url.searchParams.delete(key);
  return `${url.origin}${url.pathname.replace(/\/$/, '')}${url.search}`;
}
