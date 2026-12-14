// Profil de recherche (« Ce que je cherche ») : le prompt qui décrit chaque étudiant pour l'agent conseiller
// (jalon 5, ticket J5-04). Structuré pour le tri des offres, rendu en Markdown pour le modèle, versionné.
// Philosophie : l'agent le met à jour de lui-même dès qu'il apprend quelque chose d'utile ; chaque version
// garde sa raison et son auteur, et l'étudiant peut revenir en arrière à tout moment.

const LISTS = ['postes', 'secteurs', 'contrats', 'lieux', 'criteres_bloquants', 'signaux_positifs', 'entreprises_ciblees', 'entreprises_exclues', 'competences_cles', 'langues', 'notes'];
const TEXTS = ['qui_je_suis', 'duree', 'debut', 'teletravail', 'remuneration_min', 'niveau'];
export const SEARCH_FIELDS = { lists: LISTS, texts: TEXTS };
const MAX_VERSIONS = 100;

export function emptySearchProfile() {
  return { ...Object.fromEntries(TEXTS.map(k => [k, ''])), ...Object.fromEntries(LISTS.map(k => [k, []])), refus: [] };
}

const clean = (value, max = 400) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const uniq = list => { const seen = new Set(); return list.filter(x => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; }); };

// Applique un changement : textes remplacés, listes avec ajouts et retraits (ou remplacement complet).
export function applyChange(current, change) {
  const next = structuredClone(current);
  for (const key of TEXTS) if (change[key] !== undefined) next[key] = clean(change[key], key === 'qui_je_suis' ? 1500 : 300);
  for (const key of LISTS) {
    if (Array.isArray(change[key])) next[key] = uniq(change[key].map(x => clean(x)).filter(Boolean)).slice(0, 40);
    const add = change.ajouter?.[key]; const remove = change.retirer?.[key];
    if (Array.isArray(add)) next[key] = uniq([...next[key], ...add.map(x => clean(x)).filter(Boolean)]).slice(0, 40);
    if (Array.isArray(remove)) { const drop = new Set(remove.map(x => clean(x).toLowerCase())); next[key] = next[key].filter(x => !drop.has(x.toLowerCase())); }
  }
  if (Array.isArray(change.refus_ajouter)) next.refus = [...next.refus, ...change.refus_ajouter.map(r => ({ offre: clean(r.offre, 200), raison: clean(r.raison, 300), le: new Date().toISOString().slice(0, 10) })).filter(r => r.raison)].slice(-30);
  return next;
}

export function diff(before, after) {
  const changes = [];
  for (const key of TEXTS) if (before[key] !== after[key]) changes.push({ champ: key, avant: before[key], apres: after[key] });
  for (const key of LISTS) {
    const added = after[key].filter(x => !before[key].some(y => y.toLowerCase() === x.toLowerCase()));
    const removed = before[key].filter(x => !after[key].some(y => y.toLowerCase() === x.toLowerCase()));
    if (added.length || removed.length) changes.push({ champ: key, ajoute: added, retire: removed });
  }
  if (after.refus.length !== before.refus.length) changes.push({ champ: 'refus', ajoute: after.refus.slice(before.refus.length).map(r => r.raison), retire: [] });
  return changes;
}

const LABELS = {
  qui_je_suis: 'Qui je suis', postes: 'Postes', secteurs: 'Secteurs', contrats: 'Contrats', duree: 'Durée', debut: 'Début', lieux: 'Lieux', teletravail: 'Télétravail',
  remuneration_min: 'Rémunération minimale', niveau: 'Niveau', competences_cles: 'Compétences clés', langues: 'Langues', entreprises_ciblees: 'Entreprises ciblées',
  entreprises_exclues: 'Entreprises exclues', criteres_bloquants: 'Critères bloquants', signaux_positifs: 'Signaux positifs', notes: 'Notes',
};

// Le prompt donné au modèle (tri des offres, conversation) : lisible aussi par l'étudiant.
export function toMarkdown(p) {
  const list = key => (p[key].length ? p[key].map(x => `- ${x}`).join('\n') : '- (non précisé)');
  const text = key => p[key] || '(non précisé)';
  return [
    '# Ce que je cherche', '',
    '## Qui je suis', text('qui_je_suis'), '',
    '## Ce que je cherche',
    `- **Postes** : ${p.postes.join(', ') || '(non précisé)'}`,
    `- **Secteurs** : ${p.secteurs.join(', ') || '(non précisé)'}`,
    `- **Contrats** : ${p.contrats.join(', ') || '(non précisé)'}`,
    `- **Durée** : ${text('duree')} · **Début** : ${text('debut')}`,
    `- **Lieux** : ${p.lieux.join(', ') || '(non précisé)'} · **Télétravail** : ${text('teletravail')}`,
    `- **Rémunération minimale** : ${text('remuneration_min')} · **Niveau** : ${text('niveau')}`,
    `- **Compétences clés** : ${p.competences_cles.join(', ') || '(non précisé)'} · **Langues** : ${p.langues.join(', ') || '(non précisé)'}`, '',
    '## Critères bloquants (une offre qui en touche un est écartée)', list('criteres_bloquants'), '',
    '## Signaux positifs', list('signaux_positifs'), '',
    '## Entreprises', `- Ciblées : ${p.entreprises_ciblees.join(', ') || '(aucune)'}`, `- Exclues : ${p.entreprises_exclues.join(', ') || '(aucune)'}`, '',
    '## Refus récents et raisons', p.refus.length ? p.refus.slice(-10).map(r => `- ${r.offre ? `${r.offre} : ` : ''}${r.raison}`).join('\n') : '- (aucun)', '',
    '## Notes', list('notes'),
  ].join('\n');
}

