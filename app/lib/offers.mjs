// Offres trouvées par l'agent et mémoire des pistes (où chercher) pour chaque étudiant (jalon 5, J5-05).
// Une même offre relayée sur plusieurs sites n'est gardée qu'une fois : lien canonique, puis
// entreprise + intitulé + ville.
import { randomUUID } from 'node:crypto';
import { domainOf } from './web.mjs';

const TRACKING = /^(utm_\w+|gclid|fbclid|msclkid|ref|refid|source|src|trk|trackingid|from|origin|mc_[a-z]+|_hs[a-z]+)$/i;
export function canonicalUrl(raw) {
  try {
    const url = new URL(raw);
    url.hash = '';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    const path = url.pathname.replace(/\/+$/, '') || '/';
    return `${url.protocol}//${url.hostname}${path}${url.searchParams.toString() ? `?${url.searchParams}` : ''}`;
  } catch { return String(raw || ''); }
}
const norm = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(h\/f|f\/h|m\/f|f\/m|h-f|f-h|\(h\/f\)|sas|sarl|sa|group|groupe)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const city = text => norm(String(text || '').split(/[,(\-–]/)[0]);
export const offerKey = o => (o.entreprise && o.titre ? `${norm(o.entreprise)}|${norm(o.titre)}|${city(o.lieu)}` : null);

const STATUTS = ['nouvelle', 'proposee', 'ecartee', 'refusee', 'postulee'];
export { STATUTS };
const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function createOffers(store) {
  const now = () => new Date().toISOString();
  function save(input, { by }) {
    const offers = store.offers();
    const canonical = canonicalUrl(input.url);
    const key = offerKey(input);
    const existing = offers.find(o => o.canonical === canonical || o.sources.some(s => canonicalUrl(s) === canonical) || (key && o.cle === key));
    const fields = { titre: clip(input.titre, 200), entreprise: clip(input.entreprise, 150), lieu: clip(input.lieu, 150), contrat: clip(input.contrat, 80), debut: clip(input.debut, 80), duree: clip(input.duree, 80), remuneration: clip(input.remuneration, 120), teletravail: clip(input.teletravail, 80), publieLe: clip(input.publieLe, 40), resume: clip(input.resume, 1200) };
    if (existing) {
      // Même offre vue ailleurs : on complète sans écraser ce qui est connu.
      for (const [k, v] of Object.entries(fields)) if (v && !existing[k]) existing[k] = v;
      if (input.texte && !existing.texte) existing.texte = String(input.texte).slice(0, 12000);
      if (!existing.sources.some(s => canonicalUrl(s) === canonical)) existing.sources.push(input.url);
      existing.derniereVue = now();
      store.save();
      return { offre: existing, nouvelle: false };
    }
    const offre = { id: randomUUID(), url: input.url, canonical, cle: key, ...fields, texte: input.texte ? String(input.texte).slice(0, 12000) : '', sources: [input.url], piste: clip(input.piste || domainOf(input.url), 200), statut: 'nouvelle', raison: '', trouveePar: by, premiereVue: now(), derniereVue: now() };
    offers.push(offre);
    if (offers.length > 2000) offers.splice(0, offers.length - 2000);
    store.save();
    return { offre, nouvelle: true };
  }
  function setStatus(id, statut, raison, by) {
    const offre = store.offers().find(o => o.id === id);
    if (!offre) return null;
    Object.assign(offre, { statut, raison: clip(raison, 300), statutPar: by, statutLe: now() });
    store.save();
    return offre;
  }
  return {
    save, setStatus,
    get: id => store.offers().find(o => o.id === id) || null,
    findByUrl: url => { const c = canonicalUrl(url); return store.offers().find(o => o.canonical === c || o.sources.some(s => canonicalUrl(s) === c)) || null; },
    list: ({ statut, limite = 50 } = {}) => store.offers().filter(o => !statut || o.statut === statut).slice(-limite).reverse(),
  };
}

// Pistes : sites, pages et requêtes. Celles que l'étudiant a exclues ne peuvent pas être réactivées par l'agent.
export function createPistes(store) {
  const now = () => new Date().toISOString();
  const normalizeTarget = (cible, type) => (type === 'requete' ? clip(cible, 200) : type === 'site' ? (domainOf(cible.includes('://') ? cible : `https://${cible}`) || clip(cible, 200).toLowerCase()) : canonicalUrl(cible));
  function find(cible, type) { const target = normalizeTarget(cible, type); return store.pistes().find(p => p.type === type && p.cible === target) || null; }
  function ensure(cible, type, by) {
    let piste = find(cible, type);
    if (!piste) {
      piste = { id: randomUUID(), type, cible: normalizeTarget(cible, type), etat: 'active', ajoutePar: by, note: '', stats: { visites: 0, offres: 0, vides: 0, bloquees: 0 }, ajouteeLe: now(), derniereVisite: null };
      store.pistes().push(piste);
    }
    return piste;
  }
  return {
    list() {
      const score = p => p.stats.offres * 3 - p.stats.vides - p.stats.bloquees * 2;
      const all = store.pistes();
      return { actives: all.filter(p => p.etat === 'active').sort((a, b) => score(b) - score(a)), exclues: all.filter(p => p.etat === 'exclue') };
    },
    note(cible, type, resultat, { nbOffres = 0, note = '', by }) {
      const piste = ensure(cible, type, by);
      piste.stats.visites += 1;
      if (resultat === 'offres') piste.stats.offres += Math.max(1, nbOffres);
      if (resultat === 'vide') piste.stats.vides += 1;
      if (resultat === 'bloque') piste.stats.bloquees += 1;
      if (note) piste.note = clip(note, 300);
      piste.derniereVisite = now();
      store.save();
      return piste;
    },
    setState(cible, type, etat, { note = '', by }) {
      const piste = ensure(cible, type, by);
      if (by === 'agent' && piste.etat === 'exclue' && piste.exclueePar === 'etudiant' && etat === 'active') return { refused: true, piste };
      piste.etat = etat;
      if (etat === 'exclue') piste.exclueePar = by;
      if (note) piste.note = clip(note, 300);
      store.save();
      return { piste };
    },
    excludedDomains: () => store.pistes().filter(p => p.etat === 'exclue' && p.type === 'site').map(p => p.cible),
    isExcluded(url) { const host = domainOf(url); return store.pistes().some(p => p.etat === 'exclue' && ((p.type === 'site' && (host === p.cible || host.endsWith(`.${p.cible}`))) || (p.type === 'page' && p.cible === canonicalUrl(url)))); },
  };
}
