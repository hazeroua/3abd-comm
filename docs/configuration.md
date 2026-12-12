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
| Modèle de lettre | L'étudiant apporte son texte ou ses consignes de ton ; l'agent produit des exemples pour plusieurs offres ; l'étudiant affine jusqu'à obtenir son modèle. | Le modèle est approuvé avant une lettre automatique. |
| Modèle d'e-mail | Même travail, séparé de la lettre, pour le message d'accompagnement. | Le modèle est approuvé avant un e-mail automatique. |

Chaque élément a un brouillon, une proposition à relire et des versions validées. Les retours restent visibles pour que l'agent puisse suivre les préférences exprimées. Une nouvelle version n'écrase jamais celle utilisée dans un dossier précédent.

## Valeur avant la fin de la configuration

La veille et les premières propositions d'offres peuvent démarrer dès que les préférences minimales sont connues : famille de métiers, stage ou alternance, localisation, dates et mobilité. Le dépôt d'une candidature attend les faits nécessaires et un CV validé. Une lettre ou un e-mail se travaille lorsque l'offre l'exige ou lorsque l'étudiant souhaite améliorer son modèle.

Une question factuelle apparue pendant une candidature peut enrichir le profil **après confirmation**. Les dossiers déjà préparés restent liés à leurs anciennes versions ; l'étudiant peut demander leur mise à jour et les relire à nouveau.

## Adaptation du CV à une offre

L'agent choisit les expériences et compétences réelles les plus utiles, change l'ordre et reformule sans inventer. Il montre les différences entre le CV de référence et le CV proposé. Si une version adaptée convient déjà, il peut la réutiliser. Le PDF final et son contenu restent attachés au dossier pour montrer ce qui a été approuvé puis transmis.
