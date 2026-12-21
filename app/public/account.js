// Écrans de compte : connexion, inscription, confirmation d'adresse, mot de passe oublié, page « Mon compte ».
export const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const brand = `<div class="auth-brand"><span class="brand-mark">3</span><span>3abd</span></div>`;
const err = message => message ? `<div class="alert alert-error" role="alert">${safe(message)}</div>` : '';
const ok = message => message ? `<div class="alert alert-success" role="status">${safe(message)}</div>` : '';
const passwordHelp = '<span class="field-help">Au moins 15 caractères. Une phrase de passe est plus simple : « quatre mots que tu retiens ». Pas de règle de majuscule ou de symbole.</span>';

export function renderAuth(screen, { error = '', notice = '', email = '', me = null } = {}) {
  if (screen === 'signup') return `<section class="auth-card card card-pad">${brand}<h1 class="section-title">Crée ton compte</h1><p class="lead">Prépare tes CV et tes lettres, puis choisis les offres auxquelles l’agent postulera pour toi. Chaque offre lancée peut être envoyée automatiquement.</p>
    <form id="signup-form" novalidate><div class="field"><label for="su-email">Adresse e-mail</label><input id="su-email" name="email" type="email" autocomplete="email" required value="${safe(email)}"></div>
    <div class="field"><label for="su-pw">Mot de passe</label><input id="su-pw" name="password" type="password" autocomplete="new-password" minlength="15" required>${passwordHelp}</div>
    <label class="check"><input type="checkbox" name="consent" required> J’accepte que 3abd conserve mes données de candidature pour me rendre ce service. Je peux les exporter ou les supprimer à tout moment.</label>
    ${err(error)}${ok(notice)}<button class="btn btn-primary btn-block" type="submit">Créer mon compte →</button></form>
    <p class="auth-switch">Déjà un compte ? <button type="button" class="btn-text" data-auth="login">Se connecter</button></p></section>`;
  if (screen === 'forgot') return `<section class="auth-card card card-pad">${brand}<h1 class="section-title">Mot de passe oublié</h1><p class="lead">Entre ton adresse : si un compte existe, tu reçois un lien valable 1 heure.</p>
    <form id="forgot-form"><div class="field"><label for="fg-email">Adresse e-mail</label><input id="fg-email" name="email" type="email" autocomplete="email" required value="${safe(email)}"></div>${err(error)}${ok(notice)}<button class="btn btn-primary btn-block" type="submit">Recevoir le lien</button></form>
    <p class="auth-switch"><button type="button" class="btn-text" data-auth="login">← Retour à la connexion</button></p></section>`;
  if (screen === 'reset') return `<section class="auth-card card card-pad">${brand}<h1 class="section-title">Nouveau mot de passe</h1>
    <form id="reset-form"><div class="field"><label for="rs-pw">Nouveau mot de passe</label><input id="rs-pw" name="password" type="password" autocomplete="new-password" minlength="15" required>${passwordHelp}</div>${err(error)}${ok(notice)}<button class="btn btn-primary btn-block" type="submit">Enregistrer</button></form>
    <p class="auth-switch"><button type="button" class="btn-text" data-auth="login">← Connexion</button></p></section>`;
  if (screen === 'verifying') return `<section class="auth-card card card-pad">${brand}<h1 class="section-title">Confirmation de ton adresse…</h1>${err(error)}${ok(notice)}${error || notice ? '<button type="button" class="btn btn-primary btn-block" data-auth="login">Se connecter</button>' : '<div class="skeleton-line"></div>'}</section>`;
  if (screen === 'pending') return `<section class="auth-card card card-pad">${brand}<h1 class="section-title">Confirme ton adresse e-mail</h1>
    <p class="lead">Nous avons envoyé un lien à <strong>${safe(me?.user.email)}</strong>. Ouvre-le pour activer ton compte et recevoir tes crédits de bienvenue.</p>
    ${me?.emailService ? '<p class="muted tiny">Rien reçu ? Regarde dans les indésirables, ou renvoie le lien.</p>' : '<div class="alert alert-info"><strong>Validation par l’équipe</strong>L’envoi automatique d’e-mails n’est pas encore activé : l’équipe 3abd confirme ton adresse à la main, en général dans la journée.</div>'}
    ${err(error)}${ok(notice)}<div class="button-row">${me?.emailService ? '<button type="button" class="btn btn-primary" data-account="resend">Renvoyer le lien</button>' : ''}<button type="button" class="btn btn-outline" data-account="check">J’ai confirmé</button><button type="button" class="btn btn-text" data-account="logout">Se déconnecter</button></div></section>`;
  return `<section class="auth-card card card-pad">${brand}<h1 class="section-title">Connexion</h1>
    <form id="signin-form"><div class="field"><label for="li-email">Adresse e-mail ou identifiant</label><input id="li-email" name="email" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${safe(email)}"></div>
    <div class="field"><label for="li-pw">Mot de passe</label><input id="li-pw" name="password" type="password" autocomplete="current-password" required></div>
    ${err(error)}${ok(notice)}<button class="btn btn-primary btn-block" type="submit">Se connecter →</button></form>
    <p class="auth-switch"><button type="button" class="btn-text" data-auth="forgot">Mot de passe oublié ?</button> · Pas encore de compte ? <button type="button" class="btn-text" data-auth="signup">Créer un compte</button></p></section>`;
}

