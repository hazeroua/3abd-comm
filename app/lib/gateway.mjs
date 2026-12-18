// Client du Gateway OpenClaw : tours d'agent via /v1/responses (SSE) et captures via /tools/invoke.
// Le jeton vient de l'environnement (référence de variable Railway) et n'est jamais journalisé.

export function createGateway({ url, token, profile = 'openclaw', fetchImpl = fetch, onUsage = null, modelForPricing = null }) {
  const base = String(url || '').replace(/\/$/, '');
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  async function health() {
    if (!base || !token) return { ok: false, reason: 'Gateway non configuré (OPENCLAW_GATEWAY_URL ou jeton manquant).' };
    try {
      const response = await fetchImpl(`${base}/v1/models`, { headers, signal: AbortSignal.timeout(8000) });
      if (response.status === 401) return { ok: false, reason: 'Jeton refusé par le Gateway.' };
      if (response.status === 404) return { ok: false, reason: "L'API /v1/responses n'est pas activée sur le Gateway." };
      return response.ok ? { ok: true } : { ok: false, reason: `Gateway : HTTP ${response.status}` };
    } catch (error) {
      return { ok: false, reason: `Gateway injoignable (${error.name === 'TimeoutError' ? 'délai dépassé' : error.message}).` };
    }
  }

  // Lance un tour d'agent. onText reçoit le texte au fil de l'eau.
  // Retourne { responseId, text, calls: [{ name, callId, args }] }.
  async function runTurn({ user, instructions, input, previousResponseId, tools, onText, signal, model, effort }) {
    const body = { model: 'openclaw', stream: true, user, instructions, tools, input };
    // OpenClaw ignore le champ Responses `reasoning` ; la directive en tête du message est prise en charge.
    if (effort && effort !== 'auto' && typeof body.input === 'string') body.input = `/think:${effort}\n${body.input}`;
    if (previousResponseId) body.previous_response_id = previousResponseId;
    const requestHeaders = model ? { ...headers, 'x-openclaw-model': model } : headers;
    const response = await fetchImpl(`${base}/v1/responses`, { method: 'POST', headers: requestHeaders, body: JSON.stringify(body), signal });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      if ([429, 500, 502, 503, 504].includes(response.status)) {
        const error = new Error('Le service IA ne répond pas. La page et le dossier restent disponibles.');
        error.code = 'MODEL_PROVIDER';
        error.httpStatus = response.status;
        throw error;
      }
      throw new Error(`Gateway HTTP ${response.status} ${detail.slice(0, 300)}`);
    }
    const result = { responseId: null, text: '', calls: [], usage: null };
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const dataLine = block.split('\n').find(line => line.startsWith('data: '));
        if (!dataLine) continue;
        const data = dataLine.slice(6);
        if (data === '[DONE]') continue;
        let event;
        try { event = JSON.parse(data); } catch { continue; }
        if (event.response?.id) result.responseId = event.response.id;
        if (event.type === 'response.completed' && event.response?.usage) result.usage = event.response.usage;
        if (event.type === 'response.output_text.delta' && event.delta) {
          result.text += event.delta;
          onText?.(event.delta);
        }
        if (event.type === 'response.output_item.done' && event.item?.type === 'function_call') {
          let args = {};
          try { args = JSON.parse(event.item.arguments || '{}'); } catch { args = { brut: event.item.arguments }; }
          result.calls.push({ name: event.item.name, callId: event.item.call_id, args });
        }
        if (event.type === 'response.failed' || event.type === 'error') {
          const failure = event.response?.error || event.error || event;
          if (['api_error', 'server_error', 'rate_limit_error'].includes(failure.code)) {
            const error = new Error('Le service IA a rencontré une erreur. La page et le dossier restent disponibles.');
            error.code = 'MODEL_PROVIDER';
            error.providerCode = failure.code;
            throw error;
          }
          throw new Error(`Agent en échec : ${JSON.stringify(failure).slice(0, 300)}`);
        }
      }
    }
    onUsage?.({ id: result.responseId, model: result.usage?.model || model || modelForPricing || 'inconnu', usage: result.usage, source: 'openclaw' });
    return result;
  }

  let lastScreenshotError = null;
  let screenshotsDisabled = false;
  // Capture du navigateur de l'agent (PNG en base64), ou null (raison dans screenshotError()).
  async function screenshot() {
    if (screenshotsDisabled) return null;
    try {
      const response = await fetchImpl(`${base}/tools/invoke`, {
        method: 'POST', headers, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ tool: 'browser', args: { action: 'screenshot', profile } }),
      });
      if (!response.ok) {
        lastScreenshotError = `HTTP ${response.status} ${(await response.text().catch(() => '')).slice(0, 300)}`;
        return null;
      }
      const json = await response.json();
      const image = json?.result?.content?.find(part => part.type === 'image' && part.data);
      if (!image) {
        const text = (json?.result?.content || []).filter(p => p.type === 'text').map(p => p.text).join(' ');
        if (/\[analyzed by /.test(text)) {
          // Coupe-circuit : OpenClaw a fait décrire la capture par un modèle (coût à chaque capture).
          screenshotsDisabled = true;
          console.log('[3abd] ALERTE : les captures sont analysées par un modèle côté OpenClaw. Captures désactivées. Régler tools.media.image.enabled = false.');
          lastScreenshotError = 'captures désactivées : OpenClaw les fait analyser par un modèle (tools.media.image.enabled doit valoir false).';
          return null;
        }
        lastScreenshotError = `pas d'image : ok=${json?.ok} ${JSON.stringify(json?.error || '')} ${text}`.replace(/\s+/g, ' ').slice(0, 400);
        return null;
      }
      lastScreenshotError = null;
      return { data: image.data, mimeType: image.mimeType || 'image/png', url: json.result?.details?.url || null };
    } catch (error) {
      lastScreenshotError = `${error.name}: ${error.message}`;
      return null;
    }
  }

  // Action humaine dans le navigateur de l'agent (prise de main). Ne passe par aucun modèle.
  async function browser(args, timeoutMs = 20000) {
    const response = await fetchImpl(`${base}/tools/invoke`, {
      method: 'POST', headers, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ tool: 'browser', args: { profile, ...args } }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.ok === false) throw new Error(json?.error?.message || `HTTP ${response.status}`);
    return json.result || {};
  }
  const act = request => browser({ action: 'act', request });
  async function activeRef() {
    const result = await browser({ action: 'snapshot' });
    const text = (result.content || []).filter(p => p.type === 'text').map(p => p.text).join('\n');
    const line = text.split('\n').find(l => l.includes('[active]') && /\[ref=[\w-]+\]/.test(l));
    return line ? line.match(/\[ref=([\w-]+)\]/)[1] : null;
  }

  return {
    health, runTurn, screenshot, screenshotError: () => lastScreenshotError,
    resize: (width, height) => act({ kind: 'resize', width, height }),
    clickAt: (x, y) => act({ kind: 'clickCoords', x: Math.round(x), y: Math.round(y) }),
    press: key => act({ kind: 'press', key }),
    // Remplace le contenu du champ sélectionné (gère les accents) ; sinon frappe touche par touche.
    async typeText(text) {
      const ref = await activeRef();
      if (ref) return act({ kind: 'type', ref, text });
      for (const char of text) await act({ kind: 'press', key: char });
      return {};
    },
  };
}
