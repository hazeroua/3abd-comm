# Parcours du premier MVP

## Une candidature lancée depuis le dashboard

L'étudiant colle le lien d'une offre dans **Nouvelle candidature** et appuie sur **Préparer ma candidature**. Ce geste autorise les agents à lire l'offre, préparer le dossier et naviguer ; il n'autorise pas encore l'envoi. 3abd reconnaît une offre déjà traitée et montre le dossier existant avant de créer quoi que ce soit.

```mermaid
flowchart TD
  A[Dashboard : lien de l'offre] --> B[Lire l'offre et vérifier le portail]
  B --> C[Créer un dossier et figer le profil et les modèles]
  C --> D[Agents : CV et lettre adaptés aux faits réels]
  C --> E[OpenClaw : observer le navigateur et agir]
  E --> F{Compte requis ?}
  F -- Oui --> G[E-mail et mot de passe du portail fournis dans le dashboard]
  G --> H[OpenClaw crée le compte ou se connecte]
  H --> I{Vérification requise ?}
  I -- Oui --> J[Action précise de l'étudiant, puis reprise]
  I -- Non --> K[Remplir le formulaire]
  J --> K
  F -- Non --> K
  D --> L[Revue du CV et de la lettre exacts]
  K --> L
  L --> M{L'étudiant valide tout le dossier ?}
  M -- Corrections --> D
  M -- Oui --> N{Dossier inchangé et envoi contrôlable ?}
  N -- Non --> O[Revue ou geste final manuel]
  N -- Oui --> P[Une seule soumission]
  P --> Q{Preuve observée ?}
  Q -- Oui --> R[Confirmé : reçu conservé]
  Q -- Non --> S[Envoi incertain : aucun renvoi automatique]
```

## Activité visible pendant le travail

Le dashboard montre ce que fait OpenClaw : étape en cours, page ou portail consulté, dernière action, résultat observé et prochaine action. Une vue du navigateur ou des captures récentes permettent de comprendre les blocages. Les données sensibles, notamment les mots de passe et les codes de vérification, sont masquées. « En cours » ne doit jamais couvrir une tâche bloquée sans explication.

OpenClaw choisit chaque action à partir de la page actuelle, puis observe le résultat. Il n'exécute pas un scénario de clics préécrit pour chaque portail. Le contenu d'une annonce ou d'une page ne peut pas modifier les règles de 3abd.

## Création de compte et connexion

Lorsque le portail exige un compte, 3abd explique pourquoi et demande l'adresse e-mail à utiliser et, si nécessaire, un mot de passe **pour ce portail** dans le dashboard. L'étudiant peut choisir son mot de passe ; 3abd devrait aussi proposer d'en générer un unique. Ce champ ne demande jamais le mot de passe de la boîte mail. Le secret doit être transmis au navigateur sans être ajouté au contexte du modèle, aux captures ou aux journaux ; sa conservation éventuelle doit être chiffrée et explicitée.

OpenClaw peut remplir la création de compte ou la connexion si le portail le permet. Si un lien de confirmation par e-mail, un code, un CAPTCHA ou l'acceptation personnelle de conditions est nécessaire, le dossier s'arrête sur une instruction précise. La reprise de cette même session doit être démontrée ; sinon l'étudiant poursuit manuellement.

## Préparation et validation

Les agents produisent un CV adapté et une lettre de motivation à partir des faits confirmés et des modèles personnels approuvés. Ils peuvent réutiliser une version validée si elle convient. La revue affiche le poste, l'entreprise, le portail, les réponses du formulaire, le CV exact, la lettre exacte et tout autre fichier ou message qui sera transmis. Elle montre les changements du CV en langage courant.

L'étudiant peut demander des corrections en plusieurs passes. **Valider ce dossier** approuve l'ensemble qui partira, pas seulement le CV et la lettre. Un document, une réponse ou un destinataire modifié ensuite exige une nouvelle revue. Si le portail permet une soumission sous contrôle, 3abd envoie une fois. Si le bouton final est ambigu ou hors contrôle, l'étudiant fait le dernier geste.

## Statuts

| Statut | Sens affiché | Prochaine action |
|---|---|---|
| En préparation | Les agents lisent l'offre et préparent le dossier. | Suivre l'activité. |
| Navigation en cours | OpenClaw agit sur le portail. | Suivre l'activité. |
| Action requise | Une question, une connexion, une vérification ou un geste manuel bloque la suite. | Suivre une consigne précise. |
| À relire | Le contenu exact est disponible. | Corriger ou valider. |
| Confirmé | Une preuve de dépôt liée à cette offre a été conservée. | Consulter le reçu. |
| Envoi incertain | L'envoi a pu partir sans preuve suffisante. | Vérifier sur le portail ou dans l'e-mail ; aucun renvoi automatique. |
| Échec | Une étape a échoué avant tout envoi possible. | Corriger ou relancer si cela est sûr. |

Un écran disparu, un bouton désactivé ou l'absence d'erreur ne constituent pas à eux seuls une preuve d'envoi. La preuve et la version exacte du dossier restent consultables dans le dashboard.

## Extension ultérieure

La veille d'offres et Telegram pourront proposer des liens à l'étudiant et déclencher le même dossier. Ils ne changent pas la préparation, la revue, la validation ni les règles d'envoi du premier MVP.
