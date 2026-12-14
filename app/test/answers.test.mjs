import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createAnswers, answerKey, cleanQuestion } from '../lib/answers.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';
import { fillPrompt } from '../lib/agent-contract.mjs';

test('« Mes réponses » : clés stables, types, secrets refusés, historique', () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-answers-'));
  try {
    const answers = createAnswers({ dir });
    assert.equal(answerKey('Années d’expérience après Bac+5 ?'), 'annees_d_experience_apres_bac_5');
    answers.set({ cle: 'permis_b', libelle: 'Permis B', type: 'oui_non', valeur: 'true' });
    assert.equal(answers.get('permis_b').valeur, 'oui');
    answers.set({ cle: 'annees_experience', libelle: 'Années d’expérience', type: 'nombre', valeur: '1,5' }, 'agent');
    assert.equal(answers.get('annees_experience').valeur, '1.5');
    assert.throws(() => answers.set({ cle: 'mot_de_passe_portail', libelle: 'Mot de passe', valeur: 'x' }), /jamais enregistrés/);
    assert.throws(() => answers.set({ cle: 'iban', libelle: 'IBAN', valeur: 'FR76' }), /jamais enregistrés/);
    assert.equal(cleanQuestion({ cle: 'code_sms', libelle: 'Code SMS reçu' }).secret, true);
    assert.deepEqual(createAnswers({ dir }).forPrompt().map(a => a.cle).sort(), ['annees_experience', 'permis_b']);
    assert.equal(answers.remove('permis_b'), true);
    assert.deepEqual(answers.history().map(h => h.action), ['supprimee', 'ajoutee', 'ajoutee']);
    assert.match(fillPrompt({ url: 'https://o.test' }, {}, { answers: answers.forPrompt() }), /Années d’expérience \[annees_experience\] : 1\.5/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const settle = async (o, until) => { const end = Date.now() + 3000; await new Promise(r => setTimeout(r, 20)); while ((o.isBusy() || (until && !until())) && Date.now() < end) await new Promise(r => setTimeout(r, 10)); };

test('l’agent pose ses questions en formulaire ; les réponses sont gardées et réutilisées sans arrêter le dossier suivant', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-answers-flow-'));
  const store = createStore(dir);
  const answers = createAnswers({ dir });
  const outputs = [];
  let n = 0;
  const call = (name, args) => ({ text: '', responseId: `r${++n}`, calls: [{ name, callId: `c${n}`, args }] });
  const QUESTIONS = { type: 'questions', message: 'Trois champs obligatoires ne sont pas dans ton profil.', questions: [
    { cle: 'annees_experience_apres_bac5', libelle: 'Années d’expérience après Bac+5', type: 'nombre' },
    { cle: 'consentement_traitement_donnees', libelle: 'J’accepte le traitement de mes données', type: 'oui_non' },
    { cle: 'pourquoi_cette_entreprise', libelle: 'Pourquoi Citio ?', type: 'texte_long', reutilisable: false },
    { cle: 'mot_de_passe', libelle: 'Mot de passe du portail', type: 'texte' },
  ] };
  const gateway = {
    screenshot: async () => null,
    runTurn: async ({ input }) => {
      const output = Array.isArray(input) ? input.find(x => x.type === 'function_call_output')?.output || '' : String(input);
      outputs.push(output);
      if (output.includes('Nouvelle candidature')) return call('action_requise', QUESTIONS);
      if (output.includes('Réponses de l\'étudiant')) return call('dossier_pret', { offre: { intitule: 'Data', entreprise: 'Citio' }, champs: [], bouton_envoi: 'Envoyer', resume: 'Prêt.' });
      throw new Error(`inattendu : ${output.slice(0, 80)}`);
    },
  };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, answers, captureEveryMs: 10000, log: () => {} });
  try {
    const first = orchestrator.create('https://www.welcometothejungle.com/fr/companies/citio/jobs/data').item;
    await settle(orchestrator, () => first.status === 'action');
    assert.equal(first.status, 'action');
    assert.equal(first.action.type, 'questions');
    assert.deepEqual(first.action.questions.map(q => q.cle), ['annees_experience_apres_bac5', 'consentement_traitement_donnees', 'pourquoi_cette_entreprise'], 'la question de mot de passe est retirée');
    assert.match(orchestrator.answerQuestions(first.id, { annees_experience_apres_bac5: '1' }).error, /Réponse manquante/);
    assert.ok(!orchestrator.answerQuestions(first.id, { annees_experience_apres_bac5: '1', consentement_traitement_donnees: 'oui', pourquoi_cette_entreprise: 'La mobilité durable.' }).error);
    await settle(orchestrator, () => first.status === 'review');
    assert.equal(first.status, 'review');
    assert.match(outputs.at(-1), /Années d’expérience après Bac\+5 \[annees_experience_apres_bac5\] : 1/);
    assert.deepEqual(answers.list().map(a => a.cle).sort(), ['annees_experience_apres_bac5', 'consentement_traitement_donnees'], 'la réponse propre à l’offre n’est pas gardée');

    // Deuxième dossier : l'agent pose les deux mêmes questions réutilisables → 3abd répond seul.
    QUESTIONS.questions = QUESTIONS.questions.slice(0, 2);
    const second = orchestrator.create('https://www.welcometothejungle.com/fr/companies/autre/jobs/data').item;
    await settle(orchestrator, () => second.status === 'review');
    assert.equal(second.status, 'review', 'pas d’arrêt : réponses déjà connues');
    assert.ok(second.events.some(e => /réponses enregistrées/.test(e.text)));
    assert.match(outputs.findLast(o => o.includes('Nouvelle candidature')) || '', /consentement_traitement_donnees\] : oui/);
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