const FIELDS = [
  ['prenom', 'Prénom', 'text', true], ['nom', 'Nom', 'text', true], ['email', 'E-mail de candidature', 'email', true], ['telephone', 'Téléphone', 'tel'],
  ['ville', 'Ville', 'text'], ['formation', 'Formation (école, programme, année)', 'text', true], ['recherche', 'Ce que tu cherches (stage, alternance, domaine)', 'text', true],
  ['disponibilite', 'Disponibilité', 'text'], ['mobilite', 'Mobilité', 'text'],
];
const LISTS = [['langues', 'Langues (une par ligne)'], ['competences', 'Compétences (une par ligne)'], ['experiences', 'Expériences clés (une par ligne)']];

export function renderSetup(me) {
  if (!me?.setup) return '';
  const steps = [
    ['profile', 'Compléter ton profil', 'Les informations que l’agent recopie dans les formulaires.', 'account'],
    ['cv', 'Ajouter un CV', 'L’agent choisit ou adapte le bon CV pour chaque offre.', 'cvs'],
    ['letter', 'Préparer une lettre', 'Un exemple ou une première lettre pour ton style.', 'letters'],
  ];
  if (me.user.agentEnabled) steps.push(['google', 'Connecter ton e-mail', 'Gmail dans 3abd : l’agent crée tes comptes sur les portails et confirme les e-mails tout seul.', 'mailbox']);
  const done = steps.filter(([key]) => me.setup[key]).length;
  if (done === steps.length) return '';
  return `<section class="card card-pad setup-card"><div class="setup-head"><h2 class="section-title">Pour bien démarrer</h2><span class="muted tiny">${done}/${steps.length} étapes</span></div><div class="setup-bar"><span style="width:${Math.round(done / steps.length * 100)}%"></span></div>
  ${steps.map(([key, title, text, nav]) => `<button type="button" class="setup-step ${me.setup[key] ? 'is-done' : ''}" data-nav="${nav}"><span class="setup-check">${me.setup[key] ? '✓' : ''}</span><span><strong>${title}</strong><small>${text}</small></span><span aria-hidden="true">→</span></button>`).join('')}</section>`;
}

