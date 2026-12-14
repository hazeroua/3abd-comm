// Registre d'outils commun à l'agent conseiller, au dashboard et à Telegram (jalon 5, ticket J5-01).
// Chaque outil déclare un niveau de droits, un schéma d'entrée et une description pour le modèle.
// Un appel s'exécute toujours dans le contexte du compte connecté : aucun outil ne reçoit d'identifiant de compte.

export const LEVELS = {
  lecture: 'Lecture',
  ecriture: 'Écriture interne',
  externe: 'Action externe',
  decision: 'Décision de l’étudiant',
};
export const ORIGINS = ['dashboard', 'agent', 'telegram', 'systeme'];

export class ToolError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}
const STATUS = { INVALID: 400, FORBIDDEN: 403, AGENT_LOCKED: 403, NOT_FOUND: 404, CONFLICT: 409, MACHINE_NOT_READY: 409, INSUFFICIENT_CREDITS: 402, UNKNOWN_TOOL: 404 };
export const httpStatus = error => STATUS[error.code] || 400;

// Validation JSON Schema minimale (sous-ensemble utilisé par nos outils).
export function validate(schema, value, path = 'entrée') {
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ToolError('INVALID', `${path} : objet attendu.`);
    for (const key of schema.required || []) if (value[key] === undefined || value[key] === null || value[key] === '') throw new ToolError('INVALID', `${path} : « ${key} » manquant.`);
    if (schema.additionalProperties === false) for (const key of Object.keys(value)) if (!schema.properties?.[key]) throw new ToolError('INVALID', `${path} : « ${key} » inconnu.`);
    for (const [key, sub] of Object.entries(schema.properties || {})) if (value[key] !== undefined && value[key] !== null) validate(sub, value[key], `${path}.${key}`);
    return;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) throw new ToolError('INVALID', `${path} : liste attendue.`);
    if (schema.maxItems && value.length > schema.maxItems) throw new ToolError('INVALID', `${path} : ${schema.maxItems} éléments au plus.`);
    value.forEach((item, index) => schema.items && validate(schema.items, item, `${path}[${index}]`));
    return;
  }
  if (schema.type === 'string') {
    if (typeof value !== 'string') throw new ToolError('INVALID', `${path} : texte attendu.`);
    if (schema.maxLength && value.length > schema.maxLength) throw new ToolError('INVALID', `${path} : ${schema.maxLength} caractères au plus.`);
    if (schema.minLength && value.length < schema.minLength) throw new ToolError('INVALID', `${path} : trop court.`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) throw new ToolError('INVALID', `${path} : format invalide.`);
  }
  if (schema.type === 'integer' && !Number.isInteger(value)) throw new ToolError('INVALID', `${path} : nombre entier attendu.`);
  if (schema.type === 'number' && typeof value !== 'number') throw new ToolError('INVALID', `${path} : nombre attendu.`);
  if (schema.type === 'boolean' && typeof value !== 'boolean') throw new ToolError('INVALID', `${path} : vrai ou faux attendu.`);
  if (schema.enum && !schema.enum.includes(value)) throw new ToolError('INVALID', `${path} : valeur non autorisée.`);
}

// Schéma envoyé au modèle : sans nos annotations internes.
const clean = schema => JSON.parse(JSON.stringify(schema, (key, value) => (key === 'sensitive' ? undefined : value)));

// Résumé d'une entrée pour le journal : jamais de contenu lourd ni de secret.
function summarize(input, schema) {
  const out = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (schema.properties?.[key]?.sensitive) out[key] = '•••';
    else if (typeof value === 'string') out[key] = value.length > 120 ? `${value.slice(0, 120)}… (${value.length} caractères)` : value;
    else if (Array.isArray(value)) out[key] = `${value.length} élément(s)`;
    else out[key] = value;
  }
  return out;
}

