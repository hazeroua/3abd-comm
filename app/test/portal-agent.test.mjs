import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSealer } from '../lib/auth.mjs';
import { createStore } from '../lib/store.mjs';
import { createPortalAccounts } from '../lib/portal-accounts.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

test('l’agent crée un accès portail, remplit le secret hors modèle, lit la confirmation puis postule', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-portal-agent-'));
  const store = createStore(dir);
  const vault = createPortalAccounts({ dir, sealer: createSealer('clé du test') });
  const pageUrl = 'https://auth.example.co.uk/signup';
  const inputs = [];
  const filled = [];
  let pageChanged = false;
  let submitCount = 0;
  let n = 0;
  const call = (name, args) => ({ text: '', responseId: `r${++n}`, calls: [{ name, callId: `c${n}`, args }] });
  const gateway = {
    screenshot: async () => null,
    runTurn: async ({ input }) => {
      inputs.push(JSON.stringify(input));
      const output = Array.isArray(input) ? input.find(x => x.type === 'function_call_output')?.output || '' : '';
      if (typeof input === 'string' && input.includes('Nouvelle candidature')) return call('offre_lue', { intitule: 'Stage', entreprise: 'Exemple', langue: 'fr', competences_demandees: [], resume: 'Stage.' });
      if (output.includes('Aucun CV ne sera joint')) return call('compte_portail', { page_url: pageUrl });
      if (output.includes('"status":"prepared"')) return call('mot_de_passe_portail', { page_url: pageUrl, index: 0 });
      if (output.includes('"filled":true')) return call('verifier_email_portail', { page_url: pageUrl });
      if (output.includes('"found":true')) return call('dossier_pret', { offre: { intitule: 'Stage', entreprise: 'Exemple' }, champs: [], bouton_envoi: 'Postuler', resume: 'Prêt.' });
      if (output.includes("AUTORISATION D'ENVOI")) { submitCount++; return call('envoi_effectue', { statut: 'confirme', confirmation: 'Candidature reçue.' }); }
      throw new Error(`Étape inattendue : ${output.slice(0, 100)}`);
    },
  };
  const mailbox = { status: () => ({ connected: true, email: 'etudiant@gmail.com' }), findVerification: async () => ({ found: true, link: 'https://www.example.co.uk/confirm' }) };
  const browserFiles = { enabled: true, hasPage: async url => url === pageUrl && !pageChanged, fillPassword: async args => { filled.push(args); pageChanged = true; return { filled: true }; } };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, mailbox, portalAccounts: vault, browserFiles, autoSubmit: true, captureEveryMs: 10000, log: () => {} });
  try {
    const item = orchestrator.create('https://www.example.co.uk/offre').item;
    const deadline = Date.now() + 3000;
    while (item.status !== 'cv' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(item.status, 'cv');
    assert.equal(orchestrator.cvDecision(item.id, { action: 'skip' }).error, undefined);
    while (item.status !== 'confirmed' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(item.status, 'confirmed');
    assert.equal(vault.list().length, 1);
    assert.equal(filled.length, 1);
    assert.equal(filled[0].password, vault.password(vault.list()[0].id));
    assert.ok(item.events.some(e => e.text === 'Mail de confirmation trouvé pour example.co.uk.'), 'le mail reste lisible après le changement d’URL du portail');
    assert.ok(!inputs.join('\n').includes(filled[0].password));
    assert.equal(submitCount, 1);
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
