// Catalogue des outils (jalon 5, tickets J5-02 et J5-03) : CV, photo, lettres, profil, dossiers, machine.
// Les routes du dashboard et l'agent conseiller appellent les mêmes outils.
import { ToolError } from './registry.mjs';
import { publicView, cvView } from '../views.mjs';
import { cleanProfile, profileComplete, PROFILE_FIELDS } from '../tenants.mjs';
import { SEARCH_FIELDS, missingEssentials, draftSearchProfile } from '../search-profile.mjs';

const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description, maxLength = 2000, extra = {}) => ({ type: 'string', description, maxLength, ...extra });
const id = description => str(description, 100, { pattern: '^[\\w-]+$' });
const bool = description => ({ type: 'boolean', description });

// Transforme le résultat { error } de l'orchestrateur en erreur d'outil.
function outcome(result) {
  if (result?.error) throw new ToolError('CONFLICT', result.error);
  return publicView(result.item, true);
}
function dossier(ctx, dossierId) {
  const item = ctx.tenant.store.get(dossierId);
  if (!item) throw new ToolError('NOT_FOUND', 'Dossier introuvable.');
  return item;
}
function agentOpen(ctx) {
  if (!ctx.user.agentEnabled) throw new ToolError('AGENT_LOCKED', ctx.deps.AGENT_LOCKED);
}
function credited(error) {
  if (error.code === 'INSUFFICIENT_CREDITS') throw new ToolError('INSUFFICIENT_CREDITS', error.message, { missing: error.missing });
  throw error instanceof ToolError ? error : new ToolError('INVALID', error.message);
}
const stage = (ctx, name) => ctx.tenant.modelSettings.forStage(name);
const price = (ctx, name) => ctx.deps.quote(name, stage(ctx, name));

export function letterFamily(store, letterId) {
  const letters = store.letters();
  const rootOf = letter => { let current = letter; while (current?.parentId) { const parent = letters.find(x => x.id === current.parentId); if (!parent) break; current = parent; } return current; };
  const root = rootOf(letters.find(x => x.id === letterId));
  return root ? letters.filter(x => rootOf(x).id === root.id) : [];
}

