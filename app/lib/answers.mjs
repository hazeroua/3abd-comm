// « Mes réponses » : les réponses de l'étudiant aux questions des formulaires, données une fois
// et réutilisées pour toutes les candidatures (comme des variables d'environnement).
// Jamais de secret ici : mots de passe, codes et coordonnées bancaires sont refusés.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ANSWER_TYPES = ['texte', 'texte_long', 'nombre', 'oui_non', 'choix', 'date'];
const MAX_ANSWERS = 200;
const SECRET = /mot\s*de\s*passe|password|passwd|\bmdp\b|code\s*(sms|de\s*v[ée]rification|secret|pin)|\bpin\b|\botp\b|iban|\bbic\b|carte\s*bancaire|num[ée]ro\s*de\s*carte|\bcvv\b|cryptogramme|s[ée]curit[ée]\s*sociale|\bnir\b/i;

export class AnswerError extends Error {}

export function answerKey(value) {
  const key = String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  if (!key) throw new AnswerError('Clé de réponse vide.');
  return key;
}

export function isSecretQuestion(...texts) { return texts.some(text => SECRET.test(String(text || ''))); }

// Question telle que l'agent la propose, nettoyée.
export function cleanQuestion(q = {}) {
  const libelle = String(q.libelle || q.question || q.cle || '').trim().slice(0, 200);
  const cle = answerKey(q.cle || libelle);
  const type = ANSWER_TYPES.includes(q.type) ? q.type : 'texte';
  const options = type === 'choix' ? [...new Set((Array.isArray(q.options) ? q.options : []).map(o => String(o).trim().slice(0, 120)).filter(Boolean))].slice(0, 20) : undefined;
  return { cle, libelle: libelle || cle, type: type === 'choix' && !options?.length ? 'texte' : type, ...(options?.length ? { options } : {}),
    aide: q.aide ? String(q.aide).slice(0, 300) : undefined, obligatoire: q.obligatoire !== false, reutilisable: q.reutilisable !== false,
    secret: isSecretQuestion(libelle, q.cle, q.aide) };
}

export function normalizeValue(type, value) {
  if (value === undefined || value === null) return '';
  if (type === 'oui_non') { const v = String(value).trim().toLowerCase(); return ['oui', 'true', '1', 'yes'].includes(v) ? 'oui' : ['non', 'false', '0', 'no'].includes(v) ? 'non' : ''; }
  if (type === 'nombre') { const v = String(value).trim().replace(',', '.'); return v === '' || Number.isNaN(Number(v)) ? '' : v; }
  return String(value).trim().slice(0, type === 'texte_long' ? 4000 : 500);
}

export function createAnswers({ dir }) {
  const file = join(dir, 'answers.json');
  let data = { items: {}, history: [] };
  try { if (existsSync(file)) data = { items: {}, history: [], ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* fichier abîmé : on repart vide plutôt que de bloquer */ }
  const persist = () => { writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 1)); renameSync(`${file}.tmp`, file); };
  const now = () => new Date().toISOString();
  const log = (cle, action, by, avant, apres) => { data.history.push({ at: now(), cle, action, by, avant, apres }); data.history = data.history.slice(-300); };

  return {
    list: () => Object.values(data.items).sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr')),
    get: cle => { try { return data.items[answerKey(cle)] || null; } catch { return null; } },
    history: (limit = 50) => data.history.slice(-limit).reverse(),
    set({ cle, libelle, type = 'texte', valeur, options }, by = 'etudiant') {
      const q = cleanQuestion({ cle, libelle, type, options });
      if (q.secret) throw new AnswerError('Les mots de passe, codes et données bancaires ne sont jamais enregistrés dans « Mes réponses ».');
      const value = normalizeValue(q.type, valeur);
      if (!value) throw new AnswerError(`Réponse vide pour « ${q.libelle} ».`);
      if (isSecretQuestion(value) && q.type !== 'texte_long') throw new AnswerError('Cette réponse ressemble à un secret : elle n’est pas enregistrée.');
      const before = data.items[q.cle];
      if (!before && Object.keys(data.items).length >= MAX_ANSWERS) throw new AnswerError(`${MAX_ANSWERS} réponses au plus : supprime-en une d’abord.`);
      const item = { cle: q.cle, libelle: q.libelle, type: q.type, ...(q.options ? { options: q.options } : {}), valeur: value, updatedAt: now(), by };
      data.items[q.cle] = item;
      log(q.cle, before ? 'modifiee' : 'ajoutee', by, before?.valeur, value);
      persist();
      return item;
    },
    remove(cle, by = 'etudiant') {
      const key = answerKey(cle); const before = data.items[key];
      if (!before) return false;
      delete data.items[key]; log(key, 'supprimee', by, before.valeur, null); persist();
      return true;
    },
    // Ce que voit l'agent navigateur au début de chaque candidature.
    forPrompt: () => Object.values(data.items).map(({ cle, libelle, valeur }) => ({ cle, libelle, valeur })),
  };
}
