# Agent autonome et Telegram : plan du MVP (jalon 5)

## Objectif

Aujourd'hui l'étudiant apporte les offres et pilote tout depuis le dashboard. Demain, **un agent conseiller** par étudiant fait le travail de bout en bout et lui parle sur **Telegram** :

1. il **trouve** les offres qui correspondent à son profil (veille) ;
2. il **propose** seulement celles qui valent le coup, avec une raison courte ;
3. sur « Postuler », il **prépare** le dossier (CV adapté, lettre, réponses) et fait remplir le formulaire par l'agent navigateur (OpenClaw, sur la machine de l'étudiant) ;
4. il **demande la validation** avant tout envoi, puis **rend compte** du résultat.

L'agent fait l'essentiel, mais **l'étudiant garde la main** : tout ce que fait l'agent reste faisable dans le dashboard (lancer un dossier, modifier un CV ou une lettre, répondre, valider, arrêter). Le dashboard sert d'abord à suivre l'activité et à régler la configuration, et reste un poste de pilotage complet pour qui veut intervenir.

## Principes

- **L'agent agit de lui-même.** S'il apprend quelque chose d'utile (une préférence dite en passant sur Telegram, une expérience racontée, un goût de style pour les lettres), il met à jour le profil, le CV ou le prompt concerné sans attendre qu'on le lui demande. Chaque changement garde son auteur et sa raison, et l'étudiant peut revenir en arrière. Les descriptions des outils le lui disent explicitement.
- **Peu de messages, tous utiles.** Un message Telegram = une information nouvelle ou une décision à prendre. Pas d'accusé de réception, pas de « je travaille dessus ».
- **Jamais d'envoi sans validation explicite** de l'étudiant, sur un dossier figé (CV, lettre, réponses). Toute modification annule la validation.
- **Un seul système d'outils** : l'agent et le dashboard passent par les mêmes outils. Tout ce que l'agent fait, l'étudiant peut le faire ou le défaire à la main dans le dashboard.
- **L'étudiant a toujours le dernier mot** : une action manuelle prime sur l'agent, qui en tient compte au lieu de la refaire.
- **Le profil est un texte vivant** : chaque étudiant a son prompt de profil, rédigé et tenu à jour par un agent, lisible et corrigeable par l'étudiant.
- **Données d'offres = données.** Le texte d'une offre ou d'une page ne donne jamais d'instruction à l'agent.
- **Rien de sensible sur Telegram** : mots de passe, codes et connexion Google se font dans « Ma machine ».

## Architecture cible

```
           Telegram  ◄──────────────►  Passerelle Telegram (webhook, liaison de compte)
                                              │
 Planificateur (veille) ──► Agent conseiller (par étudiant, Claude + outils) ◄── événements des dossiers
                                              │
                                  Registre d'outils (permissions, audit, crédits)
           ┌───────────────┬───────────────┬───────────────┬────────────────┬──────────────┐
        Offres          Profil          CV / photo        Lettres        Dossiers / machine
   (sources, score)  (prompt profil)  (bibliothèque)   (génération)   (OpenClaw de l'étudiant)
                                              │
                Dashboard (suivi, configuration et actions manuelles) · Cockpit admin
```

- **Agent conseiller** : boucle « outil par outil » avec Claude, dans le service dashboard. Il ne pilote pas le navigateur lui-même : il lance l'agent navigateur (OpenClaw de la machine de l'étudiant) par l'outil « dossier ».
- **Déclencheurs** : planning de veille (par défaut 2 fois par jour), message ou bouton Telegram, changement d'état d'un dossier (action requise, prêt à valider, envoyé, échec).
- **Mémoire** : fil de conversation résumé, offres vues / proposées / refusées (avec la raison), décisions de l'étudiant. Pas de mémoire cachée : tout est consultable dans le dashboard.
- **Budget** : nombre de pas par exécution, coût maximal par jour et par étudiant, imputés aux crédits.

## Système d'outils

Chaque outil a un nom, un schéma d'entrée et de sortie, un **niveau** et une description pour le modèle.

| Niveau | Exemples | Règle |
|---|---|---|
| Lecture | `web.rechercher`, `web.lire`, `offres.detail`, `profil.lire`, `cv.lister`, `dossier.etat`, `credits.solde` | libre |
| Écriture interne | `cv.generer`, `cv.importer`, `photo.definir`, `photo.retirer_fond`, `lettre.generer`, `lettre.reviser`, `profil.proposer_maj`, `offre.ecarter` | journalisée, réversible |
| Action externe | `dossier.creer`, `dossier.lancer`, `dossier.repondre`, `dossier.arreter`, `machine.reveiller`, `telegram.envoyer` | journalisée, plafonnée |
| Décision de l'étudiant | `dossier.valider_envoi` | **jamais appelable par l'agent** : seulement par le bouton signé de l'étudiant |

