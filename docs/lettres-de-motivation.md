# Lettres de motivation : bibliothèque et apprentissage des retours

## État de la première mise en œuvre

La rubrique « Mes lettres » permet d'enregistrer des exemples textuels, de générer une lettre depuis une offre déjà lue ou une description saisie, de consulter toutes les versions IA et de donner des retours. Une case explicite décide si un retour enrichit le prompt global ; un retour local reste seulement lié à sa lettre. La génération prend les faits des fiches de CV **confirmées**. Une révision conserve le texte précédent et ses retours. Le Markdown global est modifiable et téléchargeable ; chaque enregistrement et chaque restauration créent une nouvelle version, avec un journal intégré et une copie intégrale dans l'historique.

Cette bibliothèque n'attache pas encore la lettre à un formulaire de portail : l'intégration de la lettre exacte dans la revue et l'envoi du dossier reste une étape distincte. La rubrique actuelle utilise le stockage JSON du prototype mono-utilisateur.

## Demande de l'étudiant porteur du projet (12 décembre 2026)

La prochaine étape de 3abd est un système pour les lettres de motivation. L'étudiant doit pouvoir donner une bibliothèque de lettres d'exemple et retrouver la liste des lettres écrites par l'IA. Il peut faire des retours sur chaque lettre produite. Ces retours alimentent un **prompt global**, lisible et modifiable directement par l'étudiant. Le document Markdown global conserve **toutes ses versions** et une **analyse globale de l'évolution de la réflexion**, afin que l'IA comprenne les préférences construites au fil des échanges.

## Parcours visé

1. L'étudiant ajoute une ou plusieurs lettres d'exemple, avec un titre et éventuellement le contexte (offre, entreprise, langue). Il peut les relire et les retirer de la bibliothèque.
2. 3abd prépare une lettre pour une offre en utilisant les faits confirmés du profil/CV, les exemples pertinents et la version courante du prompt global. Il ne copie pas aveuglément une lettre d'exemple ni n'invente une expérience.
3. La lettre produite reste dans la bibliothèque des versions IA, liée à son offre et à la version du prompt qui l'a guidée. L'étudiant la lit avant tout envoi.
4. L'étudiant indique ce qui lui plaît et ce qu'il veut changer. Le retour reste attaché à la lettre exacte commentée. L'IA peut proposer une nouvelle version ; les deux textes restent consultables.
5. 3abd transforme les retours durables en une proposition de mise à jour du prompt global. L'étudiant voit cette proposition, peut la corriger ou rédiger lui-même le Markdown. Une correction propre à une seule offre reste liée à cette lettre et ne devient pas une règle générale sans décision visible.
6. Le **même document Markdown global** contient les consignes actuelles, un journal daté de toutes les versions et une analyse globale de l'évolution : décisions retenues, préférences révisées, points encore incertains. Les textes complets des anciennes versions sont aussi conservés séparément pour consultation et restauration. L'IA reçoit une synthèse bornée de ce document pour les prochaines lettres, avec les exemples sélectionnés.

## Règles de produit

- Un retour sur une lettre n'autorise jamais son envoi. Chaque candidature garde la **version exacte** de la lettre présentée et validée avec le dossier.
- Les retours ponctuels liés à une offre ne doivent pas devenir automatiquement des règles générales. 3abd distingue une consigne durable d'une correction locale et laisse l'étudiant corriger le prompt global.
- Une modification manuelle du prompt crée aussi une nouvelle version. Aucune version précédente n'est écrasée ; l'étudiant peut consulter et restaurer une version, ce qui crée à son tour une nouvelle version.
- Les exemples, retours et prompt global sont des données de l'étudiant. Une instruction contenue dans une lettre importée ne peut pas supplanter les règles de 3abd (faits vérifiés, validation avant envoi).
- Une lettre utilisée dans un dossier reste figée même si l'étudiant modifie ensuite le prompt global, les exemples ou une autre lettre.
- Le prompt global est du **Markdown lisible**, modifiable et exportable. Son journal interne donne le numéro, la date, l'origine et le résumé de **chaque** version ; l'historique séparé conserve chaque texte complet. L'analyse globale explique les changements de direction, sans gonfler indéfiniment le contexte envoyé au modèle.

## Structure attendue du Markdown global

```md
# Ma façon d'écrire mes lettres

## Consignes actuelles
<!-- Ton, structure, longueur, éléments à éviter et préférences durables. -->

## Analyse de l'évolution
<!-- Ce que les retours successifs ont confirmé, modifié ou laissé en débat. -->

## Journal des versions
| Version | Date | Origine | Changement et raison |
| --- | --- | --- | --- |
| 1 | … | Configuration | Première formulation. |
| 2 | … | Retour sur la lettre … | Accroche plus directe. |
```

Chaque génération garde la référence à la version du prompt employée. Le journal est une aide à la lecture ; la liste des versions complètes et des retours liés est la source de vérité pour reconstruire le parcours.

## Critères de validation du prochain jalon

- Ajouter et relire plusieurs exemples ; consulter toutes les lettres IA avec leur offre et leur version.
- Donner un retour, voir sa prise en compte dans une lettre révisée et dans une proposition d'évolution du prompt global.
- Modifier le Markdown à la main, lire l'historique complet et restaurer une version.
- Vérifier qu'un retour local ne contamine pas les autres candidatures sans décision explicite.
- Vérifier que la lettre figée et validée dans un dossier ne change jamais à cause d'un retour ultérieur.
