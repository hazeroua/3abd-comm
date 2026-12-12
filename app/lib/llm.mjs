// Appels directs au modèle pour les tâches de texte (CV) : pas besoin d'agent ni de navigateur.
// Sortie structurée par « JSON outputs » (output_config.format) : les modèles récents refusent
// l'utilisation forcée d'un outil (tool_choice « tool » ou « any »).
// Fournisseur Anthropic pour l'instant ; modèle configurable.

export function createLlm({ apiKey, model = 'claude-sonnet-5-5', baseUrl = 'https://api.anthropic.com', fetchImpl = fetch, maxTokens = 4000, onUsage = null }) {
  const enabled = Boolean(apiKey);

  // content : texte ou blocs (dont { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }).
  async function json({ system, content, schema }) {
    if (!enabled) throw new Error('Modèle non configuré (ANTHROPIC_API_KEY manquant).');
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(120000),
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model, max_tokens: maxTokens, system,
        output_config: { format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: typeof content === 'string' ? [{ type: 'text', text: content }] : content }],
      }),
    });
    const data = await response.json().catch(() => ({}));
    onUsage?.({ id: data.id, model: data.model || model, usage: data.usage || null, source: 'anthropic-direct' });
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
