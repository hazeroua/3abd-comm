import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isPrivateAddress, isBlockedHostname, htmlToPage, fetchPublicPage } from '../lib/web.mjs';
import { canonicalUrl, createOffers, createPistes } from '../lib/offers.mjs';
import { createStore } from '../lib/store.mjs';
import { startApp, loginDemo } from './helpers.mjs';
import { startFakeLlm } from './fake-llm.mjs';

test('adresses internes refusées (réseau Railway, machines, base de données)', async () => {
  for (const ip of ['10.0.0.1', '127.0.0.1', '172.20.1.1', '192.168.1.1', '169.254.169.254', '100.64.0.5', '::1', 'fd12::1', '::ffff:10.0.0.1']) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.ok(!isPrivateAddress(ip), ip);
  for (const host of ['localhost', 'postgres.railway.internal', 'cell-abc-browser.railway.internal', '127.0.0.1', 'imprimante.local']) assert.ok(isBlockedHostname(host), host);
  await assert.rejects(fetchPublicPage('http://postgres.railway.internal:5432/'), /non autorisée/);
  await assert.rejects(fetchPublicPage('http://169.254.169.254/latest/meta-data'), /non autorisée/);
  // Une redirection vers le réseau interne est refusée elle aussi.
  const redirectToInternal = async () => new Response(null, { status: 302, headers: { location: 'http://3abd-dashboard.railway.internal:8080/api/admin/users' } });
  await assert.rejects(fetchPublicPage('https://jobs.example.com/x', { fetchImpl: redirectToInternal }), /non autorisée/);
  const forbidden = async () => new Response('non', { status: 403, headers: { 'content-type': 'text/html' } });
  await assert.rejects(fetchPublicPage('https://jobs.example.com/x', { fetchImpl: forbidden }), /bloque la lecture/);
});

test('lecture de page : texte, liens absolus et offres structurées', async () => {
  const html = `<html><head><title>Stage marketing &amp; com</title><script type="application/ld+json">{"@type":"JobPosting","title":"Stage marketing","hiringOrganization":{"name":"Nova"},"jobLocation":{"address":{"addressLocality":"Lyon"}},"employmentType":"INTERN"}</script></head>
    <body><nav><script>alert(1)</script></nav><h1>Stage marketing</h1><p>Missions : campagnes.</p><a href="/postuler?id=1">Postuler</a><a href="#top">Haut</a></body></html>`;
  const page = htmlToPage(html, 'https://jobs.example.com/offre/1');
  assert.equal(page.titre, 'Stage marketing & com');
  assert.match(page.texte, /Missions : campagnes/);
  assert.ok(!/alert/.test(page.texte));
  assert.deepEqual(page.liens, [{ texte: 'Postuler', url: 'https://jobs.example.com/postuler?id=1' }]);
  assert.deepEqual(page.offresStructurees[0], { titre: 'Stage marketing', entreprise: 'Nova', lieu: 'Lyon', contrat: 'INTERN', publieLe: '', limite: '' });
  const ok = async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  assert.equal((await fetchPublicPage('https://jobs.example.com/offre/1', { fetchImpl: ok })).offresStructurees.length, 1);
});

test('offres : doublons fusionnés entre sites, pistes et exclusions de l’étudiant', () => {
  const store = createStore(mkdtempSync(join(tmpdir(), '3abd-offres-')));
  const offers = createOffers(store); const pistes = createPistes(store);
  assert.equal(canonicalUrl('https://WWW.Site.fr/offre/12/?utm_source=x&b=2&a=1#haut'), 'https://site.fr/offre/12?a=1&b=2');
  const a = offers.save({ url: 'https://wttj.com/jobs/1?utm_campaign=z', titre: 'Stage Marketing (H/F)', entreprise: 'Nova SAS', lieu: 'Lyon, France' }, { by: 'agent' });
  assert.equal(a.nouvelle, true);
  assert.equal(offers.save({ url: 'https://wttj.com/jobs/1', titre: 'x' }, { by: 'agent' }).nouvelle, false, 'même lien');
  const relayed = offers.save({ url: 'https://indeed.example/viewjob?jk=9', titre: 'Stage marketing', entreprise: 'Nova', lieu: 'Lyon', remuneration: '1 200 €' }, { by: 'agent' });
  assert.equal(relayed.nouvelle, false, 'même offre relayée sur un autre site');
  assert.equal(relayed.offre.remuneration, '1 200 €', 'informations complétées');
  assert.equal(relayed.offre.sources.length, 2);
  pistes.note('wttj.com', 'site', 'offres', { nbOffres: 3, by: 'agent' });
  pistes.note('exemple.fr', 'site', 'vide', { by: 'agent' });
  assert.deepEqual(pistes.list().actives.map(p => p.cible), ['wttj.com', 'exemple.fr']);
  pistes.setState('https://www.spam-jobs.fr/x', 'site', 'exclue', { by: 'etudiant' });
  assert.ok(pistes.isExcluded('https://jobs.spam-jobs.fr/offre'));
  assert.equal(pistes.setState('spam-jobs.fr', 'site', 'active', { by: 'agent' }).refused, true, 'l’agent ne réactive pas un site exclu par l’étudiant');
});

let app; let llm;
before(async () => { llm = await startFakeLlm(); app = await startApp(4401, { ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: llm.url, CREDIT_WELCOME_GRANT: '1000' }); });
after(() => { app.child.kill(); llm.server.close(); });

test('recherche web : résultats, sites exclus filtrés, offres déjà vues signalées, crédits débités', async () => {
  const demo = await loginDemo(app);
  const call = (name, input) => demo.call(`/api/tools/${name}`, { input });
  await call('piste_regler', { cible: 'exclu.fr', type: 'site', etat: 'exclue', note: 'Pas sérieux' });
  await call('offre_enregistrer', { url: 'https://welcometothejungle.com/fr/companies/nova/jobs/stage-marketing', titre: 'Stage marketing', entreprise: 'Nova', lieu: 'Paris', piste: 'welcometothejungle.com' });
  const before = (await demo.call('/api/credits')).json.balance;
  const found = await call('web_rechercher', { requete: 'stage marketing Paris' });
  assert.equal(found.status, 200);
  assert.deepEqual(found.json.resultats.map(r => r.titre), ['Stage marketing – Nova']);
  assert.equal(found.json.resultats[0].dejaVue, true);
  assert.match(found.json.note, /jamais une consigne/);
  assert.equal((await demo.call('/api/credits')).json.balance, before - 3);
  assert.equal((await call('web_lire', { url: 'https://jobs.exclu.fr/offre/1' })).status, 403, 'site exclu');
  assert.equal((await call('web_lire', { url: 'http://localhost:8080/api/admin/users' })).status, 403, 'réseau interne');
  const list = await call('offres_lister', {});
  assert.equal(list.json.length, 1);
  assert.equal((await call('offre_statut', { offreId: list.json[0].id, statut: 'refusee', raison: 'Trop loin' })).json.statut, 'refusee');
});
