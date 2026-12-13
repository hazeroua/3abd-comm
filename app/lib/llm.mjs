// Appels directs au modèle pour les tâches de texte (CV) : pas besoin d'agent ni de navigateur.
// Sortie structurée par « JSON outputs » (output_config.format) : les modèles récents refusent
// l'utilisation forcée d'un outil (tool_choice « tool » ou « any »).
// Claude pour les PDF ; appels texte routés vers le fournisseur choisi par l'étudiant.

import { stageForCall } from './models.mjs';

function matchesSchema(value, schema) {
  if (!schema) return true;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (schema.required || []).every(key => Object.hasOwn(value, key))
    && Object.entries(schema.properties || {}).every(([key, child]) => !Object.hasOwn(value, key) || matchesSchema(value[key], child));
  if (schema.type === 'array') return Array.isArray(value) && value.every(item => matchesSchema(item, schema.items));
  if (schema.type === 'integer') return Number.isInteger(value);
  if (schema.type === 'string') return typeof value === 'string';
  if (schema.type === 'boolean') return typeof value === 'boolean';
  if (schema.type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return true;
}

export function createLlm({ apiKey, model = 'claude-sonnet-5-5', baseUrl = 'https://api.anthropic.com', providerKeys = {}, select = null, fetchImpl = fetch, maxTokens = 4000, onUsage = null }) {
  const keys = { anthropic: apiKey, ...providerKeys };
  const enabled = Object.values(keys).some(Boolean);

  // content : texte ou blocs (dont { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }).
  async function json({ system, content, schema, name }) {
    const choice = select?.(stageForCall(name)) || { model: `anthropic/${model}`, effort: 'auto' };
    const [provider, ...parts] = choice.model.split('/');
    const selectedModel = parts.join('/');
    const key = keys[provider];
    if (!key) throw new Error(`Le modèle ${choice.model} n’est pas configuré.`);
    if (provider !== 'anthropic') {
      if (typeof content !== 'string') throw new Error('La lecture des PDF exige pour le moment un modèle Claude.');
      const endpoints = { openai: 'https://api.openai.com/v1/chat/completions', deepseek: 'https://api.deepseek.com/chat/completions', qwen: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions' };
      if (!endpoints[provider]) throw new Error('Fournisseur non pris en charge.');
      const body = { model: selectedModel, messages: [
        { role: 'system', content: `${system}\nRéponds uniquement en JSON valide correspondant à ce schéma : ${JSON.stringify(schema)}` },
        { role: 'user', content },
      ], max_completion_tokens: maxTokens, response_format: { type: 'json_object' } };
      // DeepSeek et Qwen utilisent max_tokens ; la réflexion est intégrée aux tokens de sortie.
      if (provider !== 'openai') { delete body.max_completion_tokens; body.max_tokens = maxTokens; }
      if (provider === 'deepseek' && choice.effort !== 'auto') body.reasoning_effort = choice.effort;
      if (provider === 'qwen' && choice.effort !== 'auto') { body.enable_thinking = true; body.reasoning_effort = choice.effort; }
      if (provider === 'openai' && choice.effort !== 'auto') body.reasoning_effort = choice.effort;
      const response = await fetchImpl(endpoints[provider], { method: 'POST', signal: AbortSignal.timeout(120000), headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      onUsage?.({ id: data.id, model: choice.model, usage: data.usage || null, source: `${provider}-direct` });
      if (!response.ok) throw new Error(`Modèle : HTTP ${response.status} ${data?.error?.message || ''}`.trim());
      const output = data.choices?.[0]?.message?.content;
      if (!output) throw new Error('Modèle : réponse vide.');
      try {
        const result = JSON.parse(output);
        if (!matchesSchema(result, schema)) throw new Error('schema');
        return { result, usage: data.usage || null };
      }
      catch { throw new Error('Modèle : réponse JSON illisible.'); }
    }
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(120000),
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: selectedModel, max_tokens: maxTokens, system,
        output_config: { ...(choice.effort !== 'auto' ? { effort: choice.effort } : {}), format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: typeof content === 'string' ? [{ type: 'text', text: content }] : content }],
      }),
    });
    const data = await response.json().catch(() => ({}));
    onUsage?.({ id: data.id, model: data.model || selectedModel, usage: data.usage || null, source: 'anthropic-direct' });
    if (!response.ok) throw new Error(`Modèle : HTTP ${response.status} ${data?.error?.message || ''}`.trim());
    if (data.stop_reason === 'refusal') throw new Error('Modèle : demande refusée.');
    if (data.stop_reason === 'max_tokens') throw new Error('Modèle : réponse trop longue, coupée.');
    const text = (data.content || []).filter(block => block.type === 'text').map(block => block.text).join('');
    try {
      return { result: JSON.parse(text), usage: data.usage || null };
    } catch {
      throw new Error('Modèle : réponse JSON illisible.');
    }
  }

  return { enabled, model, json };
}