export function createToolRegistry({ log = () => {} } = {}) {
  const tools = new Map();
  const recent = new Map(); // idempotence : `${compte}:${outil}:${clé}` -> { at, promise }
  const timer = setInterval(() => { const cut = Date.now() - 15 * 60_000; for (const [key, entry] of recent) if (entry.at < cut) recent.delete(key); }, 60_000);
  timer.unref?.();

  function define(tool) {
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(tool.name)) throw new Error(`Nom d'outil invalide : ${tool.name}`);
    if (!LEVELS[tool.level]) throw new Error(`Niveau inconnu pour ${tool.name}`);
    if (tools.has(tool.name)) throw new Error(`Outil déjà défini : ${tool.name}`);
    const input = tool.input || { type: 'object', properties: {}, additionalProperties: false };
    // Une décision de l'étudiant ne peut jamais venir de l'agent, quoi qu'en dise la définition.
    const origins = (tool.origins || ORIGINS).filter(origin => !(tool.level === 'decision' && origin === 'agent'));
    tools.set(tool.name, { ...tool, input, origins });
  }

  // ctx : { user, tenant, origin, callId?, ... dépendances } — fourni par le serveur, jamais par le modèle.
  async function call(name, input = {}, ctx) {
    const tool = tools.get(name);
    if (!tool) throw new ToolError('UNKNOWN_TOOL', `Outil inconnu : ${name}.`);
    if (!ctx?.user || !ctx?.tenant) throw new ToolError('FORBIDDEN', 'Compte requis.');
    const started = Date.now();
    const entry = { at: new Date(started).toISOString(), outil: name, niveau: tool.level, origine: ctx.origin, entree: summarize(input, tool.input) };
    const journal = extra => { try { ctx.tenant.store.logTool?.({ ...entry, ...extra, ms: Date.now() - started }); } catch { /* le journal ne bloque jamais l'action */ } };
    // Contrôles : refusés eux aussi inscrits au journal.
    try {
      if (!ORIGINS.includes(ctx.origin)) throw new ToolError('FORBIDDEN', 'Origine de l’appel inconnue.');
      if (!tool.origins.includes(ctx.origin)) throw new ToolError('FORBIDDEN', tool.level === 'decision' ? 'Cette décision appartient à l’étudiant.' : `L’outil ${name} n’est pas disponible depuis ${ctx.origin}.`);
      validate(tool.input, input ?? {});
      if (ctx.callId && !/^[\w-]{8,100}$/.test(ctx.callId)) throw new ToolError('INVALID', 'Identifiant d’appel invalide.');
    } catch (error) { journal({ ok: false, erreur: error.message, code: error.code || null }); throw error; }
    const key = ctx.callId ? `${ctx.user.id}:${name}:${ctx.callId}` : null;
    if (key && recent.has(key)) return recent.get(key).promise;
    const promise = (async () => {
      try {
        const result = await tool.run(ctx, input ?? {});
        journal({ ok: true });
        return result;
      } catch (error) {
        journal({ ok: false, erreur: String(error.message).slice(0, 300), code: error.code || null });
        if (!(error instanceof ToolError)) log(`[3abd] outil ${name} : ${error.message}`);
        throw error;
      }
    })();
    if (key) { recent.set(key, { at: started, promise }); promise.catch(() => recent.delete(key)); }
    return promise;
  }

  return {
    define, call,
    get: name => tools.get(name) || null,
    list: (origin = null) => [...tools.values()].filter(tool => !origin || tool.origins.includes(origin)),
    // Format « tool use » de Claude pour l'agent conseiller.
    forClaude: () => [...tools.values()].filter(tool => tool.origins.includes('agent')).map(tool => ({ name: tool.name, description: `[${LEVELS[tool.level]}] ${tool.description}`, input_schema: clean(tool.input) })),
    describe: origin => [...tools.values()].filter(tool => !origin || tool.origins.includes(origin)).map(tool => ({ name: tool.name, level: tool.level, description: tool.description, input: tool.input, origins: tool.origins })),
  };
}
