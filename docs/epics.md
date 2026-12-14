# Épics : prouver le workflow avant de bâtir la plateforme

Le premier MVP commence dans le dashboard avec un lien d'offre. Telegram et la veille sont des extensions ultérieures. Après les maquettes, une démo interactive permet de voir rapidement le premier visuel et les décisions du workflow. Les tests avec des étudiants en commerce et la preuve technique OpenClaw restent nécessaires avant un vrai dépôt.

| Ordre | Épic | Livrable et critère de sortie |
|---|---|---|
| 1 | **Parcours étudiant et maquettes** | Définir Nouvelle candidature, activité, À relire, Mes candidatures et les décisions à chaque étape. Les premiers écrans sont documentés ; le test avec des étudiants est reporté après la démo visuelle. |
| 2 | **Premier dashboard interactif** | Démo locale : lien d'offre, progression simulée, compte et vérification fictifs, CV et lettre d'exemple modifiables, validation et résultat simulé. Le mode démo est visible partout. |
| 3 | **Test du parcours avec des étudiants** | Des étudiants en commerce parcourent la démo et expliquent ce qu'ils comprennent sans aide. Corriger les blocages et les mots ambigus. |
| 4 | **Preuve OpenClaw sur un vrai portail** | L'agent observe, choisit, agit et montre son activité réelle. Tester un formulaire non prévu, la création ou connexion de compte, la vérification par e-mail et la reprise de session. |
| 5 | **Contrôle de l'envoi et preuve** | Revue du CV, de la lettre et des réponses exactes, validation invalidée par tout changement matériel, soumission unique lorsque contrôlable, reçu conservé ou statut envoi incertain. |
| 6 | **Dossier et configuration progressive** | Profil factuel, CV et modèle de lettre travaillés avec l'agent en plusieurs passes, versions figées par candidature, mots de passe de portail traités sans exposition au modèle. |
| 6a | **Bibliothèque et apprentissage des lettres** | Exemples apportés par l'étudiant, liste des lettres IA, retours par version, prompt global Markdown modifiable et historique complet avec analyse de l'évolution. Voir [le parcours détaillé](lettres-de-motivation.md). |
| 7 | **MVP intégré dans le dashboard** | Lien d'offre → agents → activité réelle → création/connexion si besoin → revue → envoi → statut et preuve, avec historique durable et navigateur isolé. |
| 8 | **Fiabilité et pilote restreint** | Interruptions, reprises, doublons, isolation des étudiants, droits des portails et compréhension de l'interface vérifiés avec un petit groupe. |
| 9 | **Agent autonome et Telegram** (jalon 5) | Un agent conseiller par étudiant trouve les offres, les propose sur Telegram, prépare et fait remplir les dossiers, demande la validation et rend compte ; l'étudiant garde la main dans le dashboard (suivi, configuration et toutes les actions). Plan : [agent-autonome.md](agent-autonome.md). |

## Premier jalon décisif

Un étudiant lance une offre réelle depuis le dashboard. OpenClaw parcourt un formulaire qui n'a pas été codé à l'avance, avec une activité compréhensible à l'écran. Les agents préparent le CV et la lettre, l'étudiant corrige puis valide le dossier entier, et 3abd distingue une candidature confirmée, une action requise et un envoi incertain. Un essai doit aussi traverser la création d'un compte portail et sa vérification.

L'épic 9 ne bloque aucun des jalons précédents. La démo de l'épic 2 valide l'interface et les décisions visibles, pas le travail réel des agents. Les premiers tests peuvent utiliser une aide humaine pour valider l'expérience, mais la preuve technique OpenClaw est nécessaire avant d'affirmer que le navigateur autonome fonctionne.