export function defineTools(registry) {
  const tool = definition => registry.define(definition);

  // ——— Profil de candidature ———
  tool({ name: 'profil_lire', level: 'lecture', description: 'Lit le profil de candidature de l’étudiant (coordonnées, formation, recherche, langues, compétences, expériences) et indique s’il est complet.',
    run: ctx => ({ profil: ctx.tenant.profile(), complet: profileComplete(ctx.tenant.profile()) }) });
  tool({ name: 'profil_modifier', level: 'ecriture', description: 'Modifie des champs du profil de candidature (ce qui est recopié dans les formulaires). Seuls les champs fournis changent. Agis de toi-même : dès que l’étudiant donne une information utile (nouveau numéro, ville, langue, expérience), mets-la à jour sans attendre qu’il le demande.',
    input: obj(Object.fromEntries(PROFILE_FIELDS.map(field => [field, ['langues', 'competences', 'experiences'].includes(field) ? { type: 'array', items: str('', 300), maxItems: 20 } : str(field, field === 'motivation_courte' ? 800 : 200)]))),
    run: (ctx, input) => { const profil = ctx.tenant.saveProfile(cleanProfile({ ...ctx.tenant.profile(), ...input })); return { profil, complet: profileComplete(profil) }; } });

  // ——— Profil de recherche (« Ce que je cherche ») ———
  const by = ctx => (ctx.origin === 'agent' ? 'agent' : ctx.origin === 'systeme' ? 'systeme' : 'etudiant');
  const view = sp => { const current = sp.current(); return { version: current?.v || 0, modifieLe: current?.at || null, par: current?.by || null, raison: current?.reason || null, profil: sp.profile(), prompt: sp.markdown(), manque: missingEssentials(sp.profile()) }; };
  const listSchema = description => ({ type: 'array', items: str('', 400), maxItems: 40, description });
  const listProps = Object.fromEntries(SEARCH_FIELDS.lists.map(key => [key, listSchema(`Liste « ${key} »`)]));
  tool({ name: 'recherche_profil_lire', level: 'lecture', description: 'Lit le profil de recherche de l’étudiant (« Ce que je cherche ») : postes, secteurs, contrats, lieux, dates, critères bloquants, signaux positifs, refus. C’est le prompt qui guide la recherche et le tri des offres. Indique aussi ce qui manque.',
    run: ctx => view(ctx.tenant.searchProfile) });
  tool({ name: 'recherche_profil_modifier', level: 'ecriture', description: 'Met à jour le profil de recherche. Agis de toi-même, sans attendre qu’on te le demande : dès que l’étudiant exprime une préférence, une contrainte, une envie ou un refus (même en passant, ex. « je préfère Lyon », « pas de grands groupes », « dispo en mars »), ajoute-la ici avec une raison courte. Utilise « ajouter » et « retirer » pour les listes ; une liste fournie directement remplace l’ancienne. Chaque modification crée une version que l’étudiant peut annuler.',
    input: obj({
      ...Object.fromEntries(SEARCH_FIELDS.texts.map(key => [key, str(`Texte « ${key} »`, key === 'qui_je_suis' ? 1500 : 300)])),
      ...listProps,
      ajouter: obj(listProps), retirer: obj(listProps),
      refus_ajouter: { type: 'array', maxItems: 10, items: obj({ offre: str('Offre refusée', 200), raison: str('Raison du refus', 300) }, ['raison']) },
      raison: str('Pourquoi ce changement (ce que l’étudiant a dit ou montré)', 300),
    }, ['raison']),
    run(ctx, { raison, ...change }) {
      const sp = ctx.tenant.searchProfile;
      const { version, changes } = sp.update(change, { by: by(ctx), reason: raison });
      return { ...view(sp), changements: changes, nouvelleVersion: Boolean(changes.length), version: version.v };
    } });
  tool({ name: 'recherche_profil_rediger', level: 'ecriture', description: 'Rédige (ou réécrit entièrement) le profil de recherche à partir des CV vérifiés, du profil de candidature et de ce que l’étudiant a dit. Renvoie aussi les questions à poser pour combler ce qui manque. Les refus déjà notés sont gardés.',
    input: obj({ consignes: str('Ce que l’étudiant a dit ou demande', 4000) }),
    async run(ctx, { consignes }) {
      const { tenant } = ctx;
      if (!ctx.deps.llm?.enabled) throw new ToolError('CONFLICT', 'Rédaction indisponible (modèle non configuré).');
      const sp = tenant.searchProfile;
      try {
        return await tenant.charged('profil-recherche', price(ctx, 'cv_write'), `Profil de recherche · ${stage(ctx, 'cv_write').model}`, async () => {
          const { profile, questions } = await draftSearchProfile(ctx.deps.llm, { cvs: tenant.store.cvs(), profil: tenant.profile(), actuel: sp.markdown(), consignes });
          const { changes } = sp.replace(profile, { by: by(ctx), reason: consignes ? `Rédigé avec : ${consignes.slice(0, 200)}` : 'Rédigé à partir des CV et du profil' });
          return { ...view(sp), changements: changes, questions };
        }, ctx.callId);
      } catch (error) { credited(error); }
    } });
  tool({ name: 'recherche_profil_historique', level: 'lecture', description: 'Versions du profil de recherche : date, auteur (agent ou étudiant), raison et changements.',
    run: ctx => ctx.tenant.searchProfile.history() });
  tool({ name: 'recherche_profil_restaurer', level: 'ecriture', description: 'Revient à une version précédente du profil de recherche (crée une nouvelle version identique à l’ancienne). À utiliser si l’étudiant n’est pas d’accord avec un changement.',
    input: obj({ version: { type: 'integer', description: 'Numéro de version' }, raison: str('Pourquoi', 300) }, ['version']),
    run(ctx, { version, raison }) {
      const result = ctx.tenant.searchProfile.restore(version, { by: by(ctx), reason: raison });
      if (!result) throw new ToolError('NOT_FOUND', 'Version introuvable.');
      return { ...view(ctx.tenant.searchProfile), changements: result.changes };
    } });

  // ——— Bibliothèque de CV ———
  tool({ name: 'cv_lister', level: 'lecture', description: 'Liste les CV de la bibliothèque avec leur fiche (titre, postes visés, compétences, faits vérifiés).',
    run: ctx => ctx.tenant.store.cvs().map(cvView) });
  tool({ name: 'cv_detail', level: 'lecture', description: 'Détail d’un CV de la bibliothèque.', input: obj({ cvId: id('Identifiant du CV') }, ['cvId']),
    run: (ctx, { cvId }) => { const cv = ctx.tenant.store.cv(cvId); if (!cv) throw new ToolError('NOT_FOUND', 'CV introuvable.'); return cvView(cv); } });
  tool({ name: 'cv_importer_texte', level: 'ecriture', description: 'Crée un CV à partir d’un texte (copié ou dicté par l’étudiant) : mise en page et fiche descriptive.',
    input: obj({ nom: str('Nom du CV dans la bibliothèque', 80), texte: str('Contenu du CV', 20000) }, ['texte']),
    async run(ctx, input) {
      const units = Math.max(price(ctx, 'cv_write'), price(ctx, 'cv_read'));
      try {
        const cv = await ctx.tenant.charged('cv-texte', units, `CV mis en page et analysé · ${stage(ctx, 'cv_write').model}`, () => ctx.tenant.orchestrator.addCvFromText(input.nom, input.texte), ctx.callId);
        ctx.tenant.orchestrator.notifyAll(); return cvView(cv);
      } catch (error) { credited(error); }
    } });
  tool({ name: 'cv_importer_pdf', level: 'ecriture', origins: ['dashboard', 'telegram', 'systeme'], description: 'Ajoute un CV PDF à la bibliothèque et en tire la fiche descriptive, le style et la photo.',
    input: obj({ nom: str('Nom du CV', 80), pdfBase64: str('PDF encodé en base64', 7_500_000, { sensitive: true }) }, ['pdfBase64']),
    async run(ctx, input) {
      const units = ctx.deps.cvService ? price(ctx, 'cv_read') : 0;
      try {
        const cv = await ctx.tenant.charged('cv-fiche', units, `Fiche IA du CV · ${stage(ctx, 'cv_read').model}`, () => ctx.tenant.orchestrator.addCvFromPdf(input.nom, Buffer.from(input.pdfBase64, 'base64')), ctx.callId);
        ctx.tenant.orchestrator.notifyAll(); return cvView(cv);
      } catch (error) { credited(error); }
    } });
  tool({ name: 'cv_modifier_fiche', level: 'ecriture', description: 'Corrige le nom ou la fiche d’un CV (titre, résumé, postes visés, compétences, faits). Les faits servent de seule source aux CV générés : n’en invente jamais, mais quand l’étudiant raconte lui-même une expérience, un projet ou une compétence absente, ajoute-la aux faits de son CV principal de toi-même.',
    input: obj({ cvId: id('Identifiant du CV'), nom: str('Nouveau nom', 80), fiche: obj({
      titre: str('Titre', 200), resume: str('Résumé', 2000), langue: { type: 'string', enum: ['fr', 'en', 'autre'] },
      postes_vises: { type: 'array', items: str('', 200), maxItems: 60 }, competences: { type: 'array', items: str('', 200), maxItems: 60 }, faits: { type: 'array', items: str('', 600), maxItems: 100 },
    }) }, ['cvId']),
    run(ctx, { cvId, nom, fiche }) {
      const { store, orchestrator } = ctx.tenant;
      const cv = store.cv(cvId); if (!cv) throw new ToolError('NOT_FOUND', 'CV introuvable.');
      if (nom) cv.nom = nom;
      if (fiche) {
        const lines = (v, previous) => (v ?? previous ?? []).map(x => String(x).trim()).filter(Boolean);
        cv.fiche = { ...(cv.fiche || {}), titre: fiche.titre ?? cv.fiche?.titre ?? '', resume: fiche.resume ?? cv.fiche?.resume ?? '', postes_vises: lines(fiche.postes_vises, cv.fiche?.postes_vises), competences: lines(fiche.competences, cv.fiche?.competences), faits: lines(fiche.faits, cv.fiche?.faits), langue: fiche.langue || cv.fiche?.langue || 'fr' };
        cv.ficheValidee = true;
      }
      store.save(); orchestrator.notifyAll();
      return cvView(cv);
    } });
  tool({ name: 'cv_supprimer', level: 'ecriture', description: 'Retire un CV de la bibliothèque (les dossiers déjà figés gardent leur copie).',
    input: obj({ cvId: id('Identifiant du CV') }, ['cvId']),
    run(ctx, { cvId }) { if (!ctx.tenant.store.cv(cvId)) throw new ToolError('NOT_FOUND', 'CV introuvable.'); ctx.tenant.store.removeCv(cvId); ctx.tenant.orchestrator.notifyAll(); return { ok: true }; } });

  // ——— Photo ———
  tool({ name: 'photo_etat', level: 'lecture', description: 'Indique si l’étudiant a une photo de CV et si une version sans fond existe.', run: ctx => ctx.tenant.photoService.state() });
  tool({ name: 'photo_definir', level: 'ecriture', origins: ['dashboard', 'telegram', 'systeme'], description: 'Remplace la photo de CV par une image envoyée par l’étudiant.',
    input: obj({ imageBase64: str('Image encodée en base64', 7_500_000, { sensitive: true }) }, ['imageBase64']),
    run: async (ctx, { imageBase64 }) => { try { return await ctx.tenant.photoService.upload(Buffer.from(imageBase64, 'base64')); } catch (error) { throw new ToolError('INVALID', error.message); } } });
  tool({ name: 'photo_retirer_fond', level: 'ecriture', description: 'Crée une version de la photo sans arrière-plan (l’originale est gardée).',
    run: async ctx => { try { return await ctx.tenant.photoService.removeBackground(); } catch (error) { throw new ToolError('CONFLICT', error.message); } } });
  tool({ name: 'photo_supprimer', level: 'ecriture', description: 'Supprime la photo de CV.', run: ctx => ctx.tenant.photoService.remove() });

  // ——— Lettres ———
  tool({ name: 'lettres_lister', level: 'lecture', description: 'Liste les exemples de lettres, les lettres générées et la version du prompt de lettre.', run: ctx => ctx.tenant.letterService.snapshot() });
  tool({ name: 'lettre_detail', level: 'lecture', description: 'Détail d’une lettre générée (texte, retours).', input: obj({ lettreId: id('Identifiant de la lettre') }, ['lettreId']),
    run: (ctx, { lettreId }) => { const letter = ctx.tenant.letterService.getLetter(lettreId); if (!letter) throw new ToolError('NOT_FOUND', 'Lettre introuvable.'); return letter; } });
  tool({ name: 'lettre_generer', level: 'ecriture', description: 'Génère une lettre de motivation pour une offre, ou une révision d’une lettre existante (parentId + consignes).',
    input: obj({ title: str('Intitulé du poste', 200), company: str('Entreprise', 200), description: str('Texte ou résumé de l’offre', 12000), instructions: str('Consignes de l’étudiant', 2000), parentId: id('Lettre à réviser'), applicationId: id('Dossier lié'), exampleIds: { type: 'array', items: id('Exemple'), maxItems: 10 } }),
    async run(ctx, input) {
      const { letterService, store } = ctx.tenant;
      const letter = price(ctx, 'letter');
      const revisions = input.parentId ? letterFamily(store, input.parentId).filter(x => x.parentId).length : 0;
      const units = input.parentId ? (revisions < 2 ? 0 : Math.ceil(ctx.deps.CREDIT_PRICE.lettreRevisionExtra * letter / 30)) : letter;
      const label = `${input.parentId ? 'Révision supplémentaire de lettre' : 'Lettre et deux révisions'} · ${stage(ctx, 'letter').model}`;
      try { return await ctx.tenant.charged('lettre', units, label, () => letterService.generate({ ...input, requestId: ctx.callId }), ctx.callId, () => store.letters().find(l => ctx.callId && l.requestId === ctx.callId)); }
      catch (error) { credited(error); }
    } });
  tool({ name: 'lettre_retour', level: 'ecriture', description: 'Enregistre un retour de l’étudiant sur une lettre ; « global » fait évoluer le prompt de lettre pour les suivantes. Dès que l’étudiant exprime un goût de style (ton, longueur, formules à éviter), enregistre-le de toi-même en retour global.',
    input: obj({ lettreId: id('Lettre'), text: str('Retour', 3000), global: bool('Retour à appliquer aux prochaines lettres') }, ['lettreId', 'text']),
    async run(ctx, { lettreId, text, global }) {
      const { letterService, store } = ctx.tenant;
      const globalCount = letterFamily(store, lettreId).flatMap(x => x.feedback || []).filter(f => f.global).length;
      const units = global && globalCount >= 2 ? ctx.deps.CREDIT_PRICE.retourGlobalExtra : 0;
      try { return await ctx.tenant.charged('retour-global', units, 'Analyse supplémentaire du retour', () => letterService.addFeedback(lettreId, { text, global, requestId: ctx.callId }), ctx.callId); }
      catch (error) { credited(error); }
    } });
  tool({ name: 'exemple_lettre_ajouter', level: 'ecriture', description: 'Ajoute une lettre écrite par l’étudiant comme exemple de style.',
    input: obj({ title: str('Titre', 120), context: str('Contexte', 1000), text: str('Texte de la lettre', 20000) }, ['title', 'text']),
    run: (ctx, input) => { try { return ctx.tenant.letterService.addExample(input); } catch (error) { throw new ToolError('INVALID', error.message); } } });
  tool({ name: 'exemple_lettre_supprimer', level: 'ecriture', description: 'Retire un exemple de lettre.', input: obj({ exempleId: id('Exemple') }, ['exempleId']),
    run: (ctx, { exempleId }) => { try { ctx.tenant.letterService.removeExample(exempleId); return { ok: true }; } catch (error) { throw new ToolError('NOT_FOUND', error.message); } } });

  // ——— Dossiers de candidature ———
  tool({ name: 'dossiers_lister', level: 'lecture', description: 'Liste les dossiers de candidature, du plus récent au plus ancien, avec leur état.',
    run: ctx => [...ctx.tenant.store.all()].reverse().map(item => publicView(item)) });
  tool({ name: 'dossier_etat', level: 'lecture', description: 'État complet d’un dossier : offre, étapes, question en attente, rapport avant envoi, résultat.',
    input: obj({ dossierId: id('Dossier') }, ['dossierId']), run: (ctx, { dossierId }) => publicView(dossier(ctx, dossierId), true) });
  tool({ name: 'dossier_creer', level: 'externe', description: 'Crée un dossier à partir du lien d’une offre et lance l’agent navigateur sur la machine de l’étudiant. Un lien déjà connu renvoie le dossier existant.',
    input: obj({ url: str('Lien de l’offre (http ou https)', 2000) }, ['url']),
    run(ctx, { url }) {
      agentOpen(ctx);
      if (!ctx.tenant.rt) throw new ToolError('MACHINE_NOT_READY', 'La machine de l’étudiant est en cours de préparation.');
      let parsed; try { parsed = new URL(url); } catch { throw new ToolError('INVALID', 'Lien invalide.'); }
      if (!/^https?:$/.test(parsed.protocol)) throw new ToolError('INVALID', 'Entre un lien http ou https valide.');
      try { const { item, existed } = ctx.tenant.orchestrator.create(url); return { ...publicView(item, true), existed }; }
      catch (error) { credited(error); }
    } });
  const step = (name, description, method, extra = {}, required = []) => tool({ name, level: 'externe', description,
    input: obj({ dossierId: id('Dossier'), ...extra }, ['dossierId', ...required]),
    async run(ctx, input) {
      dossier(ctx, input.dossierId);
      if (!['dossier_arreter', 'dossier_annuler'].includes(name)) agentOpen(ctx);
      return outcome(await method(ctx.tenant.orchestrator, input));
    } });
  step('dossier_repondre', 'Répond à la question posée par l’agent navigateur sur un dossier, puis il reprend.', (o, i) => o.answer(i.dossierId, i.texte), { texte: str('Réponse', 4000) }, ['texte']);
  step('dossier_arreter', 'Arrête le travail en cours sur un dossier (il peut être repris).', (o, i) => o.stop(i.dossierId));
  step('dossier_annuler', 'Annule un dossier.', (o, i) => o.cancel(i.dossierId));
  step('dossier_reprendre', 'Reprend un dossier arrêté là où il en était.', (o, i) => o.resume(i.dossierId));
  step('dossier_relancer', 'Relance un dossier depuis le début.', (o, i) => o.relaunch(i.dossierId));
  step('dossier_decision_cv', 'Décision sur le CV d’un dossier en attente : utiliser un CV de la bibliothèque, générer un CV adapté, réévaluer, ou continuer sans CV.',
    (o, i) => o.cvDecision(i.dossierId, { action: i.action, cvId: i.cvId, instructions: i.instructions, photoChoix: i.photo !== undefined, avecPhoto: i.photo, photoVariante: i.photoVariante }),
    { action: { type: 'string', enum: ['use', 'generate', 'reevaluate', 'skip'] }, cvId: id('CV à utiliser (action use)'), instructions: str('Consignes pour le CV généré', 800), photo: bool('Mettre la photo (par défaut : comme le CV d’origine)'), photoVariante: { type: 'string', enum: ['original', 'processed'] } }, ['action']);
  tool({ name: 'dossier_valider_envoi', level: 'decision', origins: ['dashboard', 'telegram'], description: 'Valide l’envoi d’un dossier relu. Réservé à l’étudiant : lié à l’empreinte du rapport, invalide si le dossier a changé.',
    input: obj({ dossierId: id('Dossier'), reportHash: str('Empreinte du rapport validé', 200) }, ['dossierId', 'reportHash']),
    run(ctx, { dossierId, reportHash }) { dossier(ctx, dossierId); agentOpen(ctx); return outcome(ctx.tenant.orchestrator.approve(dossierId, reportHash)); } });

  // ——— Machine et crédits ———
  tool({ name: 'machine_etat', level: 'lecture', description: 'État de la machine de l’étudiant (prête, en veille, en préparation, en erreur) et de sa session Google.',
    run: async ctx => ({ ...await ctx.deps.cells.state(ctx.user), google: ctx.tenant.googleSession?.() || null }) });
  tool({ name: 'machine_reveiller', level: 'externe', description: 'Démarre la machine de l’étudiant si elle est en veille (une à deux minutes).',
    async run(ctx) {
      agentOpen(ctx);
      if (!ctx.tenant.rt) throw new ToolError('MACHINE_NOT_READY', 'La machine de l’étudiant est en cours de préparation.');
      if (!ctx.tenant.rt.legacy && !ctx.deps.cells.isAwake(ctx.user.id)) ctx.deps.cells.wake(ctx.user.id).catch(() => {});
      ctx.deps.cells.touch(ctx.user.id);
      return ctx.deps.cells.state(ctx.user);
    } });
  tool({ name: 'credits_solde', level: 'lecture', description: 'Solde de crédits de l’étudiant (disponible, réservé).', run: ctx => { const s = ctx.tenant.credits.snapshot(); return { solde: s.balance, disponible: s.available, reserve: s.reserved }; } });

  // ——— Journal ———
  tool({ name: 'journal_outils', level: 'lecture', description: 'Derniers appels d’outils sur le compte (qui, quoi, résultat).', input: obj({ limite: { type: 'integer', description: 'Nombre d’entrées (50 max)' } }),
    run: (ctx, { limite = 30 }) => ctx.tenant.store.toolCalls().slice(-Math.min(50, Math.max(1, limite))).reverse() });
  return registry;
}
