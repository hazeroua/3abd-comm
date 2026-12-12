# Parcours du premier MVP

## Une candidature lancée depuis le dashboard

L'étudiant colle le lien d'une offre dans **Nouvelle candidature** et appuie sur **Préparer ma candidature**. Ce geste autorise les agents à lire l'offre, préparer le dossier et naviguer ; il n'autorise ni la création d'un compte à son nom, ni l'envoi de la candidature. Ces deux gestes ont leurs propres autorisations. 3abd reconnaît une offre déjà traitée et montre le dossier existant avant de créer quoi que ce soit.

```mermaid
flowchart TD
  A[Dashboard : lien de l'offre] --> B[Lire l'offre et vérifier le portail]
  B --> C[Créer un dossier et figer le profil et les modèles]
  C --> D[Agents : CV et lettre adaptés aux faits réels]
  C --> E[OpenClaw : observer le navigateur et agir]
  E --> F{Compte requis ?}
  F -- Oui --> G[Étudiant fournit les identifiants du portail et autorise la création si besoin]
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

## Contrat de chaque étape

| Étape / état | Ce que font les agents | Ce que voit ou fait l'étudiant | Condition pour avancer |
|---|---|---|---|
| **Nouvelle candidature** | Aucun agent n'agit encore sur l'offre. | Colle le lien et appuie sur **Préparer ma candidature**. | Lien utilisable et absence de dossier déjà actif ou terminé pour cette offre. |
| **Analyse de l'offre** | Lisent l'annonce, identifient le poste, l'entreprise, le portail et les pièces demandées. | Voit l'offre reconnue et l'étape en cours. | Offre accessible, portail autorisé pour le pilote et candidature encore ouverte. |
| **En préparation** | Préparent le CV et la lettre depuis les faits et modèles validés ; peuvent demander des précisions. | Suit les versions proposées et répond aux questions factuelles. | Les éléments nécessaires sont connus ; aucun fait n'a été inventé. |
| **Navigation en cours** | OpenClaw observe le site, décide une action, l'exécute et vérifie le résultat. | Voit la progression et les blocages dans le dashboard. | Chaque action reste dans le périmètre autorisé ; le formulaire n'est pas soumis. |
| **Compte requis** | Repèrent création ou connexion nécessaire, puis attendent. | Indique l'e-mail et le mot de passe du **portail** ; autorise explicitement la création d'un compte nouveau ou demande la connexion à un compte existant. | Identifiants fournis, action autorisée et chemin de création/connexion compatible. |
| **Vérification requise** | S'arrêtent en conservant le dossier et la session si possible. | Ouvre l'e-mail de confirmation, saisit un code, résout un CAPTCHA ou accepte lui-même des conditions si nécessaire. | Vérification terminée ; la session reprend sur l'état observé, ou bascule vers le parcours manuel. |
| **À relire** | Figent le CV, la lettre, les réponses, les autres pièces et le destinataire connus. | Corrige ou appuie sur **Valider ce dossier** après avoir vu l'ensemble exact. | Approbation explicite liée à cette version précise du dossier. |
| **Prêt à envoyer** | Vérifient que dossier, portail et destinataire sont inchangés et que la dernière action est contrôlable. | Voit « Envoi en cours » ou l'instruction de faire le geste final. | Tous les contrôles passent ; sinon retour à la revue ou envoi manuel. |
| **Après envoi** | Effectuent une seule soumission autorisée et recherchent une preuve liée à cette offre. | Voit **Confirmé** avec reçu, ou **Envoi incertain** avec consigne de vérification. | Aucun deuxième envoi automatique après une tentative potentiellement partie. |

La préparation du CV et la navigation peuvent avancer en parallèle. Le dossier n'atteint **À relire** que lorsque les deux ont fourni le contenu exact à vérifier. Si une réponse manque, le dossier passe à **Action requise** et revient à l'étape interrompue après la réponse.

## Trois autorisations distinctes

1. **Préparer ma candidature** : lecture de l'offre, préparation des documents et navigation sans effet final sur la candidature.
2. **Créer ce compte** : si le portail l'exige, l'étudiant voit le nom du portail et l'e-mail choisi, fournit ou génère un mot de passe propre à ce portail et autorise la création du compte. Pour un compte existant, il choisit **Se connecter**. L'agent ne valide pas à sa place une déclaration personnelle ou des conditions qu'il doit accepter lui-même.
3. **Valider ce dossier** : autorise une seule tentative d'envoi pour l'offre, le portail, le destinataire, les réponses et les fichiers exacts affichés. L'accord devient caduc si l'un de ces éléments change. L'autorisation de créer un compte n'autorise jamais l'envoi du dossier.

Ces règles décrivent le processus cible. La possibilité de bloquer techniquement toute soumission involontaire par un bouton ambigu devra être prouvée au jalon technique ; sans cette preuve, le dernier geste reste manuel.

## Activité visible pendant le travail

Le dashboard montre ce que fait OpenClaw : étape en cours, page ou portail consulté, dernière action, résultat observé et prochaine action. Une vue du navigateur ou des captures récentes permettent de comprendre les blocages. Les données sensibles, notamment les mots de passe et les codes de vérification, sont masquées. « En cours » ne doit jamais couvrir une tâche bloquée sans explication.

OpenClaw choisit chaque action à partir de la page actuelle, puis observe le résultat. Il n'exécute pas un scénario de clics préécrit pour chaque portail. Le contenu d'une annonce ou d'une page ne peut pas modifier les règles de 3abd.

## Création de compte et connexion

Lorsque le portail exige un compte, 3abd explique pourquoi et demande l'adresse e-mail à utiliser et, si nécessaire, un mot de passe **pour ce portail** dans le dashboard. L'étudiant choisit **Créer ce compte** ou **Se connecter** après avoir vu le portail concerné. Il peut choisir son mot de passe ; 3abd devrait aussi proposer d'en générer un unique. Ce champ ne demande jamais le mot de passe de la boîte mail. Le secret doit être transmis au navigateur sans être ajouté au contexte du modèle, aux captures ou aux journaux ; sa conservation éventuelle doit être chiffrée et explicitée.

OpenClaw peut remplir la création de compte ou la connexion si le portail le permet. Si un lien de confirmation par e-mail, un code, un CAPTCHA ou l'acceptation personnelle de conditions est nécessaire, le dossier s'arrête sur une instruction précise. La reprise de cette même session doit être démontrée ; sinon l'étudiant poursuit manuellement.

| Blocage | Message et action demandée | Reprise prévue |
|---|---|---|
| Fait absent ou réponse inconnue | « Quelle est ta date de disponibilité ? » ou question équivalente, avec le champ concerné. | L'étudiant confirme la réponse ; l'agent reprend et réaffiche cette réponse lors de la revue. |
| Compte portail nécessaire | Nom du portail, e-mail utilisé, choix création ou connexion. | Après autorisation, OpenClaw crée le compte ou se connecte et observe la page suivante. |
| E-mail de confirmation ou code | Indiquer où récupérer le message et comment confirmer, sans demander le mot de passe de la boîte mail. | Reprendre la même session après confirmation ; si impossible, guider l'étudiant sur le portail. |
| CAPTCHA ou conditions personnelles | Montrer la page ou ouvrir la reprise manuelle à l'endroit concerné. | L'étudiant accomplit le geste ; OpenClaw observe le nouvel état avant de continuer. |
| Portail qui change le formulaire après validation | Dire quel champ, document ou destinataire a changé. | Refaire la revue et demander une nouvelle validation. |
| Session perdue ou portail non automatisable | Expliquer ce qui est déjà préparé et fournir le dossier exact. | L'étudiant termine manuellement ; 3abd ne marque confirmé que sur preuve. |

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

Un écran disparu, un bouton désactivé ou l'absence d'erreur ne constituent pas à eux seuls une preuve d'envoi. Une référence de candidature ou une confirmation explicite liée à l'offre peut justifier **Confirmé** ; un e-mail de réception peut aussi servir s'il est relié sans ambiguïté au dossier. Si 3abd ne peut pas établir ce lien, le statut reste **Envoi incertain**. Une déclaration de l'étudiant « je l'ai envoyé » est conservée comme déclaration, pas comme preuve automatique du portail. La preuve et la version exacte du dossier restent consultables dans le dashboard.

## Cas qui ne doivent pas créer une deuxième candidature

- **Même lien relancé :** retrouver le dossier existant et son statut. Si l'étudiant veut réellement recommencer, lui montrer pourquoi le premier dossier existe et demander une décision distincte ; jamais de soumission implicite.
- **Offre semblable :** deux postes différents dans la même entreprise restent deux offres. Un lien normalisé identique, un identifiant de poste identique ou un dossier déjà lié à l'annonce déclenchent une vérification avant création.
- **Offre inaccessible, expirée ou portail exclu :** afficher la raison et conserver le lien pour suivi. Aucun compte n'est créé et aucune soumission n'est tentée.
- **Redémarrage après clic final :** reprendre l'état **Envoi incertain** tant qu'une preuve n'a pas été retrouvée. Ne jamais interpréter l'absence de reçu en mémoire comme une autorisation de recliquer.
- **Formulaire modifié avant le clic final :** annuler la validation, montrer la différence et repasser par **À relire**.

## Règle de l'envoi manuel

Si le dernier clic ne peut pas être contrôlé, 3abd livre le CV, la lettre et les réponses approuvés, puis indique exactement ce que l'étudiant doit faire sur le portail. Le dossier passe à **Action requise**. Après son geste, 3abd demande un reçu ou observe une confirmation si la même session est encore accessible. Sans preuve, le statut affiché est **Envoi incertain**, jamais **Confirmé** par supposition.

## Extension ultérieure

La veille d'offres et Telegram pourront proposer des liens à l'étudiant et déclencher le même dossier. Ils ne changent pas la préparation, la revue, la validation ni les règles d'envoi du premier MVP.