export function missingEssentials(p) {
  const missing = [];
  if (!p.postes.length) missing.push('postes');
  if (!p.contrats.length) missing.push('contrats');
  if (!p.lieux.length) missing.push('lieux');
  if (!p.debut) missing.push('debut');
  return missing;
}

export function createSearchProfile(store) {
  const state = () => store.searchProfileState();
  const current = () => state().versions.at(-1) || null;
  function save(profile, { by, reason }) {
    const before = current()?.profile || emptySearchProfile();
    const changes = diff(before, profile);
    if (!changes.length && current()) return { version: current(), changes: [] };
    const version = { v: (current()?.v || 0) + 1, at: new Date().toISOString(), by, reason: clean(reason, 300), changes, profile };
    const s = state();
    s.versions.push(version);
    if (s.versions.length > MAX_VERSIONS) s.versions.splice(0, s.versions.length - MAX_VERSIONS);
    store.save();
    return { version, changes };
  }
  return {
    current,
    profile: () => current()?.profile || emptySearchProfile(),
    markdown: () => toMarkdown(current()?.profile || emptySearchProfile()),
    history: () => state().versions.map(({ profile, ...rest }) => rest).reverse(),
    version: v => state().versions.find(x => x.v === Number(v)) || null,
    update: (change, meta) => save(applyChange(current()?.profile || emptySearchProfile(), change), meta),
    // Réécriture complète : les refus déjà appris sont gardés.
    replace: (profile, meta) => { const next = applyChange(emptySearchProfile(), profile); next.refus = structuredClone(current()?.profile.refus || []); return save(next, meta); },
    restore(v, meta) {
      const target = state().versions.find(x => x.v === Number(v));
      if (!target) return null;
      return save(structuredClone(target.profile), { ...meta, reason: meta.reason || `Retour à la version ${v}` });
    },
  };
}

// Rédaction (ou réécriture) par le modèle à partir des CV vérifiés, du profil et de ce que l'étudiant a dit.
const STR = { type: 'string' }; const LIST = { type: 'array', items: STR };
export const DRAFT_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: { ...Object.fromEntries(TEXTS.map(k => [k, STR])), ...Object.fromEntries(LISTS.map(k => [k, LIST])), questions: { ...LIST, description: '3 à 5 questions courtes pour combler ce qui manque, vide si rien ne manque' } },
  required: [...TEXTS, ...LISTS, 'questions'],
};
export async function draftSearchProfile(llm, { cvs, profil, actuel, consignes }) {
  const facts = cvs.filter(cv => cv.ficheValidee && cv.fiche).map(cv => `CV « ${cv.nom} » : ${cv.fiche.titre || ''}. Postes visés : ${(cv.fiche.postes_vises || []).join(', ')}. Compétences : ${(cv.fiche.competences || []).join(', ')}. Faits : ${(cv.fiche.faits || []).join(' | ')}`).join('\n');
  const { result } = await llm.json({
    name: 'profil_recherche',
    system: `Tu rédiges le profil de recherche d'emploi d'un étudiant d'école de commerce : un texte que l'agent qui cherche des offres pour lui lira avant chaque recherche et chaque tri.
Règles : n'invente rien ; déduis seulement ce que les CV, le profil et ses propos montrent clairement ; laisse vide ce qui n'est pas connu et pose plutôt une question.
« criteres_bloquants » : seulement des exclusions nettes (ex. « pas de CDI », « pas hors Île-de-France »). « signaux_positifs » : ce qui rend une offre attirante pour lui.
Phrases courtes, en français. Les questions portent sur l'essentiel manquant (poste, contrat, lieu, date de début, durée).`,
    content: [{ type: 'text', text: `CV vérifiés :\n${facts || '(aucun)'}\n\nProfil de candidature :\n${JSON.stringify(profil)}\n\nProfil de recherche actuel :\n${actuel}\n\nCe que l'étudiant a dit ou demande :\n${consignes || '(rien de plus)'}` }],
    schema: DRAFT_SCHEMA,
  });
  const { questions = [], ...profile } = result;
  return { profile, questions: questions.slice(0, 5) };
}