// « Ce que je cherche » : le profil de recherche que l'agent lit et tient à jour.
export function renderSearchProfile(sp, history, showHistory, veille) {
  if (!sp) return '';
  const who = { agent: 'l’agent', etudiant: 'toi', systeme: '3abd' }[sp.par] || '—';
  const meta = sp.version ? `Version ${sp.version} · modifiée par ${who} le ${new Date(sp.modifieLe).toLocaleDateString('fr-FR')}${sp.raison ? ` · « ${safe(sp.raison)} »` : ''}` : 'Pas encore rédigé.';
  const missing = sp.manque?.length ? `<p class="muted tiny">À préciser : ${sp.manque.map(safe).join(', ')}.</p>` : '';
  const hist = showHistory && history ? `<div class="sp-history">${history.map(h => `<div class="sp-version"><span><strong>v${h.v}</strong> · ${new Date(h.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${{ agent: 'agent', etudiant: 'toi', systeme: '3abd' }[h.by] || h.by}${h.reason ? ` · ${safe(h.reason)}` : ''}</span>${h.v !== sp.version ? `<button type="button" class="btn btn-text" data-action="sp-restore" data-version="${h.v}">Revenir à cette version</button>` : '<span class="muted tiny">actuelle</span>'}</div>`).join('')}</div>` : '';
  const auto = veille?.enabled === true;
  const schedule = veille?.hours > 0 ? `environ toutes les ${veille.hours} heures, entre 8 h et 21 h` : 'indisponible pour le moment';
  const autoControl = `<div class="sp-auto-veille"><div><strong>Recherche automatique d’offres</strong><p class="muted tiny">${auto ? 'Activée' : 'Désactivée'} · ${schedule}. ${veille?.hours > 0 ? `${veille.creditsPerRun} crédits par veille effectuée, même sans offre trouvée, plus 3 crédits par recherche web.` : 'Aucun lancement automatique.'} Tu peux toujours demander une recherche à l’agent dans la conversation.</p></div><button type="button" class="btn ${auto ? 'btn-outline' : 'btn-primary'}" data-action="veille-toggle" data-enabled="${auto ? 'false' : 'true'}" ${!auto && (!sp.version || !(veille?.hours > 0)) ? 'disabled' : ''}>${auto ? 'Désactiver' : 'Activer'}</button></div>`;
  return `<section class="card card-pad sp-card"><h2 class="section-title">Ce que je cherche</h2>
  <p class="muted tiny">C’est ce que l’agent lit avant de chercher et de trier les offres. Il le met à jour de lui-même quand tu lui dis quelque chose d’utile ; tu peux revenir à une version précédente.</p>
  ${autoControl}${!sp.version ? '<p class="muted tiny">Rédige ton profil de recherche pour pouvoir activer la veille.</p>' : ''}
  <p class="muted tiny">${meta}</p>${missing}
  ${sp.version ? `<pre class="sp-prompt">${safe(sp.prompt.replace(/\*\*/g, "").replace(/^#+ /gm, ""))}</pre>` : ''}
  <form id="sp-form"><div class="field"><label for="sp-consignes">${sp.version ? 'Qu’est-ce qui change ?' : 'Dis en quelques mots ce que tu cherches (facultatif)'}</label><textarea id="sp-consignes" name="consignes" rows="3" placeholder="Ex. stage marketing de 6 mois à Lyon dès mars, plutôt petites équipes, pas de banque"></textarea></div>
  <div class="button-row"><button class="btn btn-primary" type="submit">${sp.version ? 'Mettre à jour avec l’IA' : 'Rédiger avec l’IA'}</button>${sp.version ? `<button type="button" class="btn btn-outline" data-action="sp-history">${showHistory ? 'Masquer l’historique' : 'Historique'}</button>` : ''}</div></form>${hist}</section>`;
}

export function renderAccount(me, profile, extra = '') {
  const p = profile || {};
  return `<div class="page-heading"><p class="eyebrow">MON COMPTE</p><h1 class="page-title">Ton profil et tes données.</h1><p class="lead">Le profil sert à remplir les formulaires. Tu peux tout exporter ou tout supprimer quand tu veux.</p></div>
  ${extra}
  <div class="grid-2 account-grid"><section class="card card-pad"><h2 class="section-title">Mon profil de candidature</h2>
  <form id="profile-form">${FIELDS.map(([key, label, type, required]) => `<div class="field"><label for="pf-${key}">${label}${required ? ' *' : ''}</label><input id="pf-${key}" name="${key}" type="${type}" value="${safe(p[key])}" ${required ? 'required' : ''}></div>`).join('')}
  ${LISTS.map(([key, label]) => `<div class="field"><label for="pf-${key}">${label}</label><textarea id="pf-${key}" name="${key}" rows="3">${safe((p[key] || []).join('\n'))}</textarea></div>`).join('')}
  <div class="field"><label for="pf-motivation">Motivation en une ou deux phrases</label><textarea id="pf-motivation" name="motivation_courte" rows="3">${safe(p.motivation_courte)}</textarea></div>
  <button class="btn btn-primary" type="submit">Enregistrer mon profil</button></form></section>
  <div class="account-side"><section class="card card-pad"><h2 class="section-title">Connexion</h2><p class="muted">${safe(me.user.email)} · adresse confirmée</p>
  <p class="muted tiny">Agent de candidature : ${me.user.agentEnabled ? '<strong>ouvert</strong> · <button type="button" class="btn-text" data-nav="machine">Ma machine</button>' : 'pas encore ouvert pour ton compte'}</p>
  <form id="password-form"><div class="field"><label for="pw-current">Mot de passe actuel</label><input id="pw-current" name="current" type="password" autocomplete="current-password" required></div><div class="field"><label for="pw-new">Nouveau mot de passe</label><input id="pw-new" name="password" type="password" autocomplete="new-password" minlength="15" required>${passwordHelp}</div><button class="btn btn-outline" type="submit">Changer le mot de passe</button></form>
  <div class="button-row"><button type="button" class="btn btn-outline" data-account="logout-all">Déconnecter tous mes appareils</button><button type="button" class="btn btn-text" data-account="logout">Se déconnecter</button></div></section>
  <section class="card card-pad"><h2 class="section-title">Mes données</h2><p class="muted tiny">Le fichier contient ton profil, tes dossiers, la description de tes CV, tes lettres et ton historique de crédits.</p><a class="btn btn-outline" href="/api/account/export" download>Exporter mes données (JSON)</a></section>
  ${me.user.demo ? '' : `<section class="card card-pad danger-zone"><h2 class="section-title">Supprimer mon compte</h2><p class="muted tiny">Tes dossiers, CV, lettres, photo et crédits sont effacés définitivement. Une candidature déjà envoyée à une entreprise reste chez elle.</p>
  <form id="delete-form"><div class="field"><label for="del-pw">Mot de passe</label><input id="del-pw" name="password" type="password" autocomplete="current-password" required></div><div class="field"><label for="del-confirm">Écris SUPPRIMER</label><input id="del-confirm" name="confirm" required pattern="SUPPRIMER" autocomplete="off"></div><button class="btn btn-danger" type="submit">Supprimer définitivement</button></form></section>`}</div></div>`;
}

export function profileFromForm(data) {
  const out = {};
  for (const [key] of FIELDS) out[key] = data[key] || '';
  for (const [key] of LISTS) out[key] = String(data[key] || '').split('\n').map(x => x.trim()).filter(Boolean);
  out.motivation_courte = data.motivation_courte || '';
  return out;
}

// Un champ de saisie selon le type de la question (formulaire du dossier et « Mes réponses »).
export function answerInput(q, name, value = '') {
  const v = safe(value);
  if (q.type === 'oui_non') return `<select name="${safe(name)}"><option value="">—</option><option value="oui"${value === 'oui' ? ' selected' : ''}>Oui</option><option value="non"${value === 'non' ? ' selected' : ''}>Non</option></select>`;
  if (q.type === 'choix' && q.options?.length) return `<select name="${safe(name)}"><option value="">—</option>${q.options.map(o => `<option${o === value ? ' selected' : ''}>${safe(o)}</option>`).join('')}</select>`;
  if (q.type === 'texte_long') return `<textarea name="${safe(name)}" rows="4">${v}</textarea>`;
  return `<input name="${safe(name)}" type="${q.type === 'nombre' ? 'number' : q.type === 'date' ? 'date' : 'text'}"${q.type === 'nombre' ? ' step="any"' : ''} value="${v}">`;
}

// « Mes réponses » : ce que l'étudiant a répondu une fois aux questions des formulaires.
export function renderAnswers(list) {
  if (!list) return '';
  const who = { agent: 'l’agent', etudiant: 'toi' };
  const rows = list.map(a => `<form class="answer-edit-form answer-row" data-cle="${safe(a.cle)}"><div class="answer-label"><strong>${safe(a.libelle)}</strong><span class="muted tiny">${safe(a.cle)} · par ${who[a.by] || '3abd'} le ${new Date(a.updatedAt).toLocaleDateString('fr-FR')}</span></div><div class="field">${answerInput(a, 'valeur', a.valeur)}</div><div class="answer-actions"><button class="btn btn-secondary btn-small" type="submit">Enregistrer</button><button class="btn btn-text btn-small" type="button" data-action="answer-delete" data-cle="${safe(a.cle)}">Supprimer</button></div></form>`).join('');
  return `<section class="card card-pad answers-card"><h2 class="section-title">Mes réponses aux formulaires</h2>
  <p class="muted">Ce que tu as répondu une fois (disponibilité, années d’expérience, permis, consentements…). L’agent les réutilise sur chaque portail et ne te repose plus la question. Il peut aussi les mettre à jour quand tu lui donnes une nouvelle info.</p>
  ${rows || '<p class="muted tiny">Aucune réponse pour l’instant : elles s’ajoutent quand l’agent te pose des questions sur un dossier.</p>'}
  <details class="answer-add"><summary>Ajouter une réponse</summary><form id="answer-add-form" class="answer-row"><div class="field"><label for="aa-libelle">Question</label><input id="aa-libelle" name="libelle" required placeholder="Ex. : Disponibilité"></div><div class="field"><label for="aa-valeur">Réponse</label><input id="aa-valeur" name="valeur" required placeholder="Ex. : septembre 2027"></div><button class="btn btn-secondary" type="submit">Ajouter</button></form></details></section>`;
}
