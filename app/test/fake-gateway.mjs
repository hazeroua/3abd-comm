// Faux Gateway OpenClaw pour les tests : reproduit /v1/models, /v1/responses (SSE) et /tools/invoke.
// Scénario selon le lien d'offre : « compte » → action requise d'abord ; « incertain » → pas de confirmation.
import http from 'node:http';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNgYGD4z8DAwMDAwMAAAAQAAf9n2m8AAAAASUVORK5CYII=';

export function startFakeGateway({ port = 0, token = 'test-token', delayMs = 30 } = {}) {
  const stats = { submits: 0, turns: 0, aborted: 0, actions: [], inputs: [] };
  const sessions = new Map(); // user -> { url }
  let n = 0;
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/') { res.writeHead(200); return res.end('ok'); } // sonde du bureau
    if (token && req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401); return res.end(); }
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    if (req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"data":[{"id":"openclaw"}]}'); }
    if (req.url === '/tools/invoke' && body.args?.action !== 'screenshot') {
      stats.actions.push(body.args);
      res.writeHead(200, { 'content-type': 'application/json' });
      if (body.args?.action === 'snapshot') return res.end(JSON.stringify({ ok: true, result: { content: [{ type: 'text', text: '- textbox "Mot de passe" [active] [ref=e9]:' }] } }));
      return res.end(JSON.stringify({ ok: true, result: { content: [{ type: 'text', text: '{"ok":true}' }] } }));
    }
    if (req.url === '/tools/invoke') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, result: { content: [{ type: 'image', data: PNG, mimeType: 'image/png' }], details: { url: 'https://portail.test/form' } } }));
    }
    if (req.url !== '/v1/responses') { res.writeHead(404); return res.end(); }
    stats.turns++;
    stats.inputs.push(JSON.stringify(body.input));
    const id = `resp_${++n}`;
    let url = typeof body.input === 'string' ? (body.input.match(/Offre : (\S+)/) || [])[1] || '' : '';
    if (url) sessions.set(body.user, { url }); else url = sessions.get(body.user)?.url || '';
    let aborted = false;
    res.on('close', () => { if (!res.writableEnded) { aborted = true; stats.aborted++; } });
    const output = Array.isArray(body.input) ? body.input.find(i => i.type === 'function_call_output')?.output || '' : '';
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const emit = async ev => { if (aborted) throw new Error('aborted'); res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`); await new Promise(r => setTimeout(r, delayMs)); };
    const text = async t => emit({ type: 'response.output_text.delta', delta: t });
    const call = async (name, args) => emit({ type: 'response.output_item.done', item: { type: 'function_call', name, call_id: `call_${n}`, arguments: JSON.stringify(args) } });
    await emit({ type: 'response.created', response: { id, status: 'in_progress' } });
    const report = { offre: { intitule: 'Assistant marketing', entreprise: 'Nova Conseil', lieu: 'Paris' }, champs: [{ libelle: 'Nom', valeur: 'Camille Durand' }, { libelle: 'E-mail', valeur: 'camille.test@example.com' }], questions_sans_reponse: [], bouton_envoi: 'Envoyer ma candidature', resume: 'Formulaire rempli, arrêt avant envoi.' };
    try {
    // Étape CV : l'offre est lue d'abord, le CV est déposé ensuite.
    if (typeof body.input === 'string' && /Nouvelle candidature 3abd/.test(body.input)) {
      await text("→ J'ouvre l'offre\n→ Je lis l'offre\n");
      await call('offre_lue', { intitule: /anglais/.test(url) ? 'Marketing intern (English)' : 'Assistant marketing', entreprise: 'Nova Conseil', lieu: 'Paris', langue: /anglais/.test(url) ? 'en' : 'fr', competences_demandees: ['Excel'], resume: 'Stage marketing.' });
      await emit({ type: 'response.completed', response: { id, status: 'completed' } }); res.end('data: [DONE]\n\n'); return;
    }
    if (/CV retenu/.test(output)) {
      stats.cvAccepted = (stats.cvAccepted || 0) + 1;
      await text('→ J’arrive au champ CV\n');
      await call('deposer_cv', { libelle_champ: 'Votre CV' });
      await emit({ type: 'response.completed', response: { id, status: 'completed' } }); res.end('data: [DONE]\n\n'); return;
    }
    const afterCv = /CV déposé|dépôt automatique|Aucun CV ne sera joint/.test(output);
    if (afterCv) stats.afterCv = (stats.afterCv || 0) + 1;
    if (/lent/.test(url) && (afterCv || (typeof body.input === 'string' && !/Reprends/.test(body.input) && !/a pris la main/.test(body.input)))) {
      for (let i = 1; i <= 40; i++) await text(`→ Étape lente ${i}\n`), await new Promise(r => setTimeout(r, 150));
      await call('dossier_pret', report);
    } else if (/AUTORISATION D'ENVOI/.test(output)) {
      stats.submits++;
      await text('→ Je clique une seule fois sur « Envoyer ma candidature »\n');
      await call('envoi_effectue', /incertain/.test(url) ? { statut: 'incertain', confirmation: '' } : { statut: 'confirme', confirmation: 'Merci, votre candidature a bien été reçue.', reference: 'NC-2027-001' });
    } else if (/a pris la main/.test(output) || /a pris la main/.test(String(body.input))) {
      await text('→ J’observe la page après ta prise de main\n');
      await call('dossier_pret', report);
    } else if (/La page du navigateur a changé/.test(output) || /La page du navigateur a changé/.test(String(body.input))) {
      await text('→ La page a changé : je reprends\n');
      await call('dossier_pret', report);
    } else if (/Réponses de l'étudiant/.test(output) || /Réponse de l'étudiant/.test(output)) {
      await text('→ Je reprends avec ta réponse\n→ Je termine le formulaire\n');
      await call('dossier_pret', report);
    } else {
      await text("→ Je remplis le formulaire\n");
      await text('→ Je remplis le champ Nom\n');
      if (/main/.test(url) && !/Reprends/.test(String(body.input))) await call('action_requise', { type: 'prise_de_main', message: 'Connecte-toi au portail avec ton mot de passe.' });
      else if (/questions/.test(url)) await call('action_requise', { type: 'questions', message: 'Trois champs obligatoires ne sont pas dans ton profil.', questions: [
        { cle: 'annees_experience_apres_bac5', libelle: 'Années d’expérience après Bac+5', type: 'nombre' },
        { cle: 'consentement_traitement_donnees', libelle: 'J’accepte le traitement de mes données par le recruteur', type: 'oui_non' },
        { cle: 'disponibilite', libelle: 'Disponibilité', type: 'choix', options: ['Immédiate', 'Sous 1 mois', 'Sous 3 mois'] },
        { cle: 'pourquoi_nous', libelle: 'Pourquoi notre entreprise ?', type: 'texte_long', reutilisable: false, obligatoire: false } ] });
      else if (/compte/.test(url)) await call('action_requise', { type: 'question', message: 'Le portail demande une date de disponibilité absente du profil.', question: 'Quelle date de disponibilité indiquer ?' });
      else await call('dossier_pret', report);
    }
    await emit({ type: 'response.completed', response: { id, status: 'completed' } });
    res.end('data: [DONE]\n\n');
    } catch { /* client parti : l'agent est interrompu */ }
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}`, token, stats })));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const g = await startFakeGateway({ port: Number(process.env.PORT || 18990), delayMs: Number(process.env.DELAY || 400) });
  console.log('faux gateway', g.url);
}
