// Appels directs au modèle pour les tâches de texte (CV) : pas besoin d'agent ni de navigateur.
// Sortie structurée forcée par un outil. Fournisseur Anthropic pour l'instant ; modèle configurable.

export function createLlm({ apiKey, model = 'claude-sonnet-5-5', baseUrl = 'https://api.anthropic.com', fetchImpl = fetch, maxTokens = 4000 }) {
  const enabled = Boolean(apiKey);

  // content : texte ou blocs (dont { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }).
  async function json({ system, content, name, description, schema }) {
    if (!enabled) throw new Error('Modèle non configuré (ANTHROPIC_API_KEY manquant).');
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(120000),
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model, max_tokens: maxTokens, system,
        tools: [{ name, description, input_schema: schema }],
        tool_choice: { type: 'tool', name },
        messages: [{ role: 'user', content: typeof content === 'string' ? [{ type: 'text', text: content }] : content }],
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Modèle : HTTP ${response.status} ${data?.error?.message || ''}`.trim());
    const call = (data.content || []).find(block => block.type === 'tool_use' && block.name === name);
    if (!call) throw new Error('Modèle : réponse sans résultat structuré.');
    return { result: call.input, usage: data.usage || null };
  }

  return { enabled, model, json };
}
