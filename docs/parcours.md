# Parcours de candidature

## Chemin principal

```mermaid
flowchart TD
  C[Configuration progressive] --> V[Veille et qualification des offres]
  V --> D{Offre pertinente et inédite ?}
  D -- Non --> V
  D -- Oui --> T[Proposition Telegram avec raison du choix]
  T --> X{Choix de l'étudiant}
  X -- Ignorer --> I[Offre marquée ignorée]
  X -- Postuler --> F[Créer un dossier et figer les versions]
  F --> P[Préparer CV, lettre, e-mail et réponses]
  P --> N[OpenClaw observe et remplit le portail compatible]
  N --> B{Blocage ou question ?}
  B -- Oui --> A[Action précise demandée à l'étudiant]
  A --> N
  B -- Non --> R[Revue de l'offre, des réponses et fichiers exacts]
  R --> H{Validation de l'étudiant ?}
  H -- Corrections --> P
  H -- Oui --> G{Envoi contrôlable et dossier inchangé ?}
  G -- Non --> M[Reprise ou envoi manuel guidé]
  G -- Oui --> E[Une seule soumission]
  E --> Q{Preuve observée ?}
  Q -- Oui --> OK[Confirmé : reçu conservé]
  Q -- Non --> U[Envoi incertain : sans renvoi]
  I --> DASH[Dashboard]
  M --> DASH
  OK --> DASH
  U --> DASH
```

## Ce que signifie « Postuler »

L'agent de veille envoie une fiche courte : poste, entreprise, lieu, contrat, une raison concrète de la recommandation, lien de l'offre et bouton **Postuler**. Le lien est déjà connu de 3abd ; l'étudiant n'a pas à le recopier. Le bouton ouvre un dossier et autorise sa préparation. Il **ne vaut pas validation de l'envoi final**.

La veille garde une identité d'offre persistante à partir de la source, de l'URL normalisée et, si disponibles, du poste, de l'entreprise et du lieu. Elle évite deux notifications pour le même poste tout en laissant distinguer deux postes proches. Si l'offre a disparu ou ne correspond plus, le dossier l'indique.

## Préparation et revue

Au lancement, 3abd fige les versions du profil et des modèles approuvés. L'agent peut réutiliser un CV adapté déjà validé si l'offre le justifie, ou proposer une nouvelle version fondée sur les faits confirmés. Il prépare une lettre et un e-mail selon les modèles personnels de l'étudiant et les demandes du portail.

La revue montre l'offre et le destinataire, les réponses saisies, les pièces jointes, le CV exact avec un aperçu des changements, et la lettre ou l'e-mail exacts. L'étudiant peut corriger puis valider. Une nouvelle version du formulaire, du document ou du destinataire après validation annule cette validation.

## Navigation et blocages

OpenClaw ouvre la page dans une session de navigateur isolée. Il observe la page, choisit l'action suivante, l'exécute et observe le nouvel état. Une question placée dans un champ inattendu doit être comprise à partir de son libellé et du contexte, sans script propre au portail. Le contenu d'une annonce ou d'une page ne donne jamais d'instructions à l'agent sur les règles de 3abd.

Si une réponse n'est pas connue, si une connexion ou une vérification est demandée, ou si le portail ne permet pas une soumission contrôlée, le dossier passe à **action requise**. L'alerte dit exactement quoi faire et où reprendre. Le mode de reprise doit être testé avec un étudiant sur une session distante ; si la reprise n'est pas fiable, le parcours bascule vers un envoi manuel guidé.

## Statuts compréhensibles

| Statut | Sens affiché | Prochaine action |
|---|---|---|
| À préparer | L'offre a été choisie ; le dossier n'est pas prêt. | 3abd prépare ou demande un élément. |
| En cours | L'agent travaille sur le dossier ou le formulaire. | Attendre une notification. |
| À relire | Le contenu exact est disponible. | Corriger ou valider. |
| Action requise | Une question, une connexion, une vérification ou un geste manuel bloque la suite. | Suivre une consigne précise. |
| Confirmé | Une preuve de dépôt liée à cette offre a été conservée. | Consulter le reçu. |
| Envoi incertain | L'envoi a pu partir, sans preuve suffisante. | Vérifier sur le portail ou dans l'e-mail ; aucun renvoi automatique. |
| Échec | Une étape a échoué avant tout envoi possible. | Corriger ou relancer si cela est sûr. |

Un écran qui disparaît, un bouton désactivé ou l'absence d'erreur ne constituent pas à eux seuls une preuve d'envoi. Le dossier garde les événements utiles et la pièce observée, sans exposer de secrets dans les journaux.
