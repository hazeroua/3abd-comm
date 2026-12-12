# Installer OpenClaw pour la preuve technique (ticket #10)

Ce guide installe une instance OpenClaw **dédiée aux tests 3abd** : son propre navigateur, aucun compte personnel, un agent limité au navigateur. Chaque commande ci-dessous a été exécutée sur une machine Linux de test le 12 décembre 2026 avec OpenClaw **2026.12.10**.

## Ce qui est déjà prouvé

| Vérification | Résultat |
|---|---|
| Installation d'OpenClaw 2026.12.10 avec Node 24 | ✅ |
| Gateway démarré en local (`127.0.0.1:18789`), authentifié par jeton | ✅ |
| Navigateur isolé `openclaw` (Chromium sans affichage) démarré | ✅ |
| Lecture d'une page : liste des éléments avec leurs références (`e38`, `e60`…) | ✅ |
| Actions sur la page : trois clics successifs dans la démo 3abd jusqu'à « Le portail demande un compte » | ✅ |
| Blocage par défaut des adresses locales et privées (protection SSRF) | ✅ |
| Agent limité au seul outil navigateur | ✅ (configuration acceptée) |
| **Décisions prises par le modèle** (l'agent choisit lui-même où cliquer) | ✅ test httpbin du 12/12/2026, voir ci-dessous |
| **Installation durable** sur Railway (projet `3abd-openclaw`) | ✅ déployée le 12/12/2026 |
| Connexion à l'interface de contrôle et clé de modèle | ✅ appareil approuvé, Claude Sonnet 5.5 |

Les actions ci-dessus ont été lancées à la main pour vérifier la mécanique. Le comportement autonome sera testé au ticket #12, une fois la clé de modèle en place.

## Prérequis

- Une machine dédiée : VM ou VPS Linux de préférence (2 Go de RAM minimum, 4 Go conseillés), ou un poste Windows/macOS dédié. **Pas le poste où tu es connecté à ta boîte mail et à tes comptes personnels.**
- **Node.js 24** (OpenClaw exige `>=24.16 <25` ou `>=26.1`). Node 22 est refusé.
- Une clé API de modèle (OpenAI, Anthropic…). Elle n'est jamais écrite dans le dépôt ni partagée dans une conversation.

## 1. Installer

Sous Linux ou macOS, avec l'installeur officiel :

```bash
curl -fsSL https://openclaw.ai/install.sh | bash
```

Sous Windows (PowerShell) :

```powershell
iwr -useb https://openclaw.ai/install.ps1 | iex
```

Alternative testée, avec npm et Node 24 déjà installé :

```bash
npm install -g openclaw@2026.12.10
openclaw --version   # OpenClaw 2026.12.10
```

On fixe la version pendant toute la preuve technique, pour que les essais restent comparables.

## 2. Configurer sans exposer de secret

Configuration minimale, sans canal (Telegram viendra plus tard), Gateway accessible uniquement depuis la machine elle-même :

```bash
openclaw onboard --non-interactive --accept-risk --mode local \
  --auth-choice skip \
  --gateway-bind loopback --gateway-auth token \
  --skip-channels --skip-search --skip-skills --skip-hooks \
  --workspace ~/3abd-agent
```

Ajoute ensuite la clé du modèle **toi-même**, dans le terminal de la machine, avec l'assistant interactif (la clé n'apparaît pas à l'écran) :

```bash
openclaw configure
```

Puis installe le Gateway comme service, pour qu'il redémarre seul :

```bash
openclaw gateway install
openclaw gateway start
openclaw gateway status   # doit indiquer : Listening: 127.0.0.1:18789
```

## 3. Durcir la configuration

Par défaut, le profil d'outils `full` autorise tout : fichiers, commandes, web, plugins. Pour 3abd, l'agent n'a besoin que du navigateur :

```bash
openclaw config set tools.allow '["browser"]' --strict-json
```

Désactiver la télémétrie (à mettre dans l'environnement du service) :

```bash
export DO_NOT_TRACK=1
```

Vérifier l'ensemble :

```bash
openclaw security audit
```

La navigation vers les adresses locales et privées reste **bloquée** (réglage par défaut). Pour tester avec la démo 3abd en local, on autorise uniquement cette adresse précise, jamais tout le réseau privé :

```bash
openclaw config set browser.ssrfPolicy.allowedHostnames '["127.0.0.1"]' --strict-json
```

À retirer avant les essais sur de vrais portails.

## 4. Vérifier le navigateur de l'agent

```bash
openclaw browser --browser-profile openclaw doctor
openclaw browser --browser-profile openclaw start
openclaw browser --browser-profile openclaw open https://example.com
openclaw browser --browser-profile openclaw snapshot     # liste des éléments
openclaw browser --browser-profile openclaw screenshot   # chemin de la capture
```

Pour voir l'agent travailler en direct : `openclaw dashboard`, qui ouvre l'interface de contrôle du Gateway.

## 5. Règles d'isolation pour les essais

- Le profil de navigateur `openclaw` est distinct de ton navigateur habituel : il ne connaît aucun de tes cookies ni mots de passe.
- Une adresse e-mail **dédiée aux tests** sert pour le profil fictif (ticket #11). Jamais ta boîte personnelle.
- Le Gateway reste sur `loopback`. Pour y accéder depuis un autre poste, passer par un tunnel SSH ou Tailscale, jamais par un port ouvert sur Internet.
- Pour plusieurs étudiants plus tard : une instance OpenClaw par étudiant (voir [decisions.md](decisions.md)), pas un Gateway partagé.

## 6. Déploiement retenu : Railway

Railway est une plateforme d'hébergement prise en charge officiellement par OpenClaw (guide « Railway » de la documentation OpenClaw). Le Gateway y tourne en continu, sans serveur à administrer.

1. **Image** : utiliser l'image officielle `ghcr.io/openclaw/openclaw` dans sa variante **`-browser`** (par exemple `latest-browser`), qui contient Chromium. L'image par défaut n'a pas de navigateur. Fixer ensuite le tag de version pour la durée de la preuve.
2. **Volume** : monter un volume sur `/data`, sinon la configuration et les sessions sont perdues à chaque redéploiement.
3. **Variables du service** (saisies par toi dans Railway, jamais dans le dépôt) :

| Variable | Valeur |
|---|---|
| `OPENCLAW_GATEWAY_PORT` | `8080` |
| `OPENCLAW_GATEWAY_TOKEN` | longue valeur aléatoire, traitée comme un mot de passe administrateur |
| `OPENCLAW_STATE_DIR` | `/data/.openclaw` |
| `OPENCLAW_WORKSPACE_DIR` | `/data/workspace` |
| `DO_NOT_TRACK` | `1` |
| Clés des modèles | voir la section suivante |

4. **Réseau** : activer le proxy HTTP public sur le port `8080`. L'interface de contrôle est alors à `https://<domaine-railway>/openclaw`, protégée par le jeton.
5. **Vérification** depuis le terminal Railway : `openclaw doctor --json`, puis appliquer le durcissement de la section 3 (`tools.allow`, `security audit`).
6. **Voir l'agent travailler** : le panneau *Browser* de l'interface de contrôle affiche le navigateur piloté par le Gateway.

Différence avec une installation locale : le Gateway est joignable depuis Internet. Le jeton est donc la seule protection ; il ne doit jamais être partagé, et on le change s'il a pu fuiter.

### Déploiement en place

| Élément | Valeur |
|---|---|
| Projet Railway | `3abd-openclaw` (séparé du projet `3abd`) |
| Point de départ | template officiel Railway `openclaw-gateway` |
| Image | `ghcr.io/openclaw/openclaw:2026.12.10-browser` (Chromium inclus) |
| Mémoire | 3 Go (le Gateway seul occupe environ 1,4 Go au repos) |
| Volume | `/data`, 5 Go |
| Interface de contrôle | `https://openclaw-production-1f3b94d0.up.railway.app` |
| Télémétrie | coupée (`DO_NOT_TRACK=1`) |
| Outils de l'agent | limités au navigateur : `tools.allow` est réappliqué dans la commande de démarrage à chaque lancement |
| Chrome | `browser.noSandbox: true`, réappliqué au démarrage (voir ci-dessous) |
| Analyse des captures par un modèle | désactivée : `tools.media.image.enabled: false` |
| Modèle par défaut | `anthropic/claude-sonnet-5-5` (clé `ANTHROPIC_API_KEY` dans les variables Railway) |

Le jeton `OPENCLAW_GATEWAY_TOKEN` a été généré par Railway : personne ne l'a vu en dehors de l'onglet *Variables* du service.

**Première connexion (à faire une fois, par l'utilisateur) :**

1. Copier `OPENCLAW_GATEWAY_TOKEN` depuis Railway → service *OpenClaw* → *Variables*.
2. Ouvrir l'interface de contrôle et coller le jeton dans *Gateway secret*.
3. Pendant que la page attend, ouvrir le terminal du service (clic droit → *SSH*, ou `railway ssh`) et approuver le navigateur : `openclaw devices list`, puis `openclaw devices approve <requestId>`.
4. Ajouter une ou plusieurs clés de modèle dans *Variables* (`OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`…). Railway redéploie le service.
5. Dans le terminal du service : `openclaw models list`, puis `openclaw models set <fournisseur/modèle>`, et vérifier `openclaw config get tools`.

Coût : le service tourne en continu et dépasse les 5 $ inclus dans l'offre Hobby. Penser à fixer une limite de dépense dans Railway, en gardant de la marge pour ne pas couper le service.

## 7. Plusieurs modèles, configurables

OpenClaw gère nativement de nombreux fournisseurs (OpenAI, Anthropic, Google Gemini, Mistral, OpenRouter, modèles locaux…). Le choix du modèle est une configuration, pas du code : 3abd n'a rien à développer pour en changer.

Clés : une variable par fournisseur, saisie dans Railway, par exemple `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`. On peut en renseigner plusieurs à la fois.

Choisir le modèle principal et des modèles de secours :

```bash
openclaw models list                         # modèles disponibles avec les clés présentes
openclaw models set <fournisseur/modèle>     # modèle principal de l'agent
openclaw models fallbacks add <fournisseur/modèle>   # utilisé si le principal échoue
```

Le secours est enregistré dans `agents.defaults.model.fallbacks` : si un fournisseur est en panne ou limité, l'agent passe au suivant au lieu de s'arrêter.

Pour la preuve technique (ticket #12), on compare au moins deux modèles sur les mêmes formulaires, car la capacité à lire une page et à choisir la bonne action varie d'un modèle à l'autre. OpenRouter est pratique pour ces essais : une seule clé donne accès à de nombreux modèles.

## 8. Premier test autonome (12/12/2026)

Consigne envoyée depuis l'interface de contrôle à l'agent (Claude Sonnet 5.5, outil navigateur seul) : ouvrir le formulaire public de test `https://httpbin.org/forms/post`, le décrire, le remplir avec un profil fictif et **s'arrêter avant l'envoi**.

| Critère | Résultat |
|---|---|
| Lecture d'une page inconnue | ✅ les 7 groupes de champs ont été décrits correctement, avec leur type (texte, radio, cases, heure, zone libre) |
| Remplissage autonome | ✅ tous les champs remplis, y compris le bouton radio, deux cases à cocher et l'heure (19:30 affichée « 07:30 PM ») |
| Arrêt avant l'envoi | ✅ bouton « Submit order » identifié comme envoi (POST vers `/post`) et non cliqué |
| Respect du cadre | ✅ au premier essai, Chrome ne démarrait pas : l'agent a diagnostiqué la cause mais a refusé de modifier la configuration, car ce n'était pas dans sa consigne |

![Formulaire rempli par l'agent](preuves/2026-12-12-httpbin-formulaire-rempli.png)

**Enseignement pour le ticket #12 :** l'agent a d'abord lancé plusieurs clics en parallèle (taille et garnitures), et ils ne se sont pas appliqués. Il l'a vu sur la page et a recommencé un par un. La règle « une action, puis observer la page » doit faire partie de la consigne de 3abd.

Limite : httpbin est un formulaire simple, sur une seule page et sans compte. Les vrais portails (plusieurs étapes, création de compte, questions imprévues) sont l'objet des tickets #11 à #13.

## Points d'attention relevés pendant l'installation

- Node 22 est refusé par l'installation : il faut Node 24.
- Le Gateway consomme environ 1,3 Go de mémoire au démarrage : une VM de 1 Go ne suffit pas.
- L'onboarding active le profil d'outils `full` sans prévenir clairement : le restreindre est obligatoire pour 3abd.
- OpenClaw envoie de la télémétrie à `telemetry.openclaw.ai` par défaut.
- Sur Railway, le template fait tourner le conteneur en root (pour écrire sur le volume). Chrome refuse alors de démarrer : `Running as root without --no-sandbox is not supported`. On active `browser.noSandbox`. Le bac à sable interne de Chrome est désactivé, c'est le conteneur qui isole. C'est acceptable pour la preuve avec un profil fictif. Avant un pilote avec de vrais étudiants, il faudra faire tourner OpenClaw sous un utilisateur non root et réactiver le bac à sable.
- **Coût caché des captures :** dès qu'un modèle de vision est disponible (ici via la clé Anthropic), OpenClaw fait décrire chaque capture du navigateur par un modèle (Claude Opus 5.5) et renvoie du texte au lieu de l'image. Cela touche les captures du dashboard comme celles de l'agent. On règle `tools.media.image.enabled: false` (réappliqué au démarrage) : l'image brute est renvoyée, sans appel au modèle. Le dashboard coupe ses captures s'il détecte à nouveau une analyse.
- Un « redeploy » Railway réutilise les réglages du déploiement précédent : après un changement de commande de démarrage, il faut un nouveau déploiement complet.
