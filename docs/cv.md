# Rubrique « Mes CV » : bibliothèque, choix par offre et CV à revoir

## Lisibilité et photo (mise en œuvre)

À l'import, 3abd extrait le texte du PDF et affiche un diagnostic prudent : texte sélectionnable, e-mail et rubriques repérés, ordre de lecture suspect. Il ne prédit pas le taux de rejet par un ATS et n'affiche aucun pourcentage de chances. Un CV signalé reste utilisable tel quel. Pour générer une version adaptée, l'étudiant doit d'abord contrôler et confirmer les faits de sa fiche ; les faits non confirmés ne sont pas transmis à la génération.

Dans « Mes CV », l'étudiant peut fournir séparément une photo facultative. 3abd enregistre une copie PNG sans métadonnées EXIF et propose un retrait local de l'arrière-plan avec U²-Net. L'original et la version détourée restent visibles. Pour chaque génération, l'étudiant choisit avec ou sans photo, et quelle version utiliser. Le modèle de texte ne reçoit pas la photo : le générateur PDF l'insère dans la mise en page de 3abd. Une nouvelle version ne prétend pas conserver le design du CV importé ; le PDF final est montré avant tout usage.

Les CV déjà créés gardent leurs octets exacts même si la photo du profil est ensuite supprimée. Le retrait du fond n'altère pas les traits du visage ; la qualité du détourage doit être vérifiée dans l'aperçu.

L'étudiant garde la main sur ses CV. L'IA ne les réécrit pas par défaut : elle **choisit** le meilleur CV de sa bibliothèque pour chaque offre, **dit s'il convient**, et seulement s'il ne convient pas, **explique pourquoi** et propose une nouvelle version, que l'étudiant peut aussi faire ailleurs.

## 1. La bibliothèque de CV

Une rubrique **Mes CV** dans le dashboard, à côté de Nouvelle candidature, À relire et Mes candidatures.

- L'étudiant y **dépose ses CV en PDF** : un général, un orienté marketing, un en anglais…
- Pour chaque CV, l'IA rédige une **fiche descriptive**. C'est elle qui sert à choisir le bon CV pour une offre, sans relire le PDF à chaque fois.
- L'étudiant peut **corriger la fiche**, renommer le CV, le retirer de la bibliothèque.
- Un CV utilisé dans un dossier y reste **figé** : retirer un CV de la bibliothèque ne change pas ce qui a été envoyé.

### Fiche descriptive

| Champ | Contenu | Exemple |
|---|---|---|
| `titre` | Nom court donné au CV | « CV marketing digital » |
| `resume` | Deux phrases : profil et orientation | « Étudiante en 2e année de PGE, orientée marketing digital… » |
| `postes_vises` | Types de postes pour lesquels ce CV est pertinent | stage marketing, assistant chef de produit |
| `points_forts` | Trois à cinq atouts mis en avant | gestion de campagnes, analyse de données |
| `competences` | Compétences et outils cités dans le CV | Excel, Canva, Google Analytics |
| `langue` | Langue du CV | `fr` ou `en` |
| `niveau` | Niveau d'études et d'expérience | « Bac+4, deux stages » |
| `longueur_pages` | Nombre de pages | 1 |
| `faits` | Liste des faits vérifiables du CV : formations, expériences, réalisations, dates | sert à générer une nouvelle version sans rien inventer |

La fiche est produite par le modèle à partir du PDF lui-même, que les modèles Claude savent lire directement. Elle est validée par l'étudiant, qui peut corriger chaque champ.

## 2. Pour chaque offre : choix et verdict

```mermaid
flowchart TD
    A["Lien de l'offre"] --> B["L'agent lit l'offre<br/>outil offre_lue"]
    B --> C{"Bibliothèque vide ?"}
    C -- Oui --> R["CV à revoir<br/>« ajoute un CV »"]
    C -- Non --> D["L'IA compare l'offre aux fiches<br/>et choisit le CV le plus adapté"]
    D --> E{"Verdict"}
    E -- "Bon" --> F["CV figé dans le dossier<br/>l'agent remplit le formulaire<br/>et dépose ce PDF"]
    E -- "À revoir" --> R2["Étape « CV à revoir »<br/>raisons précises"]
    R --> O
    R2 --> O{"Choix de l'étudiant"}
    O -- "Générer avec 3abd" --> G["Nouvelle version adaptée<br/>à partir des faits uniquement"]
    O -- "Le faire ailleurs" --> U["Dépôt d'un nouveau PDF<br/>fiche générée, réévaluation"]
    O -- "Envoyer quand même" --> F
    G --> V["Aperçu, ajout à la bibliothèque"] --> F
    U --> D
```

