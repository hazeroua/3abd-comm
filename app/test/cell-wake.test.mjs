import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createCells } from '../lib/cells.mjs';

test('réveille un agent arrêté malgré un déploiement Railway SUCCESS', async () => {
  const server = http.createServer((_req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const host = `127.0.0.1:${server.address().port}`;
    const user = { id: 'student-1' };
    const cell = { status: 'stopped', name: 'cell-student', createdAt: new Date().toISOString(), agentHost: 'agent.test', browserHost: 'browser.test',
      agentServiceId: 'agent', browserServiceId: 'browser', gatewayToken: 'token', filesToken: 'token' };
    const redeployed = [];
    const updatedVariables = [];
    const db = { getCell: async () => cell, saveCell: async (_id, next) => Object.assign(cell, next) };
    const railway = {
      enabled: true,
      latestDeployment: async id => ({ id: `deploy-${id}`, status: 'SUCCESS' }),
      redeploy: async id => { redeployed.push(id); },
      upsertVariables: async (...args) => { updatedVariables.push(args); },
    };
    const cells = createCells({ db, railway, sealer: { open: x => x },
      env: { CELL_DEV_HOSTS: `files=${host}`, CELL_POLL_MS: '10' },
      makeGateway: () => ({ health: async () => ({ ok: redeployed.includes('agent') }) }),
      makeBrowserFiles: () => ({}), log: () => {} });
    await cells.wake(user.id);
    assert.deepEqual(redeployed, ['agent'], 'le navigateur déjà actif garde sa session');
    assert.deepEqual(updatedVariables, [['browser', { RAILWAY_DEPLOYMENT_DRAINING_SECONDS: '30' }, true]]);
    assert.equal(cell.browserGraceSynced, true);
    assert.equal(cell.status, 'ready');
    assert.equal(cells.isAwake(user.id), true);
  } finally { server.close(); }
});

test('configure la fermeture propre du navigateur avant de stopper une ancienne machine', async () => {
  const cell = { status: 'ready', name: 'cell-student', browserServiceId: 'browser', agentServiceId: 'agent' };
  const actions = [];
  const db = { getCell: async () => cell, saveCell: async (_id, next) => Object.assign(cell, next) };
  const railway = {
    enabled: true,
    upsertVariables: async (...args) => { actions.push(['variables', ...args]); },
    latestDeployment: async id => ({ id: `deploy-${id}`, status: 'SUCCESS' }),
    stopDeployment: async id => { actions.push(['stop', id]); },
  };
  const cells = createCells({ db, railway, sealer: { open: x => x }, env: {},
    makeGateway: () => ({}), makeBrowserFiles: () => ({}), log: () => {} });
  await cells.stop('student-1');
  assert.deepEqual(actions, [
    ['variables', 'browser', { RAILWAY_DEPLOYMENT_DRAINING_SECONDS: '30' }, true],
    ['stop', 'deploy-agent'],
    ['stop', 'deploy-browser'],
  ]);
  assert.equal(cell.status, 'stopped');
});

test('au redémarrage, une machine active repart avec une activité récente', async () => {
  const server = http.createServer((_req, res) => { res.writeHead(200); res.end('ok'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const host = `127.0.0.1:${server.address().port}`;
    const user = { id: 'student-1' };
    const cell = { userId: user.id, status: 'stopped', name: 'cell-student', createdAt: '2026-01-01T00:00:00Z', lastUsedAt: '2026-01-01T00:00:00Z',
      agentHost: 'agent.test', browserHost: 'browser.test', gatewayToken: 'token', filesToken: 'token' };
    const db = { listCells: async () => [cell], getCell: async () => cell, saveCell: async (_id, next) => Object.assign(cell, next) };
    const cells = createCells({ db, railway: { enabled: true }, sealer: { open: x => x },
      env: { CELL_DEV_HOSTS: `files=${host}` },
      makeGateway: () => ({ health: async () => ({ ok: true }) }),
      makeBrowserFiles: () => ({}), log: () => {} });
    const before = Date.now();
    await cells.recover();
    assert.equal(cell.status, 'ready');
    assert.equal(cells.isAwake(user.id), true);
    assert.ok((await cells.runtime(user)).lastUsed >= before);
  } finally { server.close(); }
});
