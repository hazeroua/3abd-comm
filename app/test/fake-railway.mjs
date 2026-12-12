// Faux API Railway (GraphQL) : enregistre les appels et simule l'état des déploiements.
import http from 'node:http';

export function startFakeRailway() {
  const calls = []; const services = new Map(); let n = 0;
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const { query, variables } = JSON.parse(raw);
    const op = query.match(/\{\s*(\w+)\s*\(/)[1];
    calls.push({ op, variables, auth: req.headers.authorization });
    const reply = data => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data })); };
    if (req.headers.authorization !== 'Bearer jeton-railway-test') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ errors: [{ message: 'Not Authorized' }] })); }
    switch (op) {
      case 'serviceCreate': { const id = `svc-${++n}`; services.set(id, { name: variables.input.name, status: 'BUILDING', deployment: `dep-${n}` }); return reply({ serviceCreate: { id, name: variables.input.name } }); }
      case 'volumeCreate': return reply({ volumeCreate: { id: `vol-${++n}` } });
      case 'serviceInstanceDeployV2': case 'serviceInstanceRedeploy': { const s = services.get(variables.serviceId); s.status = 'SUCCESS'; s.deployment = `dep-${++n}`; return reply({ [op]: op === 'serviceInstanceDeployV2' ? s.deployment : true }); }
      case 'serviceInstance': { const s = services.get(variables.serviceId); return reply({ serviceInstance: { latestDeployment: s ? { id: s.deployment, status: s.status } : null } }); }
      case 'deploymentStop': { for (const s of services.values()) if (s.deployment === variables.id) s.status = 'REMOVED'; return reply({ deploymentStop: true }); }
      case 'serviceDelete': services.delete(variables.id); return reply({ serviceDelete: true });
      default: return reply({ [op]: true });
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, calls, services, url: `http://127.0.0.1:${server.address().port}/graphql/v2` })));
}
