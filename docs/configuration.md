# Configuration progressive

La configuration est un espace de travail durable. L'étudiant peut y revenir sur plusieurs jours, corriger une proposition et créer de nouvelles versions au fur et à mesure des candidatures. Les agents font le travail de rédaction ; l'étudiant confirme les faits et les modèles qui le représentent.

```mermaid
stateDiagram-v2
  [*] --> Brouillon
  Brouillon --> Proposition: l'agent propose
  Proposition --> Brouillon: retour de l'étudiant
  Proposition --> Valide: validation
  Valide --> Revision: nouvelle information ou préférence
  Revision --> Proposition
  Valide --> Utilise: candidature lancée
  Utilise --> Valide: version historique conservée
```

## Les quatre éléments

| Élément | Allers-retours prévus | Condition d'utilisation |
|---|---|---|
| Profil factuel | Études, expériences, compétences réelles, langues, mobilité, dates, rythme d'alternance et types de postes visés. L'agent relève les manques ; l'étudiant corrige. | Les faits employés sont confirmés. |
| CV de référence | Import d'un CV ou création depuis le profil ; propositions de structure et de formulation ; aperçu du rendu ; corrections successives. | Une version est approuvée. |
| Modèle de lettre | L'étudiant apporte une bibliothèque d'exemples ; les lettres IA et les retours restent consultables. Les retours durables nourrissent un prompt global Markdown modifiable, avec journal de toutes les versions et analyse de l'évolution. Voir [Lettres de motivation](lettres-de-motivation.md). | Le modèle est approuvé avant une lettre automatique ; chaque lettre est relue avant l'envoi. |
| Modèle d'e-mail | Même travail, séparé de la lettre, pour le message d'accompagnement. | Le modèle est approuvé avant un e-mail automatique. |

Chaque élément a un brouillon, une proposition à relire et des versions validées. Les retours restent visibles pour que l'agent puisse suivre les préférences exprimées. Une nouvelle version n'écrase jamais celle utilisée dans un dossier précédent.

## Valeur avant la fin de la configuration

L'étudiant peut lancer une offre depuis le dashboard avant que toute la configuration soit terminée. 3abd lui demande les faits et modèles nécessaires au dossier ; la soumission attend leur validation. Le CV et la lettre se construisent en plusieurs passes durant cette première candidature, puis peuvent évoluer pour les suivantes. La veille et les propositions d'offres viendront après le premier MVP.

Une question factuelle apparue pendant une candidature peut enrichir le profil **après confirmation**. Les dossiers déjà préparés restent liés à leurs anciennes versions ; l'étudiant peut demander leur mise à jour et les relire à nouveau.

## Adaptation du CV à une offre

L'agent choisit les expériences et compétences réelles les plus utiles, change l'ordre et reformule sans inventer. Il montre les différences entre le CV de référence et le CV proposé. Si une version adaptée convient déjà, il peut la réutiliser. Le PDF final et son contenu restent attachés au dossier pour montrer ce qui a été approuvé puis transmis.
