# 3abd — documentation produit

3abd est un assistant de candidature destiné d'abord aux étudiants en commerce qui cherchent un stage ou une alternance. L'étudiant configure son profil et ses documents, reçoit des offres pertinentes sur Telegram, choisit celles qui l'intéressent, relit le dossier préparé et suit la candidature dans une interface simple. Des agents préparent le dossier et naviguent sur les portails compatibles ; l'étudiant intervient lorsqu'une décision ou une action personnelle est nécessaire.

**Priorité actuelle : valider le parcours complet avec de vrais utilisateurs et de vraies offres avant de développer la plateforme.** Les documents ci-dessous décrivent la cible, les choix déjà exprimés, les risques à vérifier et l'ordre des travaux. Ils ne prétendent pas que le parcours réel fonctionne déjà.

| Document | Contenu |
|---|---|
| [Vision](vision.md) | Public, promesse, principes et périmètre. |
| [Parcours](parcours.md) | Scénario de bout en bout, décisions, interruptions et statuts. |
| [Configuration](configuration.md) | Profil, CV, modèles de lettre et d'e-mail, retours et versions. |
| [Interface](interface.md) | Dashboard épuré, Telegram et règles de présentation. |
| [Architecture et technologies](architecture.md) | Schéma des composants, responsabilités et choix techniques envisagés. |
| [Décisions et risques](decisions.md) | Choix actés, hypothèses à valider et failles du processus. |
| [Épics](epics.md) | Développement ordonné par validation du workflow. |
| [Plan de validation](validation.md) | Expériences, critères de passage et mesures du pilote. |

## État du projet

Il existe dans l'espace de travail local un prototype Node.js qui illustre Telegram, la configuration, le dashboard et une boucle d'agent navigateur simulée dans les tests. Il n'a pas été vérifié avec un Gateway OpenClaw installé ni avec un portail de recrutement réel. **Le présent dépôt GitHub contient la documentation produit ; le prototype local n'est pas une preuve de faisabilité du parcours.**

Dernière mise à jour : 12 décembre 2026.
