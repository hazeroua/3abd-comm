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
    const db = { getCell: async () => cell, saveCell: async (_id, next) => Object.assign(cell, next) };
    const railway = {
      enabled: true,
      latestDeployment: async id => ({ id: `deploy-${id}`, status: 'SUCCESS' }),
      redeploy: async id => { redeployed.push(id); },
    };
    const cells = createCells({ db, railway, sealer: { open: x => x },
      env: { CELL_DEV_HOSTS: `files=${host}`, CELL_POLL_MS: '10' },
      makeGateway: () => ({ health: async () => ({ ok: redeployed.includes('agent') }) }),
      makeBrowserFiles: () => ({}), log: () => {} });
    await cells.wake(user.id);
    assert.deepEqual(redeployed, ['agent'], 'le navigateur déjà actif garde sa session');
    assert.equal(cell.status, 'ready');
    assert.equal(cells.isAwake(user.id), true);
  } finally { server.close(); }
});
