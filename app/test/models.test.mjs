import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, quote } from '../lib/models.mjs';
import { createLlm } from '../lib/llm.mjs';
import { createGateway } from '../lib/gateway.mjs';

test('le tarif annoncé différencie Opus, Sonnet et la réflexion', () => {
  const sonnet = quote('browser', { model: 'anthropic/claude-sonnet-5-5', effort: 'auto' });
  const opus = quote('browser', { model: 'anthropic/claude-opus-5', effort: 'auto' });
  assert.equal(sonnet, 190);
  assert.ok(opus > sonnet);
  assert.ok(quote('browser', { model: 'anthropic/claude-opus-5', effort: 'high' }) > opus);
  assert.equal(MODELS.filter(m => m.provider === 'Qwen').length, 1);
  assert.throws(() => quote('cv_read', { model: 'deepseek/deepseek-flash', effort: 'auto' }));
});

test('les appels texte suivent le fournisseur et le niveau choisis', async () => {
  const requests = [];
  const llm = createLlm({ apiKey: 'anthropic-test', providerKeys: { deepseek: 'deepseek-test' }, select: () => ({ model: 'deepseek/deepseek-flash', effort: 'low' }),
    fetchImpl: async (url, init) => { requests.push({ url, init }); return { ok: true, json: async () => ({ id: 'one', choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 10, completion_tokens: 4 } }) }; } });
  assert.deepEqual((await llm.json({ name: 'lettre', system: 'Système', content: 'Texte', schema: { type: 'object' } })).result, { ok: true });
  assert.equal(requests[0].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(requests[0].init.headers.authorization, 'Bearer deepseek-test');
  assert.equal(JSON.parse(requests[0].init.body).reasoning_effort, 'low');
  await assert.rejects(() => llm.json({ name: 'fiche_cv', system: 'Système', content: [{ type: 'document' }], schema: {} }), /lecture des PDF/);
});

test('OpenClaw reçoit le modèle choisi dans son en-tête et la réflexion dans le message', async () => {
  let request;
  const gateway = createGateway({ url: 'https://gateway.test', token: 'test', fetchImpl: async (_, init) => {
    request = init;
    return { ok: true, body: (async function* () { yield Buffer.from('data: {"type":"response.completed","response":{"id":"r1","usage":{"input_tokens":1,"output_tokens":1}}}\n\n'); })() };
  } });
  await gateway.runTurn({ user: 'student', instructions: 'Aide', input: 'Observe la page', tools: [], model: 'anthropic/claude-opus-5', effort: 'high' });
  assert.equal(request.headers['x-openclaw-model'], 'anthropic/claude-opus-5');
  assert.match(JSON.parse(request.body).input, /^\/think:high\n/);
  assert.equal(JSON.parse(request.body).model, 'openclaw');
});
