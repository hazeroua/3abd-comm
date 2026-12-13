import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFiles } from '../lib/browser-files.mjs';

function browserWithCdp({ postCheck = 'name', setError = false } = {}) {
  const calls = [];
  class FakeWebSocket {
    constructor() { queueMicrotask(() => this.onopen?.()); }
    send(raw) {
      const { id, method } = JSON.parse(raw);
      calls.push(method);
      const answer = method === 'Runtime.evaluate' ? { result: { result: { objectId: 'input-1' } } }
        : method === 'DOM.setFileInputFiles' && setError ? { error: { message: 'File not found' } }
          : method === 'Runtime.callFunctionOn' && postCheck === 'gone' ? { error: { message: 'Cannot find object with given id' } }
            : method === 'Runtime.callFunctionOn' ? { result: { result: { value: postCheck === 'name' ? 'cv.pdf' : null } } } : { result: {} };
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, ...answer }) }));
    }
    close() {}
  }
  const fetchImpl = async () => ({ json: async () => [{ type: 'page', url: 'https://portail.test/form', webSocketDebuggerUrl: 'ws://cdp.test/page' }] });
  return { files: createBrowserFiles({ filesUrl: 'http://files.test', token: 'test', cdpUrl: 'http://cdp.test', fetchImpl, WebSocketImpl: FakeWebSocket }), calls };
}

test('CV : le champ confirme le fichier sélectionné', async () => {
  const { files, calls } = browserWithCdp();
  assert.deepEqual(await files.attach({ path: '/data/files/cv.pdf', pageUrl: 'https://portail.test/form', hint: 'CV' }),
    { name: 'cv.pdf', pageUrl: 'https://portail.test/form', verified: true });
  assert.deepEqual(calls, ['Runtime.evaluate', 'DOM.setFileInputFiles', 'Runtime.callFunctionOn']);
});

test('CV : un champ remplacé après sélection ne devient pas un faux échec', async () => {
  const { files, calls } = browserWithCdp({ postCheck: 'gone' });
  assert.deepEqual(await files.attach({ path: '/data/files/cv.pdf', pageUrl: 'https://portail.test/form' }),
    { name: 'cv.pdf', pageUrl: 'https://portail.test/form', verified: false });
  assert.ok(calls.includes('DOM.setFileInputFiles'));
});

test('CV : une réponse CDP en erreur demande une vérification du portail', async () => {
  const { files } = browserWithCdp({ setError: true });
  await assert.rejects(files.attach({ path: '/data/files/cv.pdf', pageUrl: 'https://portail.test/form' }), error =>
    error.code === 'FILE_SELECTION_UNCERTAIN' && /File not found/.test(error.message));
});
