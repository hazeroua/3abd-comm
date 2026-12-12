# Jalon 1 — Maquettes du lancement et du suivi des agents

Ces maquettes de basse fidélité décrivent **l'entrée et le suivi** du premier MVP. Elles montrent un stage fictif d'assistant marketing chez « Nova Conseil ». Les liens entre écrans permettent de parcourir le scénario dans GitHub. Le parcours se poursuit dans les [maquettes de la revue et du résultat](maquettes-revue-resultat.md).

## Parcourir les écrans

[A. Coller l'offre](#a-coller-loffre) → [B. Vérifier l'offre](#b-vérifier-loffre) → [C. Suivre les agents](#c-suivre-les-agents) → [D. Créer un compte](#d-créer-un-compte) → [E. Vérifier l'adresse](#e-vérifier-ladresse) → [F. Reprise](#f-reprise).

Depuis A, un lien illisible mène à [G. Offre inaccessible](#g-offre-inaccessible). Depuis C ou F, une session interrompue mène à [H. Agent arrêté](#h-agent-arrêté).

```mermaid
flowchart LR
  A[Offre collée] --> B[Offre reconnue]
  A --> G[Offre inaccessible]
  B --> C[Agents au travail]
  C --> D[Compte requis]
  D --> E[Vérification requise]
  E --> F[Reprise du même dossier]
  C --> H[Agent arrêté]
  F --> H
  F --> R[À relire : maquettes de la revue]
```

## A. Coller l'offre

```text
┌──────────────────────────────────────────────────────────────┐
│ 3abd                         Nouvelle candidature  Mes dossiers│
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  Postuler à une offre                                         │
│  Colle le lien de l'annonce. On te montrera l'offre reconnue │
│  avant de commencer.                                          │
│                                                              │
│  Lien de l'offre                                              │
│  [ https://recrutement.example/offre/123                 ]     │
│                                                              │
│  [ Voir l'offre ]                                             │
│                                                              │
│  Tes candidatures récentes                         Voir tout  │
│  Assistant commercial · En préparation                       │
└──────────────────────────────────────────────────────────────┘
```

**Action :** `Voir l'offre` lit le lien et passe à [B](#b-vérifier-loffre). Si la page ne peut pas être lue, passer à [G](#g-offre-inaccessible). Durant la lecture, remplacer le bouton par « Lecture de l'offre… » et conserver le lien visible ; aucun dossier n'est encore envoyé.

## B. Vérifier l'offre

```text
┌──────────────────────────────────────────────────────────────┐
│ Nouvelle candidature                                         │
├──────────────────────────────────────────────────────────────┤
│  Offre trouvée                                                │
│  Assistant marketing · Stage                                  │
│  Nova Conseil · Paris · Début : septembre                     │
│  Site de candidature : recrutement.example                   │
│  [ Ouvrir l'annonce ]                                         │
│                                                              │
│  Est-ce bien l'offre que tu veux traiter ?                   │
│  [ Préparer ma candidature ]    [ Changer de lien ]           │
│                                                              │
│  La préparation crée un dossier et laisse les agents lire,  │
│  rédiger et remplir. Elle n'envoie pas ta candidature.       │
└──────────────────────────────────────────────────────────────┘
```

**Action :** `Préparer ma candidature` crée ou retrouve un dossier et mène à [C](#c-suivre-les-agents). Si cette offre a déjà un dossier, afficher « Cette offre est déjà dans Mes candidatures » avec `Voir ce dossier` ; ne pas créer un doublon. Le poste, l'entreprise ou le site sont-ils incorrects ? `Changer de lien` revient à [A](#a-coller-loffre).

## C. Suivre les agents

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil             En cours      │
│ Étape actuelle : OpenClaw remplit le formulaire              │
├──────────────────────────────────────────────────────────────┤
│  Dossier                                                     │
│  ✓ Offre lue    ◌ CV en préparation    ◌ Lettre en préparation│
│  ◌ Portail en cours                                          │
│                                                              │
│  Navigateur OpenClaw                  [ Voir en grand ]       │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ recrutement.example / candidature                    │  │
│  │ [Vue actualisée après une action, données masquées]    │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                              │
│  Ce que l'agent vient de faire                               │
│  10:42  A ouvert la page de candidature.                     │
│  10:43  A rempli les coordonnées. Le formulaire demande     │
│         maintenant un compte.                                │
│                                                              │
│  Prochaine étape : te demander l'accès au portail.           │
└──────────────────────────────────────────────────────────────┘
```

Chaque entrée d'activité montre **action → changement observé**. Le badge reste `En cours` uniquement pendant qu'une tâche avance. Quand le portail demande un compte, l'écran passe à [D](#d-créer-un-compte) avec `Action requise` bien visible. Si la session s'interrompt, passer à [H](#h-agent-arrêté). Quand les documents et le formulaire sont prêts, passer aux [écrans À relire](maquettes-revue-resultat.md#i-à-relire).

La vue du navigateur doit être suffisamment récente pour expliquer l'étape affichée. Les champs secrets, codes et éléments sensibles sont masqués dans la vue et dans l'activité. La possibilité d'une vue réellement en direct sera vérifiée au jalon technique ; ces maquettes n'en supposent pas la faisabilité acquise.

## D. Créer un compte

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil        Action requise     │
├──────────────────────────────────────────────────────────────┤
│  Ce site demande un compte pour continuer.                   │
│  Portail : recrutement.example                               │
│                                                              │
│  (●) Créer un compte     ( ) J'ai déjà un compte              │
│                                                              │
│  Adresse e-mail à utiliser sur ce portail                    │
│  [ etudiant@example.com                                 ]     │
│  Mot de passe pour CE portail                                │
│  [ •••••••••••••••                                       ]     │
│  [ Générer un mot de passe ]                                  │
│                                                              │
│  Ne saisis pas le mot de passe de ta boîte mail.             │
│  Garde ce mot de passe pour revenir sur le portail.          │
│  [ Autoriser la création de ce compte ]                       │
│  [ Revenir au dossier ]                                      │
└──────────────────────────────────────────────────────────────┘
```

**Action :** le choix `J'ai déjà un compte` change le bouton en `Se connecter à ce portail` et demande les identifiants de ce compte. La création est une autorisation distincte de l'envoi de candidature. Après la création ou la connexion, OpenClaw observe le nouvel état et retourne à [C](#c-suivre-les-agents), ou passe à [E](#e-vérifier-ladresse) si une confirmation est demandée. Le mot de passe ne réapparaît jamais dans la chronologie ni dans une capture.

## E. Vérifier l'adresse

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil        Action requise     │
├──────────────────────────────────────────────────────────────┤
│  Vérifie ton adresse e-mail pour continuer.                  │
│                                                              │
│  Le portail recrutement.example a envoyé un message à       │
│  etudiant@example.com. Ouvre ce message et confirme         │
│  ton adresse.                                                │
│                                                              │
│  [ J'ai confirmé mon adresse ]                               │
│  [ Je n'ai pas reçu le message ]                             │
│                                                              │
│  Ton dossier est conservé. Aucune candidature n'a été       │
│  envoyée à ce stade.                                         │
└──────────────────────────────────────────────────────────────┘
```

**Action :** `J'ai confirmé mon adresse` demande à OpenClaw de regarder à nouveau **la même session**, puis mène à [F](#f-reprise) si la vérification est visible. Si elle ne l'est pas, rester ici avec « Le site attend encore la confirmation » et une aide concrète. `Je n'ai pas reçu le message` montre les options disponibles sur le portail, sans promettre qu'un nouveau message peut toujours être envoyé. Pour un CAPTCHA ou des conditions personnelles, la même structure montre le geste à faire dans la session du portail ; l'accès à cette session doit être validé au jalon technique.

## F. Reprise

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil             En cours      │
├──────────────────────────────────────────────────────────────┤
│  Adresse confirmée. OpenClaw a repris le formulaire.         │
│                                                              │
│  ✓ Compte créé     ✓ Adresse confirmée                       │
│  ◌ Formulaire en cours    ◌ Documents en préparation          │
│                                                              │
│  10:58  A retrouvé la page de candidature.                  │
│  10:59  A ajouté l'expérience de stage. Le site demande     │
│         maintenant une pièce jointe.                        │
│                                                              │
│  Prochaine étape : joindre le CV préparé.                    │
└──────────────────────────────────────────────────────────────┘
```

Si la session n'est plus disponible, passer à [H](#h-agent-arrêté) et expliquer la reprise manuelle. Quand le CV, la lettre et les réponses sont stables, le dossier passe aux [écrans À relire](maquettes-revue-resultat.md#i-à-relire).

## G. Offre inaccessible

```text
┌──────────────────────────────────────────────────────────────┐
│ Nouvelle candidature                                         │
├──────────────────────────────────────────────────────────────┤
│  Impossible de lire cette offre.                             │
│  Le lien ne répond pas ou l'annonce n'est plus accessible.   │
│                                                              │
│  [ Corriger le lien ]     [ Ouvrir l'annonce ]                 │
│  Lien saisi : https://recrutement.example/offre/123          │
│                                                              │
│  Aucun compte n'a été créé et rien n'a été envoyé.           │
└──────────────────────────────────────────────────────────────┘
```

Ne pas transformer cet état en `En cours` silencieux. Le lien reste visible pour que l'étudiant puisse le corriger ou vérifier l'annonce lui-même. Si le portail est exclu du pilote, remplacer la cause par « Ce portail ne peut pas être traité automatiquement » et proposer le dossier manuel si possible.

## H. Agent arrêté

```text
┌──────────────────────────────────────────────────────────────┐
│ Assistant marketing · Nova Conseil        Action requise     │
├──────────────────────────────────────────────────────────────┤
│  OpenClaw s'est arrêté sur le portail.                       │
│  Le formulaire est conservé jusqu'à la dernière étape sûre. │
│  Dernière action : a ouvert la page des pièces jointes.      │
│                                                              │
│  [ Reprendre depuis cette étape ]                            │
│  [ Voir le dossier préparé ]                                 │
│                                                              │
│  Si la session ne peut pas être reprise, nous te guiderons   │
│  pour terminer sur le portail.                               │
└──────────────────────────────────────────────────────────────┘
```

`Reprendre depuis cette étape` n'est proposé que si la session et son état peuvent être vérifiés ; sinon afficher directement `Continuer manuellement`. Après reprise, OpenClaw observe la page avant toute nouvelle action. Une panne après un possible clic final suit **Envoi incertain** et ne propose jamais de nouveau clic.

## Version téléphone

La même information tient sur **une colonne** : titre et statut en haut, action à faire immédiatement après, puis progression, vue du navigateur repliable et deux dernières actions. Les boutons occupent la largeur utile. Le menu principal reste limité à Nouvelle candidature, À relire et Mes candidatures.

```text
┌──────────────────────────────┐
│ 3abd              Mes dossiers│
│ Assistant marketing          │
│ Nova Conseil  Action requise │
├──────────────────────────────┤
│ Vérifie ton adresse e-mail.  │
│ etudiant@example.com         │
│ [ J'ai confirmé mon adresse ]│
├──────────────────────────────┤
│ Progression                  │
│ ✓ Compte  ◌ Formulaire       │
│ [ Voir le navigateur ]       │
│ Dernière action :            │
│ Compte créé sur le portail.  │
└──────────────────────────────┘
```

## Règles communes aux maquettes

| Situation | Comportement affiché |
|---|---|
| Lecture ou action longue | Étape nommée, activité récente et possibilité de revenir plus tard au même dossier. |
| Question inconnue | Une question précise, liée au champ du portail, puis reprise après réponse confirmée. |
| Même offre déjà traitée | Lien vers le dossier existant ; aucune nouvelle tentative implicite. |
| Mot de passe ou code | Saisie dédiée, jamais dans l'activité ni dans une capture ; pas de mot de passe de boîte mail. |
| Action impossible à reprendre | Dossier préparé accessible et consigne de continuation manuelle. |
| Envoi possiblement effectué | Statut **Envoi incertain**, jamais un bouton « Réessayer l'envoi ». |

Le parcours se poursuit dans les [maquettes de la revue et du résultat](maquettes-revue-resultat.md). Les comportements réels d'OpenClaw, de la vue du navigateur et de la reprise doivent être éprouvés lors du jalon technique ; ce document est une maquette, pas une preuve d'implémentation.
