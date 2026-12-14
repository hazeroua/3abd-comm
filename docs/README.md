# 3abd — documentation produit

3abd est un assistant de candidature destiné d'abord aux étudiants en commerce qui cherchent un stage ou une alternance. Dans le **premier MVP**, l'étudiant lance une candidature depuis le dashboard en indiquant l'offre. Il voit l'activité d'OpenClaw, relit le CV et la lettre préparés par les agents, puis valide le dossier avant l'envoi. Les agents naviguent et remplissent les portails compatibles ; l'étudiant intervient lorsqu'une décision ou une action personnelle est nécessaire.

**Priorité actuelle : valider ce parcours complet depuis le dashboard avant de développer la plateforme.** La veille d'offres et Telegram viendront après comme fonctionnalités supplémentaires. Les documents ci-dessous décrivent la cible, les risques à vérifier et l'ordre des travaux ; ils ne prétendent pas que le parcours réel fonctionne déjà.

| Document | Contenu |
|---|---|
| [Vision](vision.md) | Public, promesse, principes et périmètre. |
| [Parcours](parcours.md) | Scénario de bout en bout, décisions, interruptions et statuts. |
| [Configuration](configuration.md) | Profil, CV, modèles de lettre et d'e-mail, retours et versions. |
| [Lettres de motivation](lettres-de-motivation.md) | Bibliothèque d'exemples, lettres IA, retours, prompt global Markdown et historique. |
| [Crédits et prix](credits-et-prix.md) | Comparaison des API, coût d'une candidature, packs étudiants, marge et conditions de lancement. |
| [Agent autonome et Telegram](agent-autonome.md) | Plan du jalon 5 : veille d'offres, prompt de profil, système d'outils, Telegram, dashboard de suivi et de configuration où l'étudiant garde la main. |
| [Comptes étudiants et admin](comptes-et-admin.md) | Inscription libre, sécurité, crédits individuels, isolation d'OpenClaw et dashboard administrateur. |
| [Interface](interface.md) | Dashboard épuré, suivi d'OpenClaw et règles de présentation. |
| [Maquettes du lancement et du suivi](maquettes-lancement-suivi.md) | Écrans reliés du premier jalon, dont compte portail et reprise. |
| [Maquettes de la revue et du résultat](maquettes-revue-resultat.md) | Correction, validation, envoi manuel, reçu et envoi incertain. |
| [Démo interactive](demo-interactive.md) | Lancement local et limites du premier dashboard utilisable. |
| [Installation OpenClaw](openclaw-installation.md) | Instance isolée pour la preuve technique : installation testée, durcissement et vérifications. |
| [Dashboard branché à OpenClaw](dashboard.md) | Architecture, contrat avec l’agent, règles d’envoi, lancement local et variables Railway. |
| [Rubrique « Mes CV »](cv.md) | Bibliothèque de CV, fiches descriptives, choix et verdict par offre, étape « CV à revoir ». |
| [Connexion Google dans le navigateur de l’agent](connexion-google.md) | « Continuer avec Google » sur les portails grâce à une session Google dans le Chrome de l’agent : principe, risques, règles. |
| [Gmail et comptes des portails](gmail-et-comptes-portails.md) | Nouveau parcours : Gmail connecté dans 3abd, mots de passe chiffrés par portail et confirmation e-mail par l’agent. |
| [Architecture et technologies](architecture.md) | Schéma des composants, responsabilités et choix techniques envisagés. |
| [Décisions et risques](decisions.md) | Choix actés, hypothèses à valider et failles du processus. |
| [Épics](epics.md) | Développement ordonné par validation du workflow. |
| [Plan de validation](validation.md) | Expériences, critères de passage et mesures du pilote. |

## État du projet

Le dépôt contient désormais un dashboard Node.js déployé, relié à OpenClaw, avec bibliothèque de CV et de lettres et un barème de crédits pour le pilote. Son accès reste mono-utilisateur avec un mot de passe partagé et un profil fictif. **L'inscription libre, l'isolation des étudiants, les crédits transactionnels et la page admin sont à construire** selon [Comptes étudiants et admin](comptes-et-admin.md). Les tests automatisés du navigateur utilisent un faux Gateway ; ils ne prouvent pas la réussite sur tous les portails réels.

Dernière mise à jour : 12 décembre 2026.
