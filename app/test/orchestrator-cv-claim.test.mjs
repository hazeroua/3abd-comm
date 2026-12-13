import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

test('agent : une fausse déclaration de CV manquant est vérifiée avant de bloquer le dossier', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-cv-claim-'));
  const store = createStore(dir);
  store.addCv({ id: 'cv-1', nom: 'CV étudiant', fiche: {}, ficheValidee: true }, Buffer.from('%PDF-1.4\n'));
  const calls = [];
  const gateway = {
    screenshot: async () => null,
    screenshotError: () => null,
    runTurn: async ({ input }) => {
      calls.push(input);
      const step = calls.length;
      const call = (name, args) => ({ responseId: `r${step}`, text: '', calls: [{ name, callId: `c${step}`, args }] });
      if (step === 1) return call('offre_lue', { intitule: 'Stage', entreprise: 'Entreprise', langue: 'fr', competences_demandees: [], resume: 'Offre.' });
      if (step === 2) return call('deposer_cv', { libelle_champ: 'CV' });
      if (step === 3) return call('action_requise', { type: 'document', message: "Je n'arrive pas à déposer le CV." });
      return call('dossier_pret', { offre: { intitule: 'Stage', entreprise: 'Entreprise' }, champs: [], bouton_envoi: 'Envoyer', resume: 'Prêt.' });
    },
  };
  const browserFiles = { enabled: true, upload: async () => '/data/files/cv.pdf', attach: async () => ({ name: 'cv.pdf', pageUrl: 'https://portail.test/form', verified: true }) };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, browserFiles, captureEveryMs: 10000, log: () => {} });
  try {
    const { item } = orchestrator.create('https://portail.test/offre');
    const deadline = Date.now() + 3000;
    while (item.status !== 'review' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(item.status, 'review');
    assert.equal(item.cv.depose.fichier, 'cv.pdf');
    assert.match(JSON.stringify(calls[3]), /Observe à nouveau la page/);
    assert.ok(item.events.some(event => /Vérification demandée/.test(event.text)));
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