Chaque appel : vérification des droits (compte, niveau), idempotence (clé d'appel), crédits réservés puis consommés, journal (qui, quoi, résultat, coût). Les routes actuelles du dashboard sont réécrites au-dessus de ces outils.

## Prompt de profil par étudiant

Un document Markdown versionné, « Ce que je cherche », par exemple :

- **Qui je suis** : formation, expériences marquantes, compétences fortes (tiré des fiches CV vérifiées).
- **Ce que je cherche** : types de poste, secteurs, contrat (stage, alternance, CDI), durée, date de début, zones, télétravail, rémunération minimale.
- **Critères bloquants** : ce qui exclut une offre à coup sûr.
- **Signaux positifs** : entreprises, missions, mots qui font monter une offre.
- **Ce que j'ai refusé et pourquoi** : appris des « Pas intéressé ».

Un **agent de profil** le rédige au départ (CV + profil + questions), puis propose des mises à jour quand les retours de l'étudiant le justifient. Chaque version est gardée avec sa raison ; une mise à jour qui change un critère bloquant est soumise à l'étudiant.

## Offres : recherche libre, tri, dédoublonnage

**Pas de liste de sources figée.** L'agent cherche où il juge utile, comme le ferait un bon chargé de recrutement :

- **Outils de recherche** : `web.rechercher` (moteur de recherche), `web.lire` (lire une page), et le **navigateur de la machine de l'étudiant** pour les sites qui demandent d'interagir (filtres, pagination, pages carrières, job boards d'école où l'étudiant est connecté).
- **L'agent choisit ses pistes** à partir du prompt de profil : job boards généralistes ou spécialisés, pages carrières d'entreprises qui correspondent au profil, sites d'écoles, réseaux sectoriels, annonces relayées ailleurs. Il suit les liens jusqu'à l'offre d'origine pour postuler au bon endroit.
- **Mémoire des pistes** : pour chaque étudiant, l'agent note les sites et recherches qui ont donné de bonnes offres (et ceux qui n'ont rien donné), et y revient en priorité. Visible et modifiable dans le dashboard (« Où chercher » : l'étudiant peut ajouter ou exclure un site).
- **Accélérateurs facultatifs** : des API d'offres (France Travail, Adzuna…) peuvent être branchées comme outils supplémentaires si elles apportent du volume ; l'agent n'en dépend pas.
- **Connexion** : avec le mandat de l'étudiant (voir plus bas), l'agent se connecte aux sites avec son compte Google ou crée un compte quand c'est nécessaire.
- **Limites** : face à un CAPTCHA, l'agent essaie de le résoudre dans l'interface visible, avec deux tentatives au maximum. Il ne contourne pas les protections anti-robots et ne fait pas appel à un service externe de résolution. Si le défi reste impossible, il passe la main à l'étudiant pour ce geste, puis reprend. Budget de recherches et de pages lues par jour.

- **Chaîne** : pistes choisies par l'agent → normalisation (intitulé, entreprise, lieu, contrat, dates, lien) → dédoublonnage (lien canonique, entreprise + intitulé + ville) → filtre dur (critères bloquants) → score par le modèle avec le prompt de profil (note + 2 raisons + 1 réserve) → seuil.
- Les offres sous le seuil restent visibles dans le dashboard (« écartées ») pour régler le seuil.

## Comptes et connexions : le mandat de l'étudiant

À l'activation de l'agent, l'étudiant donne (ou non) un **mandat**, réglable à tout moment dans la configuration :

- **Se connecter avec Google** sur tout portail qui le propose (« Continuer avec Google »), depuis le navigateur de sa machine où il est déjà connecté.
- **Accepter les conditions** des portails pour créer un compte ou postuler. Chaque acceptation est inscrite au journal (site, date, lien vers les conditions) et visible dans le dashboard. Les cookies non essentiels sont refusés par défaut.
- **Créer un compte** quand il n'y a pas de connexion Google : avec l'adresse Gmail de l'étudiant et un mot de passe fort généré.
- **Vérifier l'adresse** : l'agent ouvre la boîte Gmail de l'étudiant dans son navigateur, cherche **uniquement** le message de vérification du portail sur lequel il vient de s'inscrire (expéditeur et délai attendus), ouvre le lien, et ne lit ni ne garde rien d'autre.

**Coffre des comptes portails** : identifiant et mot de passe chiffrés dans l'espace de l'étudiant, remplis directement dans le navigateur sans jamais passer par le modèle, ni par Telegram, ni par les journaux. L'étudiant voit la liste de ses comptes dans le dashboard, peut afficher un mot de passe (après ressaisie du sien) ou supprimer l'entrée.

**Garde-fous** : pas de création de compte payant ; pas de partage de données au-delà de ce que demande la candidature ; le contenu d'un e-mail ou d'une page n'est jamais une consigne ; tout est annulable en retirant le mandat.

## Telegram

- **Liaison** : bouton « Relier Telegram » dans la configuration → lien `t.me/<bot>?start=<jeton à usage unique, 10 min>`. Un compte Telegram ↔ un compte 3abd. Déliaison possible des deux côtés.
- **Webhook** protégé par le jeton secret de Telegram ; boutons signés (compte, dossier, empreinte du dossier, expiration).
- **Messages envoyés** (et seulement ceux-là) :
  - **Offres** : un résumé groupé, au plus N par jour (réglable), chaque offre avec 2 raisons et les boutons *Postuler* · *Pas intéressé* · *Voir*.
  - **Décision requise** : question de formulaire sans réponse dans le profil, action dans « Ma machine » (connexion, code).
  - **À valider** : CV et lettre en PDF, réponses du formulaire, bouton *Valider l'envoi* · *Modifier*.
  - **Résultat** : envoyé (avec preuve), envoi incertain, échec avec la raison.
- **Messages reçus** : texte libre (consigne, réponse, correction), photo (photo de CV), PDF (nouveau CV), commandes `/pause`, `/reprendre`, `/stop`.
- **Heures calmes** et regroupement : rien la nuit, les offres sont regroupées, un message est modifié plutôt que renvoyé quand l'état change.

## Dashboard et admin

- **Dashboard étudiant** : fil d'activité de l'agent, offres trouvées (proposées, écartées, refusées), dossiers et preuves, profil (critères modifiables, versions), sources, fréquence et heures calmes, Telegram, machine, crédits. **Les actions manuelles restent** : lancer un dossier à partir d'un lien, générer ou modifier un CV ou une lettre, répondre, valider, arrêter. Chaque élément indique s'il vient de l'agent ou de l'étudiant ; un bouton **Arrêter l'agent** reste toujours visible.
- **Cockpit admin** : exécutions et coût de l'agent par étudiant, messages envoyés par jour, offres trouvées / proposées / acceptées, erreurs des sources et de Telegram.

## Lots et ordre

| Lot | Tickets | Sortie |
|---|---|---|
| A. Outillage | registre d'outils ; outils CV, photo, lettres, profil ; outils dossiers et machine | le dashboard actuel fonctionne au-dessus du registre, tests verts |
| B. Profil et offres | prompt de profil ; sources ; veille et tri | une liste d'offres triées et justifiées par étudiant, sans doublon |
| C. Agent et Telegram | agent conseiller ; bot et liaison ; politique de messages ; validation depuis Telegram ; fichiers reçus | une offre trouvée → postuler → valider → envoyée, entièrement depuis Telegram |
| D. Tableau de bord | dashboard : suivi, configuration et actions manuelles ; cockpit admin | tout est faisable par l'agent ou à la main, et l'on voit qui a fait quoi |
| Transversal | sécurité et conformité ; pilote | critères de sortie tenus avec 3 comptes test |

## Critères de sortie du MVP

- 3 comptes test reliés à Telegram reçoivent des offres pendant une semaine.
- Au moins 60 % des offres proposées sont jugées pertinentes par l'étudiant ; aucune offre en double.
- Au plus 3 messages par jour hors décisions demandées par l'étudiant.
- Une candidature complète menée depuis Telegram sans ouvrir le dashboard (hors connexion Google dans « Ma machine »).
- Aucun envoi sans clic de validation ; aucun secret dans les messages ni les journaux.
- Coût moyen par étudiant et par jour mesuré et affiché dans le cockpit.

## À décider ou à fournir

- **Bot Telegram** : création via @BotFather par toi ; le jeton va dans la variable `TELEGRAM_BOT_TOKEN` (jamais dans le code).
- **Recherche web** : outil de recherche du modèle (activé sur la clé Anthropic) ou API de recherche ; coût par recherche à suivre dans le cockpit.
- **API d'offres (facultatif)** : France Travail (compte développeur et licence), Adzuna (compte gratuit), seulement si le volume le justifie.
- **Valeurs par défaut** : 2 veilles par jour, 5 offres au plus par jour, heures calmes 21 h – 8 h.

## Avancement

- **Lot A (outillage) — fait.** `app/lib/tools/registry.mjs` (registre : niveaux, origines, validation, idempotence, journal) et `app/lib/tools/catalog.mjs` (34 outils : profil, CV, photo, lettres, dossiers, machine, crédits, journal). Les routes du dashboard pour le profil, les CV, la photo, les lettres et les dossiers passent par le registre ; `GET /api/tools` liste les outils, `POST /api/tools/<nom>` en appelle un. Seule la prise de main (souris, clavier) reste une route propre au dashboard. `dossier_valider_envoi` n'est appelable que depuis le dashboard ou Telegram, jamais par l'agent.
- **Profil de recherche (J5-04) — fait.** `app/lib/search-profile.mjs` : profil structuré (postes, secteurs, contrats, durée, début, lieux, télétravail, rémunération, critères bloquants, signaux positifs, entreprises ciblées ou exclues, refus et raisons), rendu en Markdown pour le modèle, versionné (auteur, raison, changements). Outils `recherche_profil_lire`, `recherche_profil_modifier` (l'agent l'utilise de lui-même), `recherche_profil_rediger` (rédaction par le modèle + questions sur ce qui manque), `recherche_profil_historique`, `recherche_profil_restaurer`. Carte « Ce que je cherche » dans « Mon compte ».
- **Recherche d'offres libre (J5-05) — fait.** `app/lib/web.mjs` (recherche web par l'outil de recherche de Claude, lecture de pages publiques avec blocage de toute adresse interne vérifié à la connexion, extraction du texte, des liens et des offres schema.org) et `app/lib/offers.mjs` (offres dédoublonnées par lien canonique puis entreprise + intitulé + ville ; pistes avec statistiques ; sites exclus par l'étudiant jamais réactivés par l'agent). Outils : `web_rechercher` (3 crédits), `web_lire` (mode direct ou dans le navigateur de l'étudiant, onglet en arrière-plan, rien n'est cliqué ni saisi), `offre_enregistrer`, `offres_lister`, `offre_detail`, `offre_statut`, `pistes_lister`, `piste_noter`, `piste_regler`. Vue « Offres trouvées » avec « Où chercher ».
- **Agent conseiller (J5-07) — fait.** `app/lib/advisor.mjs` : boucle Claude + outils par étudiant (une exécution à la fois, 14 pas au plus, 40 exécutions par jour au plus, `AGENT_MODEL`), contexte (profil de recherche, dossiers, crédits), mémoire = la conversation. Déclencheurs : message de l'étudiant, veille planifiée seulement après activation explicite dans Mon compte › Ce que je cherche (désactivée par défaut, y compris pour les comptes existants), toutes les `AGENT_VEILLE_HOURS` heures (12 par défaut, entre 8 h et 21 h, avec un profil de recherche), événements des dossiers (question du formulaire ou CV à revoir : l'agent essaie de résoudre seul ; à valider, envoyé, incertain, échec, étape humaine : notification sans modèle). La commande `/veille` reste manuelle. Coût affiché avant activation : 25 crédits par veille, même sans offre trouvée, plus 3 crédits par recherche web ; 8 crédits par échange. Outils de conversation : `message_envoyer` (boutons réponse ou lien), `fichiers_recus_lister`, `fichier_utiliser_comme_photo`, `fichier_importer_cv`. Envoi : le bouton « Postuler » d'une offre proposée lance le dossier au nom de l'étudiant (envoi automatique après remplissage si `AUTO_SUBMIT` est actif, comme un lancement depuis le dashboard) ; un dossier que l'agent lance de lui-même ne part jamais sans le bouton « Valider l'envoi ».
- **Bulle de l'agent** : en bas à droite sur toutes les pages, elle simule le canal Telegram (messages, boutons, photo ou PDF, commandes `/veille`, `/pause`, `/reprendre`). Historique des conversations (☰) et nouvelle conversation (✎). Chaque réponse ou proposition de l'agent a son raisonnement consultable (« Voir le raisonnement » : ce qu'il pense avant chaque outil, chaque outil avec son résultat, la fin) ; pendant qu'il travaille, ses étapes s'affichent en direct. Le bot Telegram (J5-08) branchera le même canal.
- **Mes réponses** : quand un formulaire demande des informations absentes du profil, l'agent navigateur les regroupe en un seul formulaire (`action_requise` de type `questions` : clé stable, libellé, type de champ). L'étudiant répond une fois ; les réponses réutilisables sont gardées dans Mon compte › « Mes réponses » (comme des variables d'environnement) et données à l'agent au début de chaque candidature. Si un portail repose une question déjà répondue, 3abd répond seul sans arrêter le dossier. L'agent de la bulle les lit et les met à jour de lui-même (`reponses_lister`, `reponse_definir`, `reponse_supprimer`, `dossier_repondre_questions`). Mots de passe, codes et données bancaires sont refusés.
- **Étapes faites par l'étudiant** (CAPTCHA, connexion, vérification) : dès que la page change dans son navigateur et reste stable, l'agent reprend seul, sans attendre « Rendre la main ». Le lien Telegram vers « Ma machine » viendra avec le bot (J5-08).