1. **Lecture de l'offre.** L'agent ouvre l'offre et appelle l'outil 3abd `offre_lue` : intitulé, entreprise, lieu, langue, missions, compétences demandées. Rien n'est encore rempli.
2. **Choix.** L'IA compare cette offre aux fiches de la bibliothèque et choisit le CV le plus adapté.
3. **Verdict**, avec un score sur 100 et des raisons courtes :
   - **Bon** : le CV est figé dans le dossier et l'agent reprend pour remplir le formulaire en déposant ce PDF.
   - **À revoir** : le dossier s'arrête sur l'étape « CV à revoir ».

Le verdict passe **avant** le remplissage : on ne remplit pas un formulaire pour rien, et l'étudiant n'est pas interrompu au milieu.

### Critères du verdict

- Le poste visé correspond-il à l'orientation du CV ?
- Les compétences et outils demandés apparaissent-ils dans le CV ?
- La langue du CV correspond-elle à celle de l'offre ?
- Le niveau (stage, alternance, années d'études) est-il cohérent ?
- Le CV est-il lisible : une page de préférence, texte extractible pour les logiciels de tri ?

Un écart sur un critère important (langue, orientation, compétence clé exigée) donne « À revoir ». Des écarts mineurs donnent « Bon » avec des remarques.

## 3. L'étape « CV à revoir »

L'écran explique **pourquoi**, avec des raisons concrètes et vérifiables, par exemple :
- « L'offre demande Excel avancé et Salesforce : ton CV ne mentionne pas Salesforce. »
- « L'offre est en anglais, tes CV sont en français. »

Puis il propose trois options :

| Option | Ce qui se passe |
|---|---|
| **Générer avec 3abd** | L'IA rédige une version adaptée à l'offre en sélectionnant, ordonnant et reformulant les **faits de la bibliothèque**. Elle n'ajoute aucun fait absent ; une compétence demandée que l'étudiant n'a pas reste absente et est signalée. Le PDF est mis en page avec le modèle 3abd, d'une page. L'étudiant voit l'aperçu, peut demander des retouches, puis l'accepte : il entre dans la bibliothèque avec sa fiche. |
| **Le faire ailleurs** | L'étudiant prépare son CV avec un autre outil (ChatGPT, Canva…) puis le **dépose en PDF** dans 3abd. La fiche est générée et le CV est réévalué pour cette offre. |
| **Envoyer quand même** | Le CV choisi est utilisé tel quel. Le choix est noté dans le journal du dossier. |

L'étudiant peut aussi coller un CV en texte : 3abd le met en page en PDF avec le modèle.

## 4. Règles

- **Aucune invention.** Une version générée ne contient que des faits présents dans la bibliothèque de l'étudiant. Les compétences demandées qu'il n'a pas sont listées comme manquantes, jamais ajoutées.
- **Le CV envoyé est figé** dans le dossier (copie du PDF et de sa fiche) et affiché à la relecture avant la validation de l'envoi.
- **Le PDF déposé sur le portail est exactement celui affiché.**
- **Le modèle de langage reste configurable** (`CV_MODEL`), comme pour l'agent.

## 5. Dépôt du PDF par l'agent

Le Chrome de l'agent tourne dans le service `browser`. Le PDF figé y est copié dès que le CV est retenu, dans `/data/files/`, par un petit serveur protégé par un jeton (`browser/files-server.py`). Quand l'agent arrive au champ CV, il appelle l'outil `deposer_cv` : **c'est 3abd qui dépose le fichier**, via le protocole DevTools de Chrome (`DOM.setFileInputFiles`), dans le champ fichier le plus probable (libellé « CV », « Resume »…, y compris un champ masqué derrière un bouton « Choisir un fichier »). Le modèle ne manipule jamais le fichier.

Pourquoi ce chemin : l'outil de dépôt d'OpenClaw n'accepte que des fichiers de son propre dossier interne, et un fichier joint à `/v1/responses` est converti en texte pour le modèle, pas conservé comme fichier. Vérifié en local : le PDF arrive dans le bon champ (pas celui de la photo) et la page réagit comme pour un dépôt manuel. Limite : les champs situés dans un cadre d'une autre origine (certains logiciels de recrutement intégrés) ne sont pas encore couverts. Si le portail n'offre qu'une fenêtre de sélection de fichier, l'étudiant peut aussi le déposer lui-même en prenant la main : le fichier est dans le même dossier.

## 6. Modèle de données

```
cvs[] : { id, nom, fichier, taille, ajouteLe, origine: depose|genere|colle, fiche, ficheValidee }
dossier.cv : { cvId, nom, fichierFige, fiche, verdict: { statut: bon|a_revoir, score, raisons[], manquants[] }, choixEtudiant }
```

## 7. Hors périmètre pour l'instant

- Plusieurs étudiants (la bibliothèque est celle de l'étudiant connecté).
- Lettres de motivation : même principe, traité ensuite.
- Édition visuelle du PDF dans 3abd : les retouches passent par la conversation avec l'IA ou par un nouveau dépôt.
