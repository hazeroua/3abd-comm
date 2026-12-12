# Architecture et technologies envisagées

Ce schéma décrit les responsabilités visées. Les composants de production seront choisis après les tests du parcours ; aucun choix de framework ne doit masquer un problème de processus.

```mermaid
flowchart LR
  E[Étudiant] --> TG[Bot Telegram]
  E --> UI[Dashboard web]
  TG --> API[3abd : API et orchestration]
  UI --> API
  API --> DB[(PostgreSQL : états, offres, versions)]
  API --> FS[(Stockage privé : CV, reçus)]
  API --> Q[File de tâches]
  Q --> VE[Agent de veille]
  Q --> PREP[Agent de préparation]
  Q --> NAV[Worker navigateur par frontière de confiance]
  VE --> API
  PREP --> API
  NAV --> OC[Gateway OpenClaw]
  OC --> BR[Navigateur isolé]
  BR --> PORTAIL[Portail compatible]
  NAV --> API
```

## Rôles techniques

| Composant | Rôle |
|---|---|
| Telegram Bot API | Envoi des offres, réception du choix Postuler, alertes. |
| Dashboard web | Configuration, revue, reprise et suivi. |
| API 3abd | Identité, permissions, versions, règles d'envoi, états et preuves. |
| Agent de veille | Collecte sur des sources autorisées, normalisation, classement, déduplication. |
| Agent de préparation | CV adapté, lettre, e-mail et réponses fondés sur des faits validés. |
| OpenClaw | Décision de navigation à partir de la page observée, dans un navigateur géré. |
| Navigateur / Playwright | Exécution des actions décidées par l'agent ; Playwright ne définit pas la séquence de clics propre à chaque site. |
| PostgreSQL et stockage privé | Historique durable et documents exacts, séparés des messages Telegram. |
| File de tâches | Reprises, limites de concurrence et livraison fiable des événements. |

## Frontières de contrôle

3abd décide si une action d'envoi est autorisée. Un simple prompt demandant à OpenClaw de s'arrêter ne suffit pas : une action ambiguë sur un portail peut elle-même soumettre le formulaire. Le worker doit empêcher les actions finales non autorisées lorsque cela est techniquement possible. Si le comportement du portail ne permet pas cette garantie, 3abd prépare le dossier et demande à l'étudiant d'effectuer le geste final.

Les annonces et les pages sont des données non fiables. Elles ne peuvent pas changer les règles de validation ni demander à l'agent d'exfiltrer des documents. Les jetons et sessions ne figurent pas dans les traces visibles. Une session navigateur ne doit pas être partagée entre étudiants ; le dimensionnement et la forme exacte d'isolation OpenClaw sont à valider avant le pilote multiutilisateur.

## État actuel et décisions différées

Le prototype local utilise Node.js, Telegram Bot API, des flux RSS/Atom, OpenClaw Gateway, OpenAI Responses API et des fichiers JSON. Ses tests utilisent un faux Gateway. Il n'existe pas encore de preuve de fonctionnement sur un vrai portail avec OpenClaw installé. Le framework du dashboard, l'API définitive, le stockage des pièces et le système de tâches seront fixés après la preuve du parcours. PostgreSQL et un stockage privé sont la cible pour des comptes multiples ; les fichiers JSON ne conviennent pas comme historique durable du pilote.
