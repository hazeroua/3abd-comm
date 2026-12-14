import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

// Barème de référence du pilote ; les prix choisis par modèle sont calculés dans models.mjs.
// Les achats restent désactivés tant que le registre transactionnel de production n'est pas disponible.
export const CREDIT_PRICE = Object.freeze({ cvFiche: 10, cvTexte: 20, cvAdapte: 20, lettre: 30, lettreRevisionExtra: 10, retourGlobalExtra: 5, navigation: 190, rechercheWeb: 3, agentTour: 8, agentVeille: 25 });
export const CREDIT_PACKS = Object.freeze([
  { id: 'decouverte', credits: 500, cents: 590, label: 'Découverte' },
  { id: 'recherche', credits: 1200, cents: 1290, label: 'Recherche' },
  { id: 'intensif', credits: 2500, cents: 2490, label: 'Intensif' },
]);

const now = () => new Date().toISOString();
const money = (input, output, rate) => Math.round(input * rate.input + output * rate.output); // micro-USD, taux par MTok
const RATES = [
  [/claude-sonnet-5-5/i, { input: 2, output: 10 }],
  [/claude-opus-5(?:$|[^.\d])/i, { input: 5, output: 25 }],
  [/claude-haiku-4-5/i, { input: 1, output: 5 }],
  [/gpt-5\.4-mini/i, { input: 0.75, output: 4.5 }],
  [/gpt-5\.2/i, { input: 1.75, output: 14 }],
  [/deepseek-flash/i, { input: 0.3, output: 1.2 }], // pointe : calcul conservateur
  [/deepseek-v4-pro/i, { input: 1.32, output: 3.96 }],
  [/qwen3\.5-plus/i, { input: 0.6, output: 3.2 }], // estimation conservatrice, tarif régional à confirmer
];

export function createCredits(store, { welcomeCredits = 250 } = {}) {
  const state = store.credit();
  const context = new AsyncLocalStorage();
  // Après un redémarrage, aucun appel direct au modèle n'est encore actif.
  // Les réservations de navigation liées à un dossier en attente restent en place.
  let reconciled = false;
  for (const r of state.reservations) {
    if (r.status !== 'pending') continue;
    const linked = store.all().some(item => item.creditNavigationKey === r.key || item.creditExtras?.includes(r.key));
    if (!linked || !['navigation', 'navigation-extra'].includes(r.kind)) { r.status = 'released'; r.settledAt = now(); reconciled = true; }
  }
  if (reconciled) store.save();
  function entry(key, units, label, kind, extra = {}) {
    const existing = state.entries.find(e => e.key === key);
    if (existing) return existing;
    const item = { id: randomUUID(), key, units, label, kind, at: now(), ...extra };
    state.entries.push(item); store.save(); return item;
  }
  if (welcomeCredits > 0) entry('welcome:v1', welcomeCredits, 'Crédits de bienvenue', 'bonus');
  const balance = () => state.entries.reduce((sum, e) => sum + e.units, 0);
  const reserved = () => state.reservations.filter(r => r.status === 'pending').reduce((sum, r) => sum + r.units, 0);
  const available = () => balance() - reserved();

  function reserve(key, units, label, kind) {
    if (!key || !Number.isSafeInteger(units) || units < 0) throw new Error('Réservation de crédits invalide.');
    const existing = state.reservations.find(r => r.key === key);
    if (existing?.status === 'pending' || existing?.status === 'captured') return existing;
    if (available() < units) {
      const error = new Error(`Il te manque ${units - available()} crédits pour « ${label} ». Ton travail actuel reste enregistré.`);
      error.code = 'INSUFFICIENT_CREDITS'; error.missing = units - available(); throw error;
    }
    if (existing?.status === 'released') { existing.status = 'pending'; existing.at = now(); existing.settledAt = null; store.save(); return existing; }
    const item = { id: randomUUID(), key, units, label, kind, status: 'pending', at: now() };
    state.reservations.push(item); store.save(); return item;
  }
  function capture(key) {
    const r = state.reservations.find(x => x.key === key);
    if (!r) throw new Error('Réservation de crédits introuvable.');
    if (r.status === 'captured') return state.entries.find(e => e.key === `debit:${key}`);
    if (r.status !== 'pending') throw new Error('Réservation déjà libérée.');
    // Changement de statut et débit dans une même écriture atomique du fichier.
    r.status = 'captured'; r.settledAt = now();
    return entry(`debit:${key}`, -r.units, r.label, 'debit', { operationKey: key });
  }
  function release(key) {
    const r = state.reservations.find(x => x.key === key);
    if (!r || r.status !== 'pending') return false;
    r.status = 'released'; r.settledAt = now(); store.save(); return true;
  }
  function grant(key, units, label) {
    if (!Number.isSafeInteger(units) || units <= 0) throw new Error('Montant de crédits invalide.');
    return entry(`grant:${key}`, units, label, 'bonus');
  }
  function usage(operationKey, { id = randomUUID(), model, usage: tokens, source }) {
    const existing = state.usage.find(x => x.id === id);
    if (existing) return existing;
    const input = Number(tokens?.input_tokens ?? tokens?.prompt_tokens);
    const output = Number(tokens?.output_tokens ?? tokens?.completion_tokens);
    const rate = RATES.find(([pattern]) => pattern.test(String(model || '')))?.[1];
    const measured = Number.isFinite(input) && Number.isFinite(output) && input >= 0 && output >= 0 && Boolean(rate);
    // Recherche web de Claude : 10 $ les 1 000 recherches, en plus des tokens.
    const searches = Number(tokens?.server_tool_use?.web_search_requests) || 0;
    const item = { id, operationKey, source, model: String(model || 'inconnu'), inputTokens: measured ? input : null, outputTokens: measured ? output : null, microUsd: measured ? money(input, output, rate) + searches * 10_000 : null, measured, ...(searches ? { webSearches: searches } : {}), at: now() };
    state.usage.push(item); store.save(); return item;
  }
  function operationUsage(key) {
    const rows = state.usage.filter(x => x.operationKey === key);
    return { microUsd: rows.reduce((sum, x) => sum + (x.microUsd || 0), 0), unknownCalls: rows.filter(x => !x.measured).length, calls: rows.length };
  }
  function snapshot() {
    return { balance: balance(), reserved: reserved(), available: available(), prices: CREDIT_PRICE, packs: CREDIT_PACKS, paymentsAvailable: false,
      entries: [...state.entries].reverse().slice(0, 100), reservations: [...state.reservations].filter(r => r.status === 'pending').map(({ key, units, label, at }) => ({ key, units, label, at })) };
  }
  function run(operationKey, work) { return context.run(operationKey, work); }
  function record({ id, model, usage: tokens, source }) {
    const operationKey = context.getStore();
    if (!operationKey) return null;
    return usage(operationKey, { id, model, usage: tokens, source });
  }
  return { reserve, capture, release, grant, usage, operationUsage, snapshot, balance, available, run, record };
}
