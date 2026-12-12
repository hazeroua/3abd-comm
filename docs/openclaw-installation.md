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
| **Décisions prises par le modèle** (l'agent choisit lui-même où cliquer) | ⏳ nécessite une clé de modèle |
| **Installation durable** sur la machine qui servira aux essais | ⏳ machine à choisir |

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

## Points d'attention relevés pendant l'installation

- Node 22 est refusé par l'installation : il faut Node 24.
- Le Gateway consomme environ 1,3 Go de mémoire au démarrage : une VM de 1 Go ne suffit pas.
- L'onboarding active le profil d'outils `full` sans prévenir clairement : le restreindre est obligatoire pour 3abd.
- OpenClaw envoie de la télémétrie à `telemetry.openclaw.ai` par défaut.
