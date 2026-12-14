// Catalogue fermé : les identifiants sont validés côté serveur avant tout appel fournisseur.
export const MODELS = Object.freeze([
  { id: 'anthropic/claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'Claude', factor: 1, pdf: true, recommended: ['cv_read', 'browser'] },
  { id: 'anthropic/claude-opus-5', label: 'Claude Opus 5', provider: 'Claude', factor: 2.8, pdf: true, recommended: ['cv_write', 'letter'] },
  { id: 'openai/gpt-5.4-mini', label: 'GPT 5.4 mini', provider: 'GPT', factor: 0.55, pdf: false, recommended: ['cv_write'] },
  { id: 'openai/gpt-5.2', label: 'GPT 5.2', provider: 'GPT', factor: 1.5, pdf: false, recommended: ['browser'] },
  { id: 'deepseek/deepseek-flash', label: 'DeepSeek Flash', provider: 'DeepSeek', factor: 0.35, pdf: false, recommended: ['letter'] },
  { id: 'deepseek/deepseek-v4-pro', label: 'DeepSeek V4 Pro', provider: 'DeepSeek', factor: 0.7, pdf: false, recommended: [] },
  { id: 'qwen/qwen3.5-plus', label: 'Qwen 3.5 Plus', provider: 'Qwen', factor: 0.55, pdf: false, recommended: [] },
]);
export const STAGES = Object.freeze([
  { id: 'cv_read', label: 'Lire et décrire un CV', base: 10, defaultModel: 'anthropic/claude-sonnet-5-5', recommendedEffort: 'medium' },
  { id: 'cv_write', label: 'Choisir et adapter un CV', base: 20, defaultModel: 'anthropic/claude-sonnet-5-5', recommendedEffort: 'medium' },
  { id: 'letter', label: 'Rédiger une lettre', base: 30, defaultModel: 'anthropic/claude-sonnet-5-5', recommendedEffort: 'medium' },
  { id: 'browser', label: 'Naviguer et remplir l’offre', base: 190, defaultModel: 'anthropic/claude-sonnet-5-5', recommendedEffort: 'high' },
]);
export const EFFORTS = Object.freeze(['auto', 'low', 'medium', 'high']);
const effortFactor = { auto: 1, low: 0.9, medium: 1.1, high: 1.3 };
export const modelById = id => MODELS.find(model => model.id === id);
export const stageById = id => STAGES.find(stage => stage.id === id);
export function quote(stageId, choice) {
  const stage = stageById(stageId), model = modelById(choice?.model);
  if (!stage || !model || !EFFORTS.includes(choice?.effort) || (stageId === 'cv_read' && !model.pdf)) throw new Error('Choix de modèle invalide pour cette étape.');
  return Math.max(1, Math.ceil(stage.base * model.factor * effortFactor[choice.effort]));
}
export function defaultSettings() { return Object.fromEntries(STAGES.map(stage => [stage.id, { model: stage.defaultModel, effort: 'auto' }])); }
export function stageForCall(name) {
  if (['fiche_cv', 'style_cv'].includes(name)) return 'cv_read';
  if (['verdict_cv', 'cv_adapte', 'cv_colle', 'profil_recherche'].includes(name)) return 'cv_write';
  return 'letter';
}
