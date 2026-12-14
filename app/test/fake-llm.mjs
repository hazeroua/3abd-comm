// Faux modèle (API Messages) pour les tests de la rubrique CV.
import http from 'node:http';

export function startFakeLlm() {
  const stats = { calls: [] };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw || '{}');
    // Comme le vrai modèle : l'utilisation forcée d'un outil est refusée.
    if (['tool', 'any'].includes(body.tool_choice?.type)) {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'tool_choice: type "tool" and "any" are not supported for this model.' } }));
    }
    if (body.tools?.some(t => t.name === 'message_envoyer')) {
      // Agent conseiller scripté : un tour d'outils, puis une réponse.
      stats.calls.push('agent');
      stats.agentTools = body.tools.map(t => t.name);
      const last = body.messages.at(-1);
      const reply = (content, stop = 'end_turn') => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: `msg_${Date.now()}_${Math.random()}`, model: body.model, stop_reason: stop, usage: { input_tokens: 3000, output_tokens: 80 }, content })); };
      if (Array.isArray(last.content) && last.content.some(b => b.type === 'tool_result')) {
        const results = last.content.map(b => String(b.content)).join(' ');
        stats.agentResults = (stats.agentResults || []).concat(results);
        const offerId = results.match(/"offre":\{"id":"([\w-]{36})"/)?.[1];
        const alreadySent = JSON.stringify(body.messages).includes('"name":"message_envoyer"');
        if (/veille d'offres/.test(JSON.stringify(body.messages[0])) && offerId && !alreadySent) return reply([{ type: 'tool_use', id: 'toolu_v2', name: 'message_envoyer', input: { texte: '1 offre pour toi : Stage marketing · Nova · Lyon.', boutons: [{ label: 'Postuler', postuler_offre: offerId }, { label: 'Pas intéressé', reponse: 'Pas intéressé par Stage marketing chez Nova' }, { label: 'Voir', lien: 'https://jobs.example.com/stage-1' }] } }], 'tool_use');
        return reply([{ type: 'text', text: /veille/i.test(JSON.stringify(body.messages[0])) ? 'veille finie' : 'C’est noté : je cherche surtout à Lyon maintenant.' }]);
      }
      const text = typeof last.content === 'string' ? last.content : JSON.stringify(last.content);
      if (/veille d'offres/.test(text)) return reply([
        { type: 'tool_use', id: 'toolu_v1', name: 'offre_enregistrer', input: { url: 'https://portail.test/offre/veille', titre: 'Stage marketing', entreprise: 'Nova', lieu: 'Lyon', piste: 'portail.test' } }], 'tool_use');
      if (/lance le dossier/.test(text)) return reply([{ type: 'tool_use', id: 'toolu_d1', name: 'dossier_creer', input: { url: 'https://portail.test/offre/par-agent' } }], 'tool_use');
      if (/Lyon/.test(text)) return reply([{ type: 'text', text: 'Je note.' }, { type: 'tool_use', id: 'toolu_p1', name: 'recherche_profil_modifier', input: { ajouter: { lieux: ['Lyon'] }, raison: 'Il préfère Lyon' } }], 'tool_use');
      if (/fichier reçu/.test(text)) return reply([{ type: 'tool_use', id: 'toolu_f1', name: 'fichier_utiliser_comme_photo', input: { fichierId: text.match(/id ([\w-]{36})/)[1] } }], 'tool_use');
      return reply([{ type: 'text', text: 'Bonjour ! Dis-moi ce que tu cherches.' }]);
    }
    if (body.tools?.[0]?.type?.startsWith('web_search')) {
      // Recherche web : résultats bruts comme l'API (le domaine exclu est filtré côté API, on le renvoie quand même pour tester le filtre local).
      stats.calls.push('web_search');
      const query = String(body.messages?.[0]?.content || '').replace('Requête : ', '');
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: `msg_${Date.now()}`, model: body.model, stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 5, server_tool_use: { web_search_requests: 1 } },
        content: [{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query } },
          { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [
            { type: 'web_search_result', url: 'https://www.welcometothejungle.com/fr/companies/nova/jobs/stage-marketing?utm_source=x', title: 'Stage marketing – Nova', encrypted_content: 'x', page_age: '2 days ago' },
            { type: 'web_search_result', url: 'https://jobs.exclu.fr/offre/1', title: 'Offre sur site exclu', encrypted_content: 'x' }] },
          { type: 'text', text: 'ok' }] }));
    }
    const props = body.output_config?.format?.schema?.properties || {};
    const tool = props.criteres_bloquants ? 'profil_recherche' : props.faits ? 'fiche_cv' : props.cv_id ? 'verdict_cv' : props.non_inclus ? (/collé/.test(body.system || '') ? 'cv_colle' : 'cv_adapte') : props.texte ? 'lettre' : props.consignes ? 'retour' : null;
    const text = JSON.stringify(body.messages);
    stats.calls.push(tool);
    let input;
    if (tool === 'profil_recherche') input = { qui_je_suis: 'Étudiante en école de commerce, orientée marketing.', duree: '6 mois', debut: '', teletravail: '', remuneration_min: '', niveau: 'Bac+4', postes: ['Assistant marketing'], secteurs: ['Conseil'], contrats: ['Stage'], lieux: /Lyon/.test(text) ? ['Lyon'] : ['Paris'], criteres_bloquants: ['Pas de CDI'], signaux_positifs: ['Petite équipe'], entreprises_ciblees: [], entreprises_exclues: [], competences_cles: ['Excel', 'Canva'], langues: ['Français', 'Anglais'], notes: [], questions: ['À partir de quand es-tu disponible ?'] };
    else if (tool === 'fiche_cv') input = { titre: 'CV marketing', resume: 'Étudiante en école de commerce, orientée marketing.', postes_vises: ['stage marketing'], points_forts: ['analyse'], competences: ['Excel', 'Canva'], langue: 'fr', niveau: 'Bac+4', longueur_pages: 1, faits: ['Programme Grande École (2025-2028)', 'Projet campagne de communication (2026)', 'Excel et Canva'], identite: { prenom_nom: 'Camille Durand', email: 'camille.test@example.com', telephone: '0600000000', ville: 'Paris' } };
    else if (tool === 'verdict_cv') {
      const ids = [...text.matchAll(/\\"cv_id\\": ?\\"([\w-]+)\\"/g)].map(m => m[1]);
      const english = /\\"langue\\": ?\\"en\\"/.test(text.split('Fiches des CV')[0]);
      const hasEnglishCv = /CV anglais/.test(text);
      input = english && !hasEnglishCv
        ? { cv_id: ids[0], statut: 'a_revoir', score: 42, raisons: ["L'offre est en anglais, ton CV est en français."], manquants: ['CV en anglais'] }
        : { cv_id: ids[ids.length - 1], statut: 'bon', score: 86, raisons: ['Orientation marketing cohérente.'], manquants: [] };
    } else if (tool === 'cv_adapte') input = { nom: 'Camille Durand', titre: 'Marketing intern', contact: { email: 'camille.test@example.com', telephone: '0600000000', ville: 'Paris' }, profil: 'Business school student focused on marketing.', formations: [{ intitule: 'Programme Grande École', etablissement: 'École de commerce', dates: '2025-2028', details: [], sources: [1] }], experiences: [{ poste: 'Communication campaign project', organisation: 'School', dates: '2026', puces: ['Analysed a campaign'], sources: [2] }], competences: ['Excel', 'Canva'], langues: ['French', 'English'], non_inclus: ['Salesforce'] };
    else if (tool === 'cv_colle') input = { nom: 'Camille Durand', titre: 'CV collé', contact: { email: '', telephone: '', ville: '' }, profil: 'Profil', formations: [], experiences: [], competences: [], langues: [], non_inclus: [] };
    else if (tool === 'lettre') input = { texte: 'Madame, je souhaite rejoindre votre équipe marketing.' };
    else if (tool === 'retour') input = { consignes: 'Ton direct et concret.', analyse: 'Le retour confirme une préférence pour des phrases courtes.', raison: 'Phrases plus courtes' };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(input) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}`, stats })));
}
