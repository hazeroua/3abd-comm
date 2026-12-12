// Client minimal de l'API publique Railway (GraphQL), pour créer et piloter les machines des étudiants.
// Le jeton (RAILWAY_API_TOKEN, ou RAILWAY_PROJECT_TOKEN) n'est jamais journalisé ni renvoyé au navigateur.
export function createRailway({ token, projectToken, projectId, environmentId, endpoint = 'https://backboard.railway.com/graphql/v2', fetchImpl = fetch }) {
  const enabled = Boolean((token || projectToken) && projectId && environmentId);
  async function gql(query, variables = {}) {
    if (!enabled) throw new Error('API Railway non configurée (RAILWAY_API_TOKEN manquant).');
    const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : { 'project-access-token': projectToken }) };
    const response = await fetchImpl(endpoint, { method: 'POST', headers, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30000) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.errors?.length) throw new Error(`API Railway : ${body.errors?.map(e => e.message).join(' ; ') || `HTTP ${response.status}`}`);
    return body.data;
  }
  const env = { environmentId };
  return {
    enabled, projectId, environmentId,
    async createService({ name, source, branch, variables }) {
      const data = await gql('mutation($input: ServiceCreateInput!) { serviceCreate(input: $input) { id name } }',
        { input: { projectId, environmentId, name, source, branch, variables } });
      return data.serviceCreate;
    },
    updateInstance: (serviceId, input) => gql('mutation($serviceId: String!, $environmentId: String, $input: ServiceInstanceUpdateInput!) { serviceInstanceUpdate(serviceId: $serviceId, environmentId: $environmentId, input: $input) }', { serviceId, ...env, input }),
    setLimits: (serviceId, { memoryGB, vCPUs }) => gql('mutation($input: ServiceInstanceLimitsUpdateInput!) { serviceInstanceLimitsUpdate(input: $input) }', { input: { serviceId, ...env, memoryGB, vCPUs } }),
    upsertVariables: (serviceId, variables, skipDeploys = true) => gql('mutation($input: VariableCollectionUpsertInput!) { variableCollectionUpsert(input: $input) }', { input: { projectId, ...env, serviceId, variables, skipDeploys } }),
    async createVolume(serviceId, mountPath) {
      const data = await gql('mutation($input: VolumeCreateInput!) { volumeCreate(input: $input) { id } }', { input: { projectId, ...env, serviceId, mountPath } });
      return data.volumeCreate.id;
    },
    deploy: serviceId => gql('mutation($serviceId: String!, $environmentId: String!) { serviceInstanceDeployV2(serviceId: $serviceId, environmentId: $environmentId) }', { serviceId, ...env }),
    redeploy: serviceId => gql('mutation($serviceId: String!, $environmentId: String!) { serviceInstanceRedeploy(serviceId: $serviceId, environmentId: $environmentId) }', { serviceId, ...env }),
    async latestDeployment(serviceId) {
      const data = await gql('query($serviceId: String!, $environmentId: String!) { serviceInstance(serviceId: $serviceId, environmentId: $environmentId) { latestDeployment { id status } } }', { serviceId, ...env });
      return data.serviceInstance?.latestDeployment || null;
    },
    stopDeployment: id => gql('mutation($id: String!) { deploymentStop(id: $id) }', { id }),
    deleteService: id => gql('mutation($id: String!, $environmentId: String) { serviceDelete(id: $id, environmentId: $environmentId) }', { id, ...env }),
    deleteVolume: volumeId => gql('mutation($volumeId: String!) { volumeDelete(volumeId: $volumeId) }', { volumeId }),
  };
}
